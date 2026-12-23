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
  purchaseLinks?: PurchaseLink[]; // ลิงก์ที่สั่งซื้อมา (ลิงก์ออเดอร์/สินค้าที่ซื้อ)
}

export interface PurchaseLink {
  title: string;
  url: string;
}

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

// ลิงก์ที่ใช้ได้: https เท่านั้น (ใช้เปิดในแท็บใหม่ ห้ามรับ javascript: ฯลฯ)
export function cleanLinkUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return /^https:\/\/[^\s]+$/i.test(t) ? t : null;
}

// รายการลิงก์ที่สั่งซื้อ: ทิ้งรายการที่ลิงก์ไม่ใช่ https ตัดลิงก์ซ้ำ (เก็บอันแรก) สูงสุด 20 ลิงก์ต่อรุ่น
export function cleanPurchaseLinks(raw: unknown): PurchaseLink[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: PurchaseLink[] = [];
  for (const it of raw) {
    const url = cleanLinkUrl((it as { url?: unknown } | null)?.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const title = (it as { title?: unknown }).title;
    out.push({ title: typeof title === "string" ? title.trim() : "", url });
    if (out.length >= 20) break;
  }
  return out;
}

// ลิงก์ค้นหาใน Shopee จากชื่อสินค้า (ใครกดก็เปิดได้ ไม่ต้องล็อกอินบัญชีที่สั่ง)
export function shopeeSearchUrl(keyword: string): string {
  return `https://shopee.co.th/search?keyword=${encodeURIComponent(keyword.replace(/\s+/g, " ").trim().slice(0, 120))}`;
}
