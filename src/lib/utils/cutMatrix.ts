import { compareSizes } from "./sizes";
import type { CutAlertRow, CutLevel } from "./cutAlerts";

export interface CutMatrixCell {
  stock: number;
  demand: number;
  suggestCut: number;
  level: CutLevel;
  variantId: string;
}

export interface CutMatrix {
  productId: string;
  name: string;
  shape?: string;
  brandId?: string;
  sizes: string[];
  colors: { color: string; cells: Record<string, CutMatrixCell | undefined>; totalCut: number }[];
  sizeTotals: Record<string, number>;
  totalCut: number;
  nowCount: number;
  count: number;
}

// จัดรายการที่ต้องตัดเพิ่มเป็นตารางสี × ไซซ์ต่อรุ่น (ช่องที่ไม่เข้าเกณฑ์ว่าง) รุ่นที่มีด่วนทันทีมากสุดขึ้นก่อน
export function cutMatrices(rows: CutAlertRow[]): CutMatrix[] {
  const byProduct = new Map<string, CutAlertRow[]>();
  for (const r of rows) {
    const list = byProduct.get(r.productId) ?? [];
    list.push(r);
    byProduct.set(r.productId, list);
  }
  const out: CutMatrix[] = [];
  for (const [productId, list] of byProduct) {
    const sizes = Array.from(new Set(list.map((r) => r.size))).sort(compareSizes);
    const colorNames = Array.from(new Set(list.map((r) => r.color)));
    const colors = colorNames.map((color) => {
      const cells: Record<string, CutMatrixCell | undefined> = {};
      let totalCut = 0;
      for (const r of list.filter((x) => x.color === color)) {
        cells[r.size] = { stock: r.stock, demand: r.demand, suggestCut: r.suggestCut, level: r.level, variantId: r.variantId };
        totalCut += r.suggestCut;
      }
      return { color, cells, totalCut };
    });
    const sizeTotals = Object.fromEntries(sizes.map((s) => [s, colors.reduce((a, c) => a + (c.cells[s]?.suggestCut ?? 0), 0)]));
    out.push({
      productId,
      name: list[0].productName,
      shape: list[0].shape,
      brandId: list[0].brandId,
      sizes,
      colors,
      sizeTotals,
      totalCut: colors.reduce((a, c) => a + c.totalCut, 0),
      nowCount: list.filter((r) => r.level === "now").length,
      count: list.length,
    });
  }
  return out.sort((a, b) => b.nowCount - a.nowCount || b.totalCut - a.totalCut || a.name.localeCompare(b.name));
}
