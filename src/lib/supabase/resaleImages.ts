import type { SupabaseClient } from "@supabase/supabase-js";
import type { ResaleProduct } from "@/lib/utils/resaleProducts";
import type { ResaleImageRow, PurchaseLinkRow } from "@/lib/utils/resaleImageImport";

// รูปสินค้ารับมาขาย: ไฟล์เก็บใน bucket product-images (path ขึ้นต้น resale/) เก็บแค่ URL ในตาราง resale_products

export type ResaleImageKind = "company" | "shopee";
const COLUMN: Record<ResaleImageKind, string> = { company: "image_url", shopee: "shopee_image_url" };

interface Uploadable {
  data: Blob | Uint8Array;
  ext: string;
  contentType: string;
}

export async function uploadResaleImage(supabase: SupabaseClient, productId: string, kind: ResaleImageKind, file: Uploadable): Promise<string> {
  const path = `resale/${productId}-${kind}-${Date.now()}.${file.ext}`;
  const up = await supabase.storage.from("product-images").upload(path, file.data, { contentType: file.contentType });
  if (up.error) throw new Error(up.error.message);
  const url = supabase.storage.from("product-images").getPublicUrl(path).data.publicUrl;
  const res = await supabase.from("resale_products").update({ [COLUMN[kind]]: url }).eq("id", productId);
  if (res.error) throw new Error(res.error.message);
  return url;
}

export async function uploadResaleImageFile(supabase: SupabaseClient, productId: string, kind: ResaleImageKind, file: File): Promise<string> {
  const ext = (file.name.split(".").pop() ?? "jpg").toLowerCase();
  return uploadResaleImage(supabase, productId, kind, { data: file, ext, contentType: file.type || "image/jpeg" });
}

export async function clearResaleImage(supabase: SupabaseClient, productId: string, kind: ResaleImageKind): Promise<void> {
  const res = await supabase.from("resale_products").update({ [COLUMN[kind]]: null }).eq("id", productId);
  if (res.error) throw new Error(res.error.message);
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

export interface ImageImportResult {
  uploaded: number;
  skippedHasImage: number;
  notFound: string[];
  failed: string[];
}

// นำรูปที่อ่านจากไฟล์ Excel ไปอัปโหลดและผูกกับสินค้าตามชื่อรุ่น (ข้ามช่องที่มีรูปอยู่แล้วถ้าไม่ได้สั่งทับ)
export async function importResaleImages(
  supabase: SupabaseClient,
  products: ResaleProduct[],
  rows: ResaleImageRow[],
  opts: { overwrite: boolean; onProgress?: (done: number, total: number) => void },
): Promise<ImageImportResult> {
  const byName = new Map(products.map((p) => [norm(p.name), p]));
  const result: ImageImportResult = { uploaded: 0, skippedHasImage: 0, notFound: [], failed: [] };
  type Job = { p: ResaleProduct; kind: ResaleImageKind; file: NonNullable<ResaleImageRow["company"]> };
  const jobs: Job[] = [];
  for (const r of rows) {
    const p = byName.get(norm(r.name));
    if (!p) {
      result.notFound.push(r.name);
      continue;
    }
    for (const kind of ["company", "shopee"] as const) {
      const file = kind === "company" ? r.company : r.shopee;
      if (!file) continue;
      const has = kind === "company" ? p.imageUrl : p.shopeeImageUrl;
      if (has && !opts.overwrite) result.skippedHasImage++;
      else jobs.push({ p, kind, file });
    }
  }
  let done = 0;
  let next = 0;
  async function worker() {
    while (next < jobs.length) {
      const j = jobs[next++];
      try {
        await uploadResaleImage(supabase, j.p.id, j.kind, { data: j.file.bytes, ext: j.file.ext, contentType: j.file.contentType });
        result.uploaded++;
      } catch {
        result.failed.push(`${j.p.name} (${j.kind === "company" ? "รูปบริษัท" : "รูป Shopee"})`);
      }
      opts.onProgress?.(++done, jobs.length);
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  return result;
}

export interface LinkImportResult {
  updated: number;
  unchanged: number;
  notFound: string[];
  failed: string[];
}

// เติมลิงก์ที่สั่งซื้อตามชื่อรุ่น: ลิงก์ใหม่ในไฟล์ต่อท้ายของเดิม (ซ้ำลิงก์ไม่เพิ่ม) ลิงก์ที่ใส่เองไม่ถูกลบ
export async function importPurchaseLinks(supabase: SupabaseClient, products: ResaleProduct[], rows: PurchaseLinkRow[]): Promise<LinkImportResult> {
  const byName = new Map(products.map((p) => [norm(p.name), p]));
  const result: LinkImportResult = { updated: 0, unchanged: 0, notFound: [], failed: [] };
  for (const r of rows) {
    const p = byName.get(norm(r.name));
    if (!p) {
      result.notFound.push(r.name);
      continue;
    }
    const have = p.purchaseLinks ?? [];
    const known = new Set(have.map((l) => l.url));
    const add = r.links.filter((l) => !known.has(l.url));
    if (add.length === 0) {
      result.unchanged++;
      continue;
    }
    const res = await supabase.from("resale_products").update({ purchase_links: [...have, ...add] }).eq("id", p.id);
    if (res.error) result.failed.push(p.name);
    else result.updated++;
  }
  return result;
}
