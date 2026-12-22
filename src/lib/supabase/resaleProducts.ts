import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanPurchaseLinks, type ResaleProduct } from "@/lib/utils/resaleProducts";

// สินค้ารับมาขาย (ตาราง resale_products ของ migration 0053) อ่าน/เขียนตรง ไม่ผ่าน state ของแอป ไม่แตะสต็อก

const COLS = "id, name, buy_min, buy_max, buy_unit, sell_activewear_min, sell_activewear_max, sell_apparel_min, sell_apparel_max, sell_fasonaf_min, sell_fasonaf_max, note, image_url, shopee_image_url, purchase_links";

type Row = Record<string, unknown>;
const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);

function fromRow(r: Row): ResaleProduct {
  return {
    id: String(r.id),
    name: String(r.name ?? ""),
    buyMin: num(r.buy_min),
    buyMax: num(r.buy_max),
    buyUnit: (r.buy_unit as string | null) ?? null,
    sellActivewearMin: num(r.sell_activewear_min),
    sellActivewearMax: num(r.sell_activewear_max),
    sellApparelMin: num(r.sell_apparel_min),
    sellApparelMax: num(r.sell_apparel_max),
    sellFasonafMin: num(r.sell_fasonaf_min),
    sellFasonafMax: num(r.sell_fasonaf_max),
    note: (r.note as string | null) ?? null,
    imageUrl: (r.image_url as string | null) ?? null,
    shopeeImageUrl: (r.shopee_image_url as string | null) ?? null,
    purchaseLinks: cleanPurchaseLinks(r.purchase_links),
  };
}

// รูปไม่อยู่ในฟอร์มแก้ไข (อัปโหลดแยกใน resaleImages.ts) บันทึกฟอร์มจึงไม่แตะรูป
export type ResaleInput = Omit<ResaleProduct, "id" | "imageUrl" | "shopeeImageUrl" | "purchaseLinks"> & { purchaseLinks?: ResaleProduct["purchaseLinks"] } & { id?: string };

// ดึงทีละหน้า 1,000 แถว เพราะ PostgREST ตอบสูงสุดเท่านั้นต่อคำขอ
export async function loadResaleProducts(supabase: SupabaseClient): Promise<ResaleProduct[]> {
  const PAGE = 1000;
  const out: ResaleProduct[] = [];
  for (let from = 0; ; from += PAGE) {
    const res = await supabase
      .from("resale_products")
      .select(COLS)
      .order("created_at")
      .order("id")
      .range(from, from + PAGE - 1);
    if (res.error) throw new Error(res.error.message);
    const page = (res.data ?? []) as Row[];
    out.push(...page.map(fromRow));
    if (page.length < PAGE) break;
  }
  return out;
}

export async function saveResaleProduct(supabase: SupabaseClient, p: ResaleInput, userName: string): Promise<void> {
  const row = {
    name: p.name.trim(),
    buy_min: p.buyMin,
    buy_max: p.buyMax,
    buy_unit: p.buyUnit,
    sell_activewear_min: p.sellActivewearMin,
    sell_activewear_max: p.sellActivewearMax,
    sell_apparel_min: p.sellApparelMin,
    sell_apparel_max: p.sellApparelMax,
    sell_fasonaf_min: p.sellFasonafMin,
    sell_fasonaf_max: p.sellFasonafMax,
    note: p.note,
    ...(p.purchaseLinks ? { purchase_links: cleanPurchaseLinks(p.purchaseLinks) } : {}),
    updated_at: new Date().toISOString(),
    updated_by_name: userName,
  };
  const res = p.id ? await supabase.from("resale_products").update(row).eq("id", p.id) : await supabase.from("resale_products").insert(row);
  if (res.error) throw new Error(res.error.code === "23505" ? "มีสินค้าชื่อนี้อยู่แล้ว" : res.error.message);
}

export async function deleteResaleProduct(supabase: SupabaseClient, id: string): Promise<void> {
  const res = await supabase.from("resale_products").delete().eq("id", id);
  if (res.error) throw new Error(res.error.message);
}
