"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, PackageSearch, Pencil, Plus, Search, Trash2, Upload } from "lucide-react";
import { Header } from "@/components/layout/Header";
import { PageContainer } from "@/components/layout/PageContainer";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Select, FormField } from "@/components/ui/Field";
import { Dialog, ConfirmDialog } from "@/components/ui/Dialog";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { EmptyState } from "@/components/ui/EmptyState";
import { useCan, useCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/client";
import { deleteResaleProduct, loadResaleProducts, saveResaleProduct, type ResaleInput } from "@/lib/supabase/resaleProducts";
import { clearResaleImage, importResaleImages, importPurchaseLinks, uploadResaleImageFile, type ResaleImageKind } from "@/lib/supabase/resaleImages";
import { extractResaleImages, extractPurchaseLinks } from "@/lib/utils/resaleImageImport";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import { toastError, toastSuccess } from "@/lib/toast";
import { RESALE_BRANDS, cleanLinkUrl, cleanPurchaseLinks, conservativeProfit, shopeeSearchUrl, filterResale, formatRange, sellRange, type ResaleBrandKey, type ResaleProduct } from "@/lib/utils/resaleProducts";

type SortKey = "name" | "buy" | "profit";

const toNum = (s: string): number | null => {
  const t = s.trim().replace(/,/g, "");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const toStr = (n: number | null) => (n === null ? "" : String(n));

function ProfitCell({ p }: { p: ResaleProduct }) {
  const v = conservativeProfit(p);
  if (v === null) return <span className="text-[var(--color-on-surface-variant)]">-</span>;
  return <span className={v < 0 ? "font-semibold text-[var(--color-danger)]" : "font-semibold text-[var(--color-success)]"}>{v.toLocaleString("en-US")}</span>;
}

export default function ResalePage() {
  const canWrite = useCan("product.write");
  const user = useCurrentUser();
  const [items, setItems] = useState<ResaleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [brand, setBrand] = useState<ResaleBrandKey | "">("");
  const [sort, setSort] = useState<SortKey>("name");
  const [editing, setEditing] = useState<ResaleProduct | "new" | null>(null);
  const [deleting, setDeleting] = useState<ResaleProduct | null>(null);
  const [preview, setPreview] = useState<{ src: string; alt: string } | null>(null);
  const [importing, setImporting] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // เริ่มที่ loading = true อยู่แล้ว โหลดซ้ำหลังบันทึกไม่ต้องกลับไปหน้าโหลด (ตารางเดิมค้างไว้จนข้อมูลใหม่มา)
  const reload = useCallback(async () => {
    try {
      setItems(await loadResaleProducts(createClient()));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "โหลดข้อมูลไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดตอนเปิดหน้า
    void reload();
  }, [reload]);

  const rows = useMemo(() => {
    const list = filterResale(items, { search, brand });
    const buy = (p: ResaleProduct) => p.buyMax ?? p.buyMin ?? -1;
    if (sort === "buy") return [...list].sort((a, b) => buy(b) - buy(a));
    if (sort === "profit") return [...list].sort((a, b) => (conservativeProfit(a) ?? Infinity) - (conservativeProfit(b) ?? Infinity));
    return [...list].sort((a, b) => a.name.localeCompare(b.name, "en"));
  }, [items, search, brand, sort]);

  async function onSave(input: ResaleInput) {
    try {
      await saveResaleProduct(createClient(), input, user?.name ?? "");
      toastSuccess("บันทึกสินค้ารับมาขายแล้ว");
      setEditing(null);
      await reload();
    } catch (e) {
      toastError(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ");
    }
  }

  // นำเข้ารูปจากไฟล์ Excel (ชีต "สรุปสินค้า" คอลัมน์ รูปบริษัท / รูปที่ซื้อจาก Shopee) ผูกตามชื่อรุ่น ข้ามสินค้าที่มีรูปแล้ว
  async function onImportFile(file: File) {
    try {
      setImporting("กำลังอ่านรูปจากไฟล์...");
      const buf = await file.arrayBuffer();
      const rows = extractResaleImages(buf);
      const r = await importResaleImages(createClient(), items, rows, {
        overwrite: false,
        onProgress: (d, t) => setImporting(`กำลังอัปโหลดรูป ${d}/${t}`),
      });
      // ลิงก์สินค้าอยู่อีกชีตของไฟล์เดียวกัน (ไม่มีชีตนี้ก็ข้าม ไม่ให้ล้มทั้งงาน)
      let linkMsg = "";
      try {
        setImporting("กำลังใส่ลิงก์ที่สั่งซื้อ...");
        const lr = await importPurchaseLinks(createClient(), items, extractPurchaseLinks(buf));
        linkMsg = ` · ลิงก์ที่สั่งซื้อ ${lr.updated} รุ่น${lr.failed.length ? ` (ไม่สำเร็จ ${lr.failed.length})` : ""}`;
      } catch {
        linkMsg = " · ไม่พบชีต/คอลัมน์ลิงก์ที่สั่งซื้อ";
      }
      await reload();
      const extra = [r.skippedHasImage ? `ข้าม ${r.skippedHasImage} รูปที่มีอยู่แล้ว` : "", r.notFound.length ? `ไม่พบชื่อในระบบ ${r.notFound.length} รายการ` : "", r.failed.length ? `ไม่สำเร็จ ${r.failed.length} รูป` : ""].filter(Boolean).join(" · ");
      (r.failed.length ? toastError : toastSuccess)(`อัปโหลดรูปแล้ว ${r.uploaded} รูป${extra ? " · " + extra : ""}${linkMsg}`);
    } catch (e) {
      toastError(e instanceof Error ? e.message : "นำเข้ารูปไม่สำเร็จ");
    } finally {
      setImporting(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function onDelete() {
    if (!deleting) return;
    try {
      await deleteResaleProduct(createClient(), deleting.id);
      toastSuccess("ลบสินค้าแล้ว");
      setDeleting(null);
      await reload();
    } catch (e) {
      toastError(e instanceof Error ? e.message : "ลบไม่สำเร็จ");
    }
  }

  return (
    <>
      <Header
        title="สินค้ารับมาขาย"
        description="สินค้าที่ซื้อมาขายต่อ (ไม่ได้ผลิตเอง) พร้อมราคาซื้อและราคาขายแยกแบรนด์ ยังไม่ตัดสต็อก"
      />
      <PageContainer>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-on-surface-variant)]" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหาชื่อสินค้า..." aria-label="ค้นหาชื่อสินค้า" className="w-64 pl-9" />
          </div>
          <Select value={brand} onChange={(e) => setBrand(e.target.value as ResaleBrandKey | "")} aria-label="แบรนด์ที่ขาย" className="w-52">
            <option value="">ทุกแบรนด์</option>
            {RESALE_BRANDS.map((b) => (
              <option key={b.key} value={b.key}>
                ขายที่ {b.label}
              </option>
            ))}
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="เรียงตาม" className="w-56">
            <option value="name">เรียงตามชื่อ</option>
            <option value="buy">ราคาซื้อสูงสุดก่อน</option>
            <option value="profit">กำไรน้อยสุดก่อน</option>
          </Select>
          <span className="text-sm text-[var(--color-on-surface-variant)]">{rows.length.toLocaleString("en-US")} รายการ</span>
          {canWrite && (
            <div className="ml-auto flex items-center gap-2">
              <input ref={fileRef} type="file" accept=".xlsx" className="hidden" aria-label="เลือกไฟล์ Excel ที่มีรูป" onChange={(e) => e.target.files?.[0] && void onImportFile(e.target.files[0])} />
              <Button variant="ghost" onClick={() => fileRef.current?.click()} disabled={Boolean(importing)}>
                <Upload className="h-4 w-4" /> {importing ?? "นำเข้ารูปจาก Excel"}
              </Button>
              <Button onClick={() => setEditing("new")}>
                <Plus className="h-4 w-4" /> เพิ่มสินค้า
              </Button>
            </div>
          )}
        </div>

        {error && (
          <p role="alert" className="rounded-xl bg-[var(--color-danger-container)] px-4 py-3 text-sm text-[var(--color-danger)]">
            {error}
          </p>
        )}

        <Card>
          {loading ? (
            <p className="p-8 text-center text-sm text-[var(--color-on-surface-variant)]">กำลังโหลด...</p>
          ) : rows.length === 0 ? (
            <div className="p-8">
              <EmptyState icon={<PackageSearch className="h-10 w-10" />} title="ไม่พบสินค้าที่ตรงกับเงื่อนไข" />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <Thead>
                  <Tr>
                    <Th>รูป</Th>
                    <Th>ชื่อสินค้า</Th>
                    <Th className="text-right">ราคาซื้อ (บาท)</Th>
                    {RESALE_BRANDS.map((b) => (
                      <Th key={b.key} className="text-right">
                        ขาย {b.label}
                      </Th>
                    ))}
                    <Th>ลิงก์ที่สั่งซื้อ</Th>
                    <Th className="text-right" title="ราคาขายต่ำสุดที่ตั้งไว้ ลบราคาซื้อสูงสุด">
                      กำไร/ชิ้น (ประมาณ)
                    </Th>
                    {canWrite && <Th></Th>}
                  </Tr>
                </Thead>
                <Tbody>
                  {rows.map((p) => (
                    <Tr key={p.id}>
                      <Td>
                        <div className="flex gap-1">
                          {[p.imageUrl, p.shopeeImageUrl].map((u, i) =>
                            u ? (
                              <button key={i} type="button" onClick={() => setPreview({ src: u, alt: `${p.name} ${i === 0 ? "รูปบริษัท" : "รูปที่ซื้อจาก Shopee"}` })} aria-label={`ดูรูป ${p.name} ${i === 0 ? "รูปบริษัท" : "รูป Shopee"}`}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={u} alt="" loading="lazy" className="h-12 w-12 rounded-lg border border-[var(--color-outline-variant)] object-cover" />
                              </button>
                            ) : null,
                          )}
                        </div>
                      </Td>
                      <Td className="font-medium">{p.name}</Td>
                      <Td className="text-right">
                        {formatRange(p.buyMin, p.buyMax)}
                        {p.buyUnit ? <span className="text-xs text-[var(--color-on-surface-variant)]"> / {p.buyUnit}</span> : null}
                      </Td>
                      {RESALE_BRANDS.map((b) => {
                        const [lo, hi] = sellRange(p, b.key);
                        return (
                          <Td key={b.key} className="text-right">
                            {formatRange(lo, hi)}
                          </Td>
                        );
                      })}
                      <Td>
                        <div className="flex flex-wrap gap-1">
                          <a href={shopeeSearchUrl(p.purchaseLinks?.find((l) => l.title)?.title || p.name)} target="_blank" rel="noopener noreferrer" aria-label={`ค้นหาใน Shopee ${p.name}`} className="rounded-md bg-[var(--color-primary)] px-2 py-0.5 text-xs font-medium text-[var(--color-on-primary)] hover:opacity-90">
                            ค้นหาใน Shopee
                          </a>
                          {(p.purchaseLinks ?? []).map((l, i) => (
                            <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" title={l.title || l.url} aria-label={`เปิดลิงก์ที่สั่งซื้อ ${p.name} ${i + 1}`} className="rounded-md bg-[var(--color-surface-container)] px-2 py-0.5 text-xs font-medium text-[var(--color-primary)] hover:underline">
                              ลิงก์ {i + 1}
                            </a>
                          ))}
                        </div>
                      </Td>
                      <Td className="text-right">
                        <ProfitCell p={p} />
                      </Td>
                      {canWrite && (
                        <Td className="text-right">
                          <button type="button" onClick={() => setEditing(p)} aria-label={`แก้ไข ${p.name}`} className="rounded-lg p-1.5 text-[var(--color-on-surface-variant)] hover:bg-[var(--color-surface-container)]">
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => setDeleting(p)} aria-label={`ลบ ${p.name}`} className="rounded-lg p-1.5 text-[var(--color-danger)] hover:bg-[var(--color-surface-container)]">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </Td>
                      )}
                    </Tr>
                  ))}
                </Tbody>
              </Table>
            </div>
          )}
        </Card>
        <p className="px-1 text-xs text-[var(--color-on-surface-variant)]">ราคาเป็นช่วง (ต่ำสุด – สูงสุด) เพราะซื้อ/ตั้งขายหลายรอบราคาไม่เท่ากัน กำไรประมาณคิดแบบระวัง: ราคาขายต่ำสุด − ราคาซื้อสูงสุด</p>
      </PageContainer>

      {preview && <ImageLightbox src={preview.src} alt={preview.alt} onClose={() => setPreview(null)} />}
      {editing && <ResaleDialog key={editing === "new" ? "new" : editing.id} product={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSave={onSave} onImagesChanged={reload} />}
      <ConfirmDialog open={Boolean(deleting)} onClose={() => setDeleting(null)} onConfirm={onDelete} title="ลบสินค้ารับมาขาย" description={deleting ? `ลบ "${deleting.name}" ออกจากรายการ? (ไม่กระทบสต็อก)` : undefined} confirmLabel="ลบ" danger />
    </>
  );
}

function PriceRange({ label, min, max, setMin, setMax }: { label: string; min: string; max: string; setMin: (v: string) => void; setMax: (v: string) => void }) {
  return (
    <FormField label={label}>
      <div className="flex items-center gap-2">
        <Input inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} placeholder="ต่ำสุด" aria-label={`${label} ต่ำสุด`} />
        <span className="text-[var(--color-on-surface-variant)]">–</span>
        <Input inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} placeholder="สูงสุด" aria-label={`${label} สูงสุด`} />
      </div>
    </FormField>
  );
}

function ResaleDialog({ product, onClose, onSave, onImagesChanged }: { product: ResaleProduct | null; onClose: () => void; onSave: (p: ResaleInput) => Promise<void>; onImagesChanged: () => Promise<void> }) {
  const [name, setName] = useState(product?.name ?? "");
  const [buyMin, setBuyMin] = useState(toStr(product?.buyMin ?? null));
  const [buyMax, setBuyMax] = useState(toStr(product?.buyMax ?? null));
  const [buyUnit, setBuyUnit] = useState(product?.buyUnit ?? "");
  const [aw, setAw] = useState<[string, string]>([toStr(product?.sellActivewearMin ?? null), toStr(product?.sellActivewearMax ?? null)]);
  const [ap, setAp] = useState<[string, string]>([toStr(product?.sellApparelMin ?? null), toStr(product?.sellApparelMax ?? null)]);
  const [fs, setFs] = useState<[string, string]>([toStr(product?.sellFasonafMin ?? null), toStr(product?.sellFasonafMax ?? null)]);
  const [note, setNote] = useState(product?.note ?? "");
  // หนึ่งบรรทัด = หนึ่งลิงก์ที่สั่งซื้อ (ชื่อของลิงก์เดิมจำไว้ตาม URL)
  const [linksText, setLinksText] = useState((product?.purchaseLinks ?? []).map((l) => l.url).join("\n"));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  // ช่องเดียวที่กรอก = ใช้เป็นทั้งต่ำสุดและสูงสุด
  const pair = (a: string, b: string): [number | null, number | null] => {
    const lo = toNum(a);
    const hi = toNum(b);
    const l = lo ?? hi;
    const h = hi ?? lo;
    return l !== null && h !== null && l > h ? [h, l] : [l, h];
  };

  async function submit() {
    if (!name.trim()) return setErr("กรุณากรอกชื่อสินค้า");
    const buy = pair(buyMin, buyMax);
    const a = pair(aw[0], aw[1]);
    const p = pair(ap[0], ap[1]);
    const f = pair(fs[0], fs[1]);
    const lines = linksText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.some((l) => !cleanLinkUrl(l))) return setErr("ลิงก์ที่สั่งซื้อต้องขึ้นต้นด้วย https:// (หนึ่งบรรทัดต่อหนึ่งลิงก์)");
    const titleOf = new Map((product?.purchaseLinks ?? []).map((l) => [l.url, l.title]));
    const purchaseLinks = cleanPurchaseLinks(lines.map((url) => ({ url, title: titleOf.get(url) ?? "" })));
    setSaving(true);
    await onSave({
      id: product?.id,
      name,
      buyMin: buy[0],
      buyMax: buy[1],
      buyUnit: buyUnit.trim() || null,
      sellActivewearMin: a[0],
      sellActivewearMax: a[1],
      sellApparelMin: p[0],
      sellApparelMax: p[1],
      sellFasonafMin: f[0],
      sellFasonafMax: f[1],
      note: note.trim() || null,
      purchaseLinks,
    });
    setSaving(false);
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={product ? "แก้ไขสินค้ารับมาขาย" : "เพิ่มสินค้ารับมาขาย"}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button onClick={submit} loading={saving}>
            บันทึก
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="ชื่อสินค้า" required error={err} className="sm:col-span-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} aria-label="ชื่อสินค้า" />
        </FormField>
        <PriceRange label="ราคาซื้อ (บาท)" min={buyMin} max={buyMax} setMin={setBuyMin} setMax={setBuyMax} />
        <FormField label="หน่วยราคาซื้อ" hint='เช่น "ชุด" ถ้าราคาซื้อเป็นราคาต่อชุด ว่าง = ต่อชิ้น'>
          <Input value={buyUnit} onChange={(e) => setBuyUnit(e.target.value)} />
        </FormField>
        <PriceRange label="ขาย ISSA Activewear" min={aw[0]} max={aw[1]} setMin={(v) => setAw([v, aw[1]])} setMax={(v) => setAw([aw[0], v])} />
        <PriceRange label="ขาย ISSA Apparel" min={ap[0]} max={ap[1]} setMin={(v) => setAp([v, ap[1]])} setMax={(v) => setAp([ap[0], v])} />
        <PriceRange label="ขาย Fasonaf" min={fs[0]} max={fs[1]} setMin={(v) => setFs([v, fs[1]])} setMax={(v) => setFs([fs[0], v])} />
        <FormField label="หมายเหตุ" className="sm:col-span-2">
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </FormField>
        <FormField label="ลิงก์ที่สั่งซื้อ" hint="หนึ่งบรรทัดต่อหนึ่งลิงก์ (ขึ้นต้นด้วย https://)" className="sm:col-span-2">
          <textarea value={linksText} onChange={(e) => setLinksText(e.target.value)} rows={3} aria-label="ลิงก์ที่สั่งซื้อ" className="w-full rounded-xl border border-[var(--color-outline-variant)] bg-[var(--color-surface)] px-3 py-2 text-sm" />
        </FormField>
        {product ? (
          <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
            <ImageSlot productId={product.id} kind="company" label="รูปบริษัท" url={product.imageUrl ?? null} onChanged={onImagesChanged} />
            <ImageSlot productId={product.id} kind="shopee" label="รูปที่ซื้อจาก Shopee" url={product.shopeeImageUrl ?? null} onChanged={onImagesChanged} />
          </div>
        ) : (
          <p className="text-xs text-[var(--color-on-surface-variant)] sm:col-span-2">เพิ่มรูปได้หลังบันทึกสินค้าแล้ว (กดแก้ไขสินค้านั้น)</p>
        )}
      </div>
    </Dialog>
  );
}

// ช่องรูป 1 ช่อง: อัปโหลดทันทีที่เลือกไฟล์ (ไม่รอกดบันทึกฟอร์ม) เพราะเก็บแยกจากข้อมูลราคา
function ImageSlot({ productId, kind, label, url, onChanged }: { productId: string; kind: ResaleImageKind; label: string; url: string | null; onChanged: () => Promise<void> }) {
  const ref = useRef<HTMLInputElement>(null);
  const [shown, setShown] = useState<string | null>(url);
  const [busy, setBusy] = useState(false);

  async function pick(file: File) {
    if (file.size > 5 * 1024 * 1024) return toastError("ไฟล์ใหญ่เกิน 5MB");
    setBusy(true);
    try {
      setShown(await uploadResaleImageFile(createClient(), productId, kind, file));
      await onChanged();
    } catch (e) {
      toastError(e instanceof Error ? e.message : "อัปโหลดไม่สำเร็จ");
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  }
  async function remove() {
    setBusy(true);
    try {
      await clearResaleImage(createClient(), productId, kind);
      setShown(null);
      await onChanged();
    } catch (e) {
      toastError(e instanceof Error ? e.message : "ลบรูปไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormField label={label}>
      <div className="flex items-center gap-3">
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shown} alt={label} className="h-20 w-20 rounded-lg border border-[var(--color-outline-variant)] object-cover" />
        ) : (
          <div className="flex h-20 w-20 items-center justify-center rounded-lg border border-dashed border-[var(--color-outline-variant)] text-[var(--color-on-surface-variant)]">
            <ImagePlus className="h-6 w-6" />
          </div>
        )}
        <div className="flex flex-col gap-1">
          <input ref={ref} type="file" accept="image/*" className="hidden" aria-label={`เลือกไฟล์ ${label}`} onChange={(e) => e.target.files?.[0] && void pick(e.target.files[0])} />
          <Button variant="ghost" onClick={() => ref.current?.click()} disabled={busy}>
            {busy ? "กำลังอัปโหลด..." : shown ? "เปลี่ยนรูป" : "เลือกรูป"}
          </Button>
          {shown && !busy && (
            <button type="button" onClick={() => void remove()} className="text-xs text-[var(--color-danger)] hover:underline">
              เอารูปออก
            </button>
          )}
        </div>
      </div>
    </FormField>
  );
}
