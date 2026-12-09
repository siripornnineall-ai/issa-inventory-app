import type { PostgrestSingleResponse, SupabaseClient } from "@supabase/supabase-js";
import type { AppState } from "@/lib/store/state";
import { ROLES } from "@/lib/auth/permissions";
import type { FactoryWipEntry, Invoice, Order, Product, ProductImage, StockInDoc, StockMovement, StockOutDoc, Transfer, UnitToken } from "@/lib/types";

// เปรียบเทียบ state ก่อน/หลังการทำรายการ แล้วบันทึกส่วนต่างลง Supabase (write-through)
// ทำให้ engine.ts (business logic) ยังทำงานแบบ sync ในหน่วยความจำเหมือนเดิมทุกประการ
// ส่วนการเชื่อมต่อฐานข้อมูลจริงแยกออกมาที่นี่ที่เดียว

// supabase-js resolve (ไม่ reject) แม้เกิด error จากฐานข้อมูล/RLS ต้องเช็ค .error เองแล้วโยน
// เป็น rejection จริง ๆ ไม่งั้น Promise.allSettled ด้านล่างจะไม่เห็นความล้มเหลวเลย
// ความผิดพลาดชั่วคราว (เน็ตหลุด/เซิร์ฟเวอร์ช้า/ติดขัดชั่วขณะ) ลองใหม่ได้ ส่วนข้อผิดพลาดเชิงข้อมูล (ซ้ำ/ผิดเงื่อนไข/ไม่มีสิทธิ์) ลองกี่รอบก็เหมือนเดิม
// รหัสผิดพลาดว่าง = ส่งคำขอไม่ถึงเซิร์ฟเวอร์ (เช่น Failed to fetch)
function isTransient(error: { code?: string; message?: string }, status: number): boolean {
  if (status >= 500 || status === 408 || status === 429) return true;
  const code = error.code ?? "";
  if (code === "") return true;
  return /^(08|53|57|40)/.test(code);
}

export const SYNC_RETRY_DELAYS_MS = [800, 2500];

// โหมดส่งซ้ำรายการที่ค้างจากรอบก่อน: ระเบียนที่ถูกบันทึกไปแล้วบางส่วน (id ซ้ำ) นับว่าสำเร็จ ไม่ใช่ข้อผิดพลาด
// นับเฉพาะชนกันที่คีย์หลัก (id) เท่านั้น ชนที่เลขเอกสาร (doc_no) ซ้ำยังเป็นข้อผิดพลาดจริง เพราะแปลว่าเลขที่ชนกับของเครื่องอื่น
// ทำงานทีละรายการตามคิวเสมอ (index.ts ต่อคิวไว้) ธงนี้จึงไม่ปนกับการบันทึกปกติ
let tolerateExistingRows = false;

function isDuplicateId(error: { code?: string; message?: string; details?: string }): boolean {
  return error.code === "23505" && /_pkey|Key (id)=/.test(`${error.message ?? ""} ${error.details ?? ""}`);
}

// supabase-js builder ส่งคำขอใหม่ทุกครั้งที่ await จึงรอแล้วลองซ้ำได้ ก่อนหน้านี้คำขอที่หลุดครั้งเดียว (เช่นเน็ตสะดุดตอนบันทึกการนับสต็อก)
// ทำให้ข้อมูลบางส่วนไม่ถูกบันทึก (ประวัติเข้าแต่ยอดคงเหลือไม่เข้า) ถ้าครั้งแรกสำเร็จที่เซิร์ฟเวอร์แต่ตอบกลับไม่ทัน
// การลองซ้ำของ insert จะชนคีย์ซ้ำ (23505) ซึ่งแปลว่าบันทึกไปแล้ว นับเป็นสำเร็จ (เฉพาะรอบลองซ้ำ ไม่ซ่อนข้อผิดพลาดซ้ำจริงของรอบแรก)
export async function check<T>(builder: PromiseLike<PostgrestSingleResponse<T>>, delays: number[] = SYNC_RETRY_DELAYS_MS): Promise<T | null> {
  let attempt = 0;
  for (;;) {
    const res = await builder;
    if (!res.error) return res.data;
    if (attempt > 0 && res.error.code === "23505" && !isNumberCollision(res.error)) return res.data ?? null;
    if (tolerateExistingRows && isDuplicateId(res.error)) return res.data ?? null;
    if (attempt >= delays.length || !isTransient(res.error, res.status)) {
      const err = new Error(res.error.message) as Error & { code?: string };
      err.code = res.error.code;
      throw err;
    }
    await new Promise((r) => setTimeout(r, delays[attempt]));
    attempt += 1;
  }
}

// เลขที่เอกสารชนกับของอีกเครื่อง: เลขออกจากตัวนับในเครื่อง ถ้าอีกเครื่องออกเลขเดียวกันก่อน ฐานข้อมูลปฏิเสธใบที่สอง (เลขซ้ำไม่ได้)
// เดิมใบ/ออเดอร์/ต้นทุนของใบนั้นหายไป (รายการเคลื่อนไหวบันทึกสำเร็จแต่ใบไม่ถูกสร้าง เครื่องค้างแถบแดงส่งซ้ำไม่ผ่านตลอด เช่น SIN-20261104-0706)
// ใหม่: ออกเลขถัดไปที่ว่างให้เองแล้วบันทึกใหม่ และให้รายการเคลื่อนไหว/ออเดอร์ของการบันทึกครั้งนั้นอ้างเลขใหม่ (ดู renames)
function isNumberCollision(e: unknown): boolean {
  const err = e as { code?: string; message?: string } | null;
  return err?.code === "23505" && /_(doc_no|order_no|transfer_no|invoice_no)_key/.test(err.message ?? "");
}

// เลขใหม่ = เลขสูงสุดของคำนำหน้านี้ในฐานข้อมูล + 1 (ตัวนับของแอปรันต่อเนื่องข้ามวัน) ใช้วันที่เดิมของเลขที่ชน
async function freeNumber(supabase: SupabaseClient, table: string, column: string, clash: string): Promise<string> {
  const m = /^(.*)-(\d{8})-(\d+)$/.exec(clash);
  if (!m) throw new Error(`เลขที่เอกสาร ${clash} ซ้ำกับของเครื่องอื่นและออกเลขใหม่ไม่ได้`);
  const [, prefix, date, seqText] = m;
  const { data } = await supabase.from(table).select(column).like(column, `${prefix}-%`).order(column, { ascending: false }).limit(1);
  const top = (data?.[0] as unknown as Record<string, string> | undefined)?.[column] ?? clash;
  const topSeq = Number(/-(\d+)$/.exec(top)?.[1] ?? seqText);
  return `${prefix}-${date}-${String(Math.max(topSeq, Number(seqText)) + 1).padStart(seqText.length, "0")}`;
}

// บันทึกใบพร้อมเลขที่ ถ้าเลขชนจะออกเลขใหม่แล้วลองอีก (สูงสุด 6 รอบ เผื่ออีกเครื่องออกเลขใหม่พร้อมกัน) renames เก็บ เลขเดิม → เลขที่ใช้จริง
// รอบส่งซ้ำ: ถ้าเลขนี้คือใบเดียวกัน (id ตรงกัน) ที่บันทึกไปแล้วโดยรอบก่อน นับว่าสำเร็จ ไม่ใช่การชน
async function insertNumbered(supabase: SupabaseClient, table: string, column: string, row: Record<string, unknown>, renames: Map<string, string>): Promise<void> {
  const original = String(row[column]);
  let current = row;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      await check(supabase.from(table).insert(current));
      return;
    } catch (e) {
      if (!isNumberCollision(e)) throw e;
      const clash = String(current[column]);
      const { data } = await supabase.from(table).select("id").eq(column, clash).limit(1);
      if ((data?.[0] as { id?: string } | undefined)?.id === current.id) return;
      current = { ...current, [column]: await freeNumber(supabase, table, column, clash) };
      renames.set(original, String(current[column]));
    }
  }
  throw new Error(`เลขที่เอกสาร ${original} ซ้ำกับของเครื่องอื่นและออกเลขใหม่ไม่สำเร็จ`);
}

function diffRecords<T>(prev: Record<string, T>, next: Record<string, T>) {
  const added: T[] = [];
  const changed: T[] = [];
  const removedIds: string[] = [];
  for (const id of Object.keys(next)) {
    if (!(id in prev)) added.push(next[id]);
    else if (JSON.stringify(prev[id]) !== JSON.stringify(next[id])) changed.push(next[id]);
  }
  for (const id of Object.keys(prev)) {
    if (!(id in next)) removedIds.push(id);
  }
  return { added, changed, removedIds };
}

async function syncProductImages(supabase: SupabaseClient, productId: string, images: ProductImage[]) {
  await check(supabase.from("product_images").delete().eq("product_id", productId));
  if (images.length === 0) return;
  await check(
    supabase
      .from("product_images")
      .insert(images.map((img) => ({ id: img.id, product_id: productId, url: img.url, is_main: img.isMain, sort_order: img.sortOrder, kind: img.kind, color: img.color ?? null })))
  );
}

async function syncEquipmentImages(supabase: SupabaseClient, equipmentId: string, images: ProductImage[]) {
  await check(supabase.from("equipment_images").delete().eq("equipment_id", equipmentId));
  if (images.length === 0) return;
  await check(
    supabase.from("equipment_images").insert(images.map((img) => ({ id: img.id, equipment_id: equipmentId, url: img.url, is_main: img.isMain, sort_order: img.sortOrder })))
  );
}

function movementRow(m: StockMovement, mapNo: (no: string) => string) {
  return {
    id: m.id,
    created_at: m.createdAt,
    ref_no: mapNo(m.refNo),
    item_type: m.itemType,
    item_id: m.itemId,
    variant_id: m.variantId ?? null,
    item_name: m.itemName,
    sku: m.sku,
    color: m.color ?? null,
    size: m.size ?? null,
    movement_type: m.movementType,
    qty_change: m.qtyChange,
    qty_before: m.qtyBefore,
    qty_after: m.qtyAfter,
    warehouse_from_id: m.warehouseFromId ?? null,
    warehouse_to_id: m.warehouseToId ?? null,
    actor_id: m.actorId || null,
    actor_name: m.actorName,
    reason: m.reason ?? null,
    note: m.note ?? null,
    related_doc_no: m.relatedDocNo ? mapNo(m.relatedDocNo) : null,
    edited_note: m.editedNote ?? null,
  };
}

// รายการเคลื่อนไหวของการบันทึกครั้งเดียว ส่งเป็นคำสั่งเดียวเรียงตามลำดับที่ทำรายการ (เช่น แปลงรุ่นเข้าก่อนแล้วจึงขาย) ทั้งชุดสำเร็จหรือล้มพร้อมกัน
// ฐานข้อมูลบวก/ลบสต็อกตามรายการแต่ละแถวที่เข้ามา (ดู migration 0035/0036) ไม่ส่งแยกเป็นหลายคำขอพร้อมกันเพราะลำดับที่ถึงจะสลับกันได้
// รอบส่งซ้ำ (retry): ของที่ค้างอาจถูกบันทึกไปบางส่วนแล้ว ส่งทีละแถวตามลำดับ แถวที่มีอยู่แล้วนับว่าสำเร็จ
function insertMovements(supabase: SupabaseClient, list: StockMovement[], mapNo: (no: string) => string): Promise<unknown> {
  const rows = list.map((m) => movementRow(m, mapNo));
  const table = supabase.from("stock_movements");
  if (rows.length === 1) return check(table.insert(rows[0]));
  if (!tolerateExistingRows) return check(table.insert(rows));
  return (async () => {
    for (const row of rows) await check(table.insert(row));
  })();
}

function docDate(iso: string): string {
  return iso.slice(0, 10);
}

export async function syncStateDiff(supabase: SupabaseClient, prev: AppState, next: AppState, opts: { retry?: boolean } = {}): Promise<void> {
  tolerateExistingRows = Boolean(opts.retry);
  try {
    await syncStateDiffInner(supabase, prev, next);
  } finally {
    tolerateExistingRows = false;
  }
}

async function syncStateDiffInner(supabase: SupabaseClient, prev: AppState, next: AppState): Promise<void> {
  const jobs: Promise<unknown>[] = [];
  // เลขที่เอกสารที่ถูกออกใหม่เพราะชนกับของเครื่องอื่น (เลขเดิม → เลขจริง) และงานของขั้นใบที่ล้มเหลว
  const renames = new Map<string, string>();
  const mapNo = (no: string) => renames.get(no) ?? no;
  const earlyFailed: PromiseRejectedResult[] = [];

  const wh = diffRecords(prev.warehouses, next.warehouses);
  for (const w of [...wh.added, ...wh.changed]) {
    jobs.push(check(supabase.from("warehouses").upsert({ id: w.id, name: w.name, type: w.type, address: w.address ?? null, active: w.active, created_at: w.createdAt })));
  }

  // ลบคลัง: แถว variant_stock/equipment_stock ของคลังนั้นถูกฐานข้อมูลลบตามให้เอง (on delete cascade) ส่วนประวัติกันการลบด้วย foreign key
  for (const id of wh.removedIds) jobs.push(check(supabase.from("warehouses").delete().eq("id", id)));

  const brand = diffRecords(prev.brands, next.brands);
  for (const b of [...brand.added, ...brand.changed]) {
    jobs.push(check(supabase.from("brands").upsert({ id: b.id, name: b.name, code: b.code, active: b.active, logo_url: b.logoUrl ?? null, color: b.color ?? null, created_at: b.createdAt })));
  }

  const colorCode = diffRecords(prev.colorCodes, next.colorCodes);
  for (const c of [...colorCode.added, ...colorCode.changed]) {
    jobs.push(check(supabase.from("color_codes").upsert({ code: c.code, thai_name: c.thaiName, created_at: c.createdAt })));
  }

  const customSize = diffRecords(prev.customSizes, next.customSizes);
  for (const s of [...customSize.added, ...customSize.changed]) {
    jobs.push(check(supabase.from("custom_sizes").upsert({ id: s.id, label: s.label, sort_order: s.sortOrder, created_at: s.createdAt })));
  }

  const productShape = diffRecords(prev.productShapeOptions, next.productShapeOptions);
  for (const s of [...productShape.added, ...productShape.changed]) {
    jobs.push(check(supabase.from("product_shape_options").upsert({ id: s.id, label: s.label, sort_order: s.sortOrder, created_at: s.createdAt })));
  }

  const equipType = diffRecords(prev.equipmentTypeOptions, next.equipmentTypeOptions);
  for (const t of [...equipType.added, ...equipType.changed]) {
    jobs.push(check(supabase.from("equipment_type_options").upsert({ code: t.code, label_th: t.labelTh, sort_order: t.sortOrder, created_at: t.createdAt })));
  }

  const poSignatories = diffRecords(prev.poSignatories, next.poSignatories);
  for (const s of [...poSignatories.added, ...poSignatories.changed]) {
    jobs.push(check(supabase.from("po_signatories").upsert({ id: s.id, name: s.name, created_at: s.createdAt })));
  }

  const sup = diffRecords(prev.suppliers, next.suppliers);
  for (const s of [...sup.added, ...sup.changed]) {
    jobs.push(
      check(
        supabase.from("suppliers").upsert({
          id: s.id,
          name: s.name,
          category: s.category,
          contact_name: s.contactName ?? null,
          phone: s.phone ?? null,
          line: s.line ?? null,
          email: s.email ?? null,
          address: s.address ?? null,
          tax_id: s.taxId ?? null,
          payment_terms: s.paymentTerms ?? null,
          lead_time_days: s.leadTimeDays ?? null,
          note: s.note ?? null,
          active: s.active,
          created_at: s.createdAt,
        })
      )
    );
  }
  for (const id of sup.removedIds) jobs.push(check(supabase.from("suppliers").delete().eq("id", id)));

  const supImg = diffRecords(prev.supplierImages, next.supplierImages);
  for (const img of [...supImg.added, ...supImg.changed]) {
    jobs.push(
      check(
        supabase.from("supplier_images").upsert({ id: img.id, supplier_id: img.supplierId, url: img.url, is_main: img.isMain, sort_order: img.sortOrder })
      )
    );
  }
  for (const id of supImg.removedIds) jobs.push(check(supabase.from("supplier_images").delete().eq("id", id)));

  const usr = diffRecords(prev.users, next.users);
  for (const u of [...usr.added, ...usr.changed]) {
    jobs.push(
      check(
        supabase
          .from("profiles")
          .upsert({ id: u.id, name: u.name, email: u.email, role: u.role, active: u.active, avatar_url: u.avatarUrl ?? null, permissions: u.customPermissions ?? null, created_at: u.createdAt })
      )
    );
  }
  // หมายเหตุ: การสร้าง/ลบผู้ใช้งานไม่ผ่านที่นี่ — ทำผ่าน Edge Function admin-users (ต้องจัดการบัญชี Supabase Auth ด้วย)
  // แล้วค่อยอัปเดต state ในเครื่องด้วย mergeUser/removeUser ซึ่งไม่เรียก sync (ดู src/lib/store/index.ts)
  // และไม่ส่ง must_change_password ใน upsert ด้านบนโดยเจตนา เพื่อไม่ให้การแก้ชื่อ/บทบาทไปทับค่าธงนี้

  // แบรนด์/ผู้ใช้/ร้านค้าต้องเสร็จก่อนสินค้า เพราะ products.brand_id อ้างอิงถึง
  await Promise.all(jobs.splice(0));

  // สินค้า/ตัวเลือกสินค้าต้องเรียงลำดับ: บันทึกสินค้าให้เสร็จก่อน แล้วค่อยบันทึกตัวเลือก/สต็อก
  // เพราะ product_variants.product_id และ variant_stock.variant_id มี foreign key อ้างอิงกัน
  const prod = diffRecords(prev.products, next.products);
  for (const p of [...prod.added, ...prod.changed] as Product[]) {
    jobs.push(
      check(
        supabase.from("products").upsert({
          id: p.id,
          source_supplier_id: p.sourceSupplierId ?? null,
          source_model_name: p.sourceModelName ?? null,
          source_purchase_price: p.sourcePurchasePrice ?? null,
          source_description: p.sourceDescription ?? null,
          source_code: p.sourceCode ?? null,
          first_received_date: p.firstReceivedDate ?? null,
          source_note: p.sourceNote ?? null,
          selling_name: p.sellingName,
          selling_price: p.sellingPrice,
          selling_description: p.sellingDescription ?? null,
          category: p.category,
          status: p.status,
          sell_start_date: p.sellStartDate ?? null,
          brand_id: p.brandId ?? null,
          model_code: p.modelCode ?? null,
          shape: p.shape ?? null,
          color_order: p.colorOrder && p.colorOrder.length > 0 ? p.colorOrder : null,
          created_at: p.createdAt,
          updated_at: p.updatedAt,
        })
      ).then(() => syncProductImages(supabase, p.id, p.images))
    );
  }
  for (const id of prod.removedIds) jobs.push(check(supabase.from("products").delete().eq("id", id)));
  await Promise.all(jobs.splice(0));

  const equip = diffRecords(prev.equipment, next.equipment);
  for (const e of [...equip.added, ...equip.changed]) {
    jobs.push(
      check(
        supabase.from("equipment").upsert({
          id: e.id,
          name: e.name,
          code: e.code,
          type: e.type,
          size: e.size ?? null,
          color: e.color ?? null,
          description: e.description ?? null,
          supplier_id: e.supplierId ?? null,
          purchase_price_per_unit: e.purchasePricePerUnit,
          unit: e.unit,
          reorder_point: e.reorderPoint,
          reorder_qty: e.reorderQty,
          storage_location: e.storageLocation ?? null,
          status: e.status,
          created_at: e.createdAt,
          updated_at: e.updatedAt,
        })
      ).then(() => syncEquipmentImages(supabase, e.id, e.images))
    );
  }
  for (const id of equip.removedIds) jobs.push(check(supabase.from("equipment").delete().eq("id", id)));
  await Promise.all(jobs.splice(0));

  const variant = diffRecords(prev.variants, next.variants);
  for (const v of [...variant.added, ...variant.changed]) {
    jobs.push(
      check(
        supabase.from("product_variants").upsert({
          id: v.id,
          product_id: v.productId,
          color: v.color,
          size: v.size,
          sku: v.sku,
          purchase_price: v.purchasePrice,
          selling_price: v.sellingPrice,
          reorder_point: v.reorderPoint,
          storage_location: v.storageLocation ?? null,
          active: v.active,
          is_defective: v.isDefective,
          source_variant_id: v.sourceVariantId ?? null,
        })
      )
    );
  }
  for (const id of variant.removedIds) jobs.push(check(supabase.from("product_variants").delete().eq("id", id)));
  await Promise.all(jobs.splice(0));

  // ยอดคงเหลือ (qty_on_hand) ไม่ส่งจากเครื่องอีกแล้ว ฐานข้อมูลบวก/ลบเองทุกครั้งที่บันทึกรายการเคลื่อนไหว (trigger apply_stock_movement, migration 0035)
  // เดิมส่งยอดทั้งก้อน เครื่องที่ข้อมูลเก่าหรือส่งซ้ำจึงเขียนทับยอดที่คนอื่นเพิ่งทำได้
  // ที่ยังส่งคือแถวใหม่ (ให้มีแถวรออยู่ ยอดเริ่มที่ 0) กับยอดจอง (qty_reserved) ที่เปลี่ยน
  for (const [key, s] of Object.entries(next.variantStock)) {
    const before = prev.variantStock[key];
    if (!before) {
      jobs.push(check(supabase.from("variant_stock").upsert({ variant_id: s.itemId, warehouse_id: s.warehouseId }, { onConflict: "variant_id,warehouse_id", ignoreDuplicates: true })));
    } else if (before.qtyReserved !== s.qtyReserved) {
      jobs.push(check(supabase.from("variant_stock").upsert({ variant_id: s.itemId, warehouse_id: s.warehouseId, qty_reserved: s.qtyReserved })));
    }
  }

  for (const [key, s] of Object.entries(next.equipmentStock)) {
    if (!(key in prev.equipmentStock)) {
      jobs.push(check(supabase.from("equipment_stock").upsert({ equipment_id: s.itemId, warehouse_id: s.warehouseId }, { onConflict: "equipment_id,warehouse_id", ignoreDuplicates: true })));
    }
  }

  const sinDocs = diffRecords(prev.stockInDocs, next.stockInDocs);
  for (const d of sinDocs.added as StockInDoc[]) {
    jobs.push(
      insertNumbered(supabase, "stock_in_docs", "doc_no", {
          id: d.id,
          doc_no: d.docNo,
          date: docDate(d.date),
          item_type: d.itemType,
          supplier_id: d.supplierId ?? null,
          po_number: d.poNumber ?? null,
          issue_po: d.issuePo ?? false,
          return_type: d.returnType ?? null,
          issued_by_name: d.issuedByName ?? null,
          approved_by_name: d.approvedByName ?? null,
          bill_number: d.billNumber ?? null,
          receipt_images: d.receiptImages,
          warehouse_id: d.warehouseId,
          received_by: d.receivedBy || null,
          note: d.note ?? null,
          status: d.status,
          created_at: d.createdAt,
        }, renames).then(() =>
        check(
          supabase
            .from("stock_in_lines")
            .insert(
              d.lines.map((l) => ({
                id: l.id,
                doc_id: d.id,
                item_id: l.itemId,
                variant_id: l.variantId ?? null,
                qty: l.qty,
                unit_cost: l.unitCost ?? null,
                unit_price: l.unitPrice ?? null,
                return_reason: l.returnReason ?? null,
                return_tags: l.returnTags && l.returnTags.length > 0 ? l.returnTags : null,
                exchange_to_variant_id: l.exchangeToId ?? null,
                // ส่งเฉพาะเมื่อเป็นแบบเย็บเสร็จจากโรงงาน BC (ใบทั่วไปไม่ส่งคอลัมน์นี้ กันพังถ้าฐานข้อมูลยังไม่ได้เพิ่มคอลัมน์)
                ...(l.fromWip ? { from_wip: true } : {}),
              }))
            )
        )
      )
    );
  }

  // ใบรับเข้าที่เปลี่ยน = ถูกยกเลิก (ใบเดิมไม่ถูกลบ แค่เปลี่ยนสถานะ)
  for (const d of sinDocs.changed as StockInDoc[]) {
    jobs.push(
      check(
        supabase
          .from("stock_in_docs")
          .update({ status: d.status, cancel_reason: d.cancelReason ?? null, cancelled_at: d.cancelledAt ?? null, cancelled_by_name: d.cancelledByName ?? null })
          .eq("id", d.id)
      )
    );
  }

  const soutDocs = diffRecords(prev.stockOutDocs, next.stockOutDocs);
  for (const d of soutDocs.added as StockOutDoc[]) {
    jobs.push(
      insertNumbered(supabase, "stock_out_docs", "doc_no", {
          id: d.id,
          doc_no: d.docNo,
          date: docDate(d.date),
          item_type: d.itemType,
          reason_type: d.reasonType,
          warehouse_id: d.warehouseId,
          actor_id: d.actorId || null,
          note: d.note ?? null,
          status: d.status,
          created_at: d.createdAt,
        }, renames).then(() => check(supabase.from("stock_out_lines").insert(d.lines.map((l) => ({ id: l.id, doc_id: d.id, item_id: l.itemId, variant_id: l.variantId ?? null, qty: l.qty })))))
    );
  }

  const transfers = diffRecords(prev.transfers, next.transfers);
  for (const t of transfers.added as Transfer[]) {
    jobs.push(
      insertNumbered(supabase, "transfers", "transfer_no", {
          id: t.id,
          transfer_no: t.transferNo,
          item_type: t.itemType,
          date: docDate(t.date),
          from_warehouse_id: t.fromWarehouseId,
          to_warehouse_id: t.toWarehouseId,
          sender_id: t.senderId || null,
          receiver_id: t.receiverId ?? null,
          note: t.note ?? null,
          status: t.status,
          created_at: t.createdAt,
          received_at: t.receivedAt ?? null,
          cancelled_at: t.cancelledAt ?? null,
        }, renames).then(() =>
        check(supabase.from("transfer_lines").insert(t.lines.map((l) => ({ id: l.id, transfer_id: t.id, item_id: l.itemId, variant_id: l.variantId ?? null, qty: l.qty }))))
      )
    );
  }
  for (const t of transfers.changed as Transfer[]) {
    jobs.push(
      check(
        supabase
          .from("transfers")
          .update({ status: t.status, receiver_id: t.receiverId ?? null, received_at: t.receivedAt ?? null, cancelled_at: t.cancelledAt ?? null, note: t.note ?? null })
          .eq("id", t.id)
      )
    );
  }

  // ใบต้องบันทึกเสร็จก่อนรายการเคลื่อนไหวและออเดอร์ เพราะถ้าเลขที่ใบถูกออกใหม่ (ชนกับเครื่องอื่น) รายการเหล่านั้นต้องอ้างเลขใหม่
  for (const r of await Promise.allSettled(jobs.splice(0))) if (r.status === "rejected") earlyFailed.push(r);

  const mov = diffRecords(prev.movements, next.movements);
  if (mov.added.length > 0) jobs.push(insertMovements(supabase, mov.added, mapNo));
  for (const m of mov.changed) {
    jobs.push(check(supabase.from("stock_movements").update({ edited_note: m.editedNote ?? null }).eq("id", m.id)));
  }

  // โรงงาน BC: สมุดบันทึกตัวที่ยังไม่เย็บ (เพิ่มอย่างเดียว แก้/ลบไม่ได้) ส่งเป็นคำสั่งเดียว รอบส่งซ้ำข้ามแถวที่มีอยู่แล้ว
  const wip = diffRecords(prev.factoryWipEntries, next.factoryWipEntries);
  if (wip.added.length > 0) {
    const rows = (wip.added as FactoryWipEntry[]).map((e) => ({
      id: e.id,
      batch_id: e.batchId,
      entry_date: docDate(e.date),
      variant_id: e.variantId,
      kind: e.kind,
      qty_change: e.qtyChange,
      note: e.note ?? null,
      actor_id: e.actorId ?? null,
      actor_name: e.actorName,
      created_at: e.createdAt,
    }));
    jobs.push(check(supabase.from("factory_wip_entries").upsert(rows, { onConflict: "id", ignoreDuplicates: true })));
  }

  const orders = diffRecords(prev.orders, next.orders);
  for (const o of orders.added as Order[]) {
    jobs.push(
      insertNumbered(supabase, "orders", "order_no", {
          id: o.id,
          order_no: o.orderNo,
          date: docDate(o.date),
          channel: o.channel,
          brand_id: o.brandId ?? null,
          warehouse_id: o.warehouseId,
          status: o.status,
          note: o.note ?? null,
          cancel_reason: o.cancelReason ?? null,
          cancelled_at: o.cancelledAt ?? null,
          restocked: o.restocked,
          stock_out_doc_no: o.stockOutDocNo ? mapNo(o.stockOutDocNo) : null,
          created_at: o.createdAt,
        }, renames).then(() =>
        check(
          supabase
            .from("order_lines")
            .insert(o.lines.map((l) => ({ id: l.id, order_id: o.id, product_id: l.productId, variant_id: l.variantId, qty: l.qty, unit_price: l.unitPrice, discount: l.discount })))
        )
      )
    );
  }
  for (const o of orders.changed as Order[]) {
    jobs.push(
      check(
        supabase
          .from("orders")
          .update({
            status: o.status,
            cancel_reason: o.cancelReason ?? null,
            cancelled_at: o.cancelledAt ?? null,
            restocked: o.restocked,
          })
          .eq("id", o.id)
      )
    );
  }

  const invoices = diffRecords(prev.invoices, next.invoices);
  for (const inv of invoices.added as Invoice[]) {
    jobs.push(
      insertNumbered(supabase, "invoices", "invoice_no", {
          id: inv.id,
          invoice_no: inv.invoiceNo,
          date: docDate(inv.date),
          order_ids: inv.orderIds,
          buyer_name: inv.buyerName,
          buyer_address: inv.buyerAddress ?? null,
          buyer_tax_id: inv.buyerTaxId ?? null,
          note: inv.note ?? null,
          created_at: inv.createdAt,
        }, renames)
    );
  }

  const unitTokens = diffRecords(prev.unitTokens, next.unitTokens);
  for (const t of unitTokens.added as UnitToken[]) {
    jobs.push(
      check(
        supabase.from("unit_tokens").insert({
          id: t.id,
          code: t.code ?? null,
          variant_id: t.variantId,
          last_action: t.lastAction ?? null,
          last_action_at: t.lastActionAt ?? null,
          created_at: t.createdAt,
        })
      )
    );
  }
  for (const t of unitTokens.changed as UnitToken[]) {
    jobs.push(
      check(
        supabase
          .from("unit_tokens")
          .update({ last_action: t.lastAction ?? null, last_action_at: t.lastActionAt ?? null })
          .eq("id", t.id)
      )
    );
  }

  const reqs = diffRecords(prev.equipmentRequisitions, next.equipmentRequisitions);
  for (const r of reqs.added) {
    jobs.push(
      check(
        supabase.from("equipment_requisitions").insert({
          id: r.id,
          req_no: r.reqNo,
          requester_id: r.requesterId,
          requester_name: r.requesterName,
          department: r.department ?? null,
          equipment_id: r.equipmentId,
          qty_requested: r.qtyRequested,
          stock_snapshot: r.stockSnapshot,
          reason: r.reason ?? null,
          note: r.note ?? null,
          status: r.status,
          approver_id: r.approverId ?? null,
          approver_name: r.approverName ?? null,
          decided_at: r.decidedAt ?? null,
          reject_reason: r.rejectReason ?? null,
          created_at: r.createdAt,
        })
      )
    );
  }
  for (const r of reqs.changed) {
    jobs.push(
      check(
        supabase
          .from("equipment_requisitions")
          .update({
            status: r.status,
            approver_id: r.approverId ?? null,
            approver_name: r.approverName ?? null,
            decided_at: r.decidedAt ?? null,
            reject_reason: r.rejectReason ?? null,
          })
          .eq("id", r.id)
      )
    );
  }

  if (JSON.stringify(prev.companyInfo) !== JSON.stringify(next.companyInfo)) {
    jobs.push(
      check(
        supabase.from("company_info").upsert({
          id: "default",
          name: next.companyInfo.name,
          address: next.companyInfo.address ?? null,
          phone: next.companyInfo.phone ?? null,
          tax_id: next.companyInfo.taxId ?? null,
        })
      )
    );
  }

  if (JSON.stringify(prev.storefrontSettings) !== JSON.stringify(next.storefrontSettings)) {
    jobs.push(
      check(
        supabase.from("storefront_settings").upsert({
          id: "default",
          announcement_text: next.storefrontSettings.announcementText,
          hero_heading_line1: next.storefrontSettings.heroHeadingLine1,
          hero_heading_line2: next.storefrontSettings.heroHeadingLine2,
          hero_tagline: next.storefrontSettings.heroTagline,
          promo_heading_line1: next.storefrontSettings.promoHeadingLine1,
          promo_heading_line2: next.storefrontSettings.promoHeadingLine2,
          promo_subtext: next.storefrontSettings.promoSubtext,
          contact_phone: next.storefrontSettings.contactPhone,
          social_line: next.storefrontSettings.socialLine,
          social_facebook: next.storefrontSettings.socialFacebook,
          social_instagram: next.storefrontSettings.socialInstagram,
          social_tiktok: next.storefrontSettings.socialTiktok,
          social_shopee: next.storefrontSettings.socialShopee,
          social_lazada: next.storefrontSettings.socialLazada,
          social_line_shopping: next.storefrontSettings.socialLineShopping,
          social_youtube: next.storefrontSettings.socialYoutube,
          hero_image_url: next.storefrontSettings.heroImageUrl,
          promo_image_url: next.storefrontSettings.promoImageUrl,
          hero_mobile_image_url: next.storefrontSettings.heroLayout.mobileImageUrl,
          hero_focus_x: next.storefrontSettings.heroLayout.focusX,
          hero_focus_y: next.storefrontSettings.heroLayout.focusY,
          hero_text_align: next.storefrontSettings.heroLayout.textAlign,
          hero_show_text: next.storefrontSettings.heroLayout.showText,
          hero_overlay: next.storefrontSettings.heroLayout.overlay,
          promo_mobile_image_url: next.storefrontSettings.promoLayout.mobileImageUrl,
          promo_focus_x: next.storefrontSettings.promoLayout.focusX,
          promo_focus_y: next.storefrontSettings.promoLayout.focusY,
          promo_text_align: next.storefrontSettings.promoLayout.textAlign,
          promo_show_text: next.storefrontSettings.promoLayout.showText,
          promo_overlay: next.storefrontSettings.promoLayout.overlay,
          updated_at: new Date().toISOString(),
        })
      )
    );
  }

  const notifs = diffRecords(prev.notifications, next.notifications);
  for (const n of notifs.added) {
    jobs.push(
      check(
        supabase.from("notifications").insert({
          id: n.id,
          user_id: n.userId,
          type: n.type,
          title: n.title,
          body: n.body ?? null,
          link: n.link ?? null,
          read: n.read,
          created_at: n.createdAt,
        })
      )
    );
  }
  for (const n of notifs.changed) {
    jobs.push(check(supabase.from("notifications").update({ read: n.read }).eq("id", n.id)));
  }

  // สิทธิ์ตามตำแหน่ง: เพิ่ม/ลบเฉพาะสิทธิ์ที่เปลี่ยน (ผู้ดูแลระบบมีสิทธิ์ทุกอย่างเสมอ ไม่เก็บในตาราง)
  for (const role of ROLES) {
    if (role === "admin") continue;
    const before = new Set(prev.rolePermissions?.[role] ?? []);
    const after = new Set(next.rolePermissions?.[role] ?? []);
    for (const p of after) if (!before.has(p)) jobs.push(check(supabase.from("role_permissions").upsert({ role, permission: p })));
    for (const p of before) if (!after.has(p)) jobs.push(check(supabase.from("role_permissions").delete().eq("role", role).eq("permission", p)));
  }

  const results = await Promise.allSettled(jobs);
  const failed = [...earlyFailed, ...results.filter((r): r is PromiseRejectedResult => r.status === "rejected")];
  if (failed.length > 0) {
    console.error(
      "syncStateDiff: บางรายการบันทึกลง Supabase ไม่สำเร็จ",
      failed.map((f) => f.reason)
    );
    throw new Error(`บันทึกข้อมูลลงฐานข้อมูลไม่สำเร็จ ${failed.length} รายการ (ข้อมูลในหน้าจออาจไม่ตรงกับฐานข้อมูล กรุณารีเฟรชหน้า)`);
  }
}
