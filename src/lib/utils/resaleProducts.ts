// สินค้ารับมาขาย (ซื้อมาขายต่อ): ราคาซื้อและราคาขายแยกแบรนด์เป็นช่วง (ต่ำสุด-สูงสุด) ตาราง resale_products (migration 0053)
export interface ResaleProduct {
  id: string;
  name: string;
  buyMin: number | null;
  buyMax: number | null;
  buyUnit: string | null;
  sellActivewearMin: number | null;
  sellActivewearMax: number | null;
  sellApparelMin: number | null;
  sellApparelMax: number | null;
  sellFasonafMin: number | null;
  sellFasonafMax: number | null;
  note: string | null;
  imageUrl?: string | null; // รูปบริษัท
  shopeeImageUrl?: string | null; // รูปที่ซื้อจาก Shopee
  productLinks?: ProductLinks; // ลิงก์สินค้า Shopee แยกตามร้าน/แบรนด์
}

export type ProductLinks = Partial<Record<ResaleBrandKey, string>>;

export type ResaleBrandKey = "activewear" | "apparel" | "fasonaf";
export const RESALE_BRANDS: { key: ResaleBrandKey; label: string }[] = [
  { key: "activewear", label: "ISSA Activewear" },
  { key: "apparel", label: "ISSA Apparel" },
  { key: "fasonaf", label: "Fasonaf" },
];

export function sellRange(p: ResaleProduct, brand: ResaleBrandKey): [number | null, number | null] {
  if (brand === "activewear") return [p.sellActivewearMin, p.sellActivewearMax];
  if (brand === "apparel") return [p.sellApparelMin, p.sellApparelMax];
  return [p.sellFasonafMin, p.sellFasonafMax];
}

const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

// "200 – 299" / "169" / "-" (ไม่มีราคา)
export function formatRange(min: number | null, max: number | null): string {
  if (min === null && max === null) return "-";
  const lo = min ?? (max as number);
  const hi = max ?? lo;
  return lo === hi ? fmt(lo) : `${fmt(lo)} – ${fmt(hi)}`;
}

// กำไรต่อชิ้นแบบประมาณการ (ใช้ราคาขายต่ำสุดที่ตั้งไว้ในทุกแบรนด์ ลบราคาซื้อสูงสุด) เพื่อไม่ให้มองกำไรเกินจริง null = ยังไม่มีราคาซื้อหรือราคาขาย
export function conservativeProfit(p: ResaleProduct): number | null {
  const sells = RESALE_BRANDS.map((b) => sellRange(p, b.key)[0]).filter((v): v is number => v !== null);
  const buy = p.buyMax ?? p.buyMin;
  if (sells.length === 0 || buy === null) return null;
  return Math.min(...sells) - buy;
}

export function hasSellPrice(p: ResaleProduct): boolean {
  return RESALE_BRANDS.some((b) => sellRange(p, b.key).some((v) => v !== null));
}

export function filterResale(list: ResaleProduct[], opts: { search?: string; brand?: ResaleBrandKey | "" }): ResaleProduct[] {
  const q = (opts.search ?? "").trim().toLowerCase();
  return list.filter((p) => {
    if (q && !p.name.toLowerCase().includes(q)) return false;
    if (opts.brand && sellRange(p, opts.brand).every((v) => v === null)) return false;
    return true;
  });
}

// ชื่อร้านในไฟล์ ("ISSA Activewear", "ISSA Apparel", "Fasonaf Apparel") -> คีย์แบรนด์
export function brandKeyFromShop(shop: string): ResaleBrandKey | null {
  const t = shop.toLowerCase();
  if (t.includes("fasonaf")) return "fasonaf";
  if (t.includes("activewear")) return "activewear";
  if (t.includes("apparel")) return "apparel";
  return null;
}

// ลิงก์สินค้าที่ใช้ได้: https เท่านั้น (ใช้เปิดในแท็บใหม่ ห้ามรับ javascript: ฯลฯ)
export function cleanLinkUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return /^https:\/\/[^\s]+$/i.test(t) ? t : null;
}

export function cleanLinks(raw: unknown): ProductLinks {
  const out: ProductLinks = {};
  if (!raw || typeof raw !== "object") return out;
  for (const b of RESALE_BRANDS) {
    const u = cleanLinkUrl((raw as Record<string, unknown>)[b.key]);
    if (u) out[b.key] = u;
  }
  return out;
}
