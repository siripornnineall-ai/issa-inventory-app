import type { AppState } from "@/lib/store/state";
import { variantStockAcrossWarehouses, sourceVariantFor } from "@/lib/store/selectors";
import { wipBalances } from "./factoryWip";
import { isPlanModel } from "./productionPlan";
import { compareSizes } from "./sizes";
import { compareColors } from "./colorOrder";

// เกณฑ์แจ้งเตือน "ต้องตัดเพิ่ม" (เจ้าของงานกำหนด 30 ธ.ค. 2026): สต็อกคลังเหลือไม่เกิน 10 = ด่วนทันที, ไม่เกิน 20 = ด่วน ปรับที่เดียว
export const CUT_ALERT_RULES = { now: 10, urgent: 20 } as const;
export type CutLevel = "now" | "urgent";

export interface CutAlertRow {
  variantId: string;
  productId: string;
  productName: string;
  shape?: string;
  brandId?: string;
  color: string;
  size: string;
  sku: string;
  stock: number;
  demand: number; // ยอดขายต่อเดือน
  suggestCut: number; // ควรตัดเพิ่ม (ให้พอขายหนึ่งเดือน)
  level: CutLevel;
}

export function cutLevel(stock: number): CutLevel | undefined {
  if (stock <= CUT_ALERT_RULES.now) return "now";
  return stock <= CUT_ALERT_RULES.urgent ? "urgent" : undefined;
}

// เฉพาะ 3 รุ่นหลัก ตัวเลือกที่ใช้งานอยู่ ไม่ใช่ตัวที่เย็บตามออเดอร์ ที่สต็อกคลังใกล้หมด "และไม่มีชิ้นตัดรอเย็บอยู่" (ถ้ามีรอเย็บให้ดูที่หน้าโรงงาน BC)
// และต้องเคยขาย (ยอดขายต่อเดือน > 0) ไม่เตือนสี/ไซซ์ที่ไม่มีใครซื้อ
export function cutAlerts(state: AppState, demand: Map<string, number>): CutAlertRow[] {
  const wip = wipBalances(state);
  const rows: CutAlertRow[] = [];
  for (const v of Object.values(state.variants)) {
    const p = state.products[v.productId];
    if (!p || !v.active || !isPlanModel(p.sellingName) || sourceVariantFor(state, v.id)) continue;
    const d = demand.get(v.id) ?? 0;
    if (d <= 0) continue;
    if ((wip.get(v.id) ?? 0) > 0) continue;
    const stock = variantStockAcrossWarehouses(state, v.id).onHand;
    const level = cutLevel(stock);
    if (!level) continue;
    rows.push({
      variantId: v.id,
      productId: p.id,
      productName: p.sellingName,
      shape: p.shape,
      brandId: p.brandId,
      color: v.color ?? "",
      size: v.size ?? "",
      sku: v.sku,
      stock,
      demand: d,
      suggestCut: Math.max(0, Math.ceil(d) - Math.max(0, stock)),
      level,
    });
  }
  // ด่วนทันทีก่อน แล้วสต็อกน้อยก่อน แล้วขายดีก่อน
  return rows.sort(
    (a, b) =>
      Number(b.level === "now") - Number(a.level === "now") ||
      a.stock - b.stock ||
      b.demand - a.demand ||
      a.productName.localeCompare(b.productName, "th") ||
      compareColors(a.color, b.color) ||
      compareSizes(a.size, b.size),
  );
}
