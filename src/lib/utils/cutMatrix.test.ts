import { describe, it, expect } from "vitest";
import { cutMatrices } from "./cutMatrix";
import type { CutAlertRow } from "./cutAlerts";

const r = (o: Partial<CutAlertRow>): CutAlertRow => ({ variantId: Math.random().toString(), productId: "p1", productName: "Billie Wide", color: "ดำ", size: "M", sku: "x", stock: 3, demand: 20, suggestCut: 17, level: "now", ...o });

describe("ตารางสี × ไซซ์ของที่ต้องตัดเพิ่ม", () => {
  it("แยกตามรุ่น เรียงไซซ์ รวมต่อสีและต่อไซซ์", () => {
    const m = cutMatrices([r({ size: "L", suggestCut: 5, level: "urgent" }), r({ size: "S", suggestCut: 11 }), r({ color: "ขาว", size: "S", suggestCut: 2 }), r({ productId: "p2", productName: "Wendy Mid", level: "urgent" })]);
    expect(m).toHaveLength(2);
    const bw = m.find((x) => x.productId === "p1")!;
    expect(bw.sizes).toEqual(["S", "L"]);
    expect(bw.colors.map((c) => [c.color, c.totalCut])).toEqual([["ดำ", 16], ["ขาว", 2]]);
    expect(bw.sizeTotals).toEqual({ S: 13, L: 5 });
    expect(bw.totalCut).toBe(18);
    expect(bw.colors[1].cells.L).toBeUndefined();
  });
  it("รุ่นที่มีด่วนทันทีมากกว่าขึ้นก่อน", () => {
    const m = cutMatrices([r({ productId: "a", productName: "A", level: "urgent" }), r({ productId: "b", productName: "B", level: "now" })]);
    expect(m[0].name).toBe("B");
  });
});
