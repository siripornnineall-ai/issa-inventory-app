import { describe, it, expect } from "vitest";
import { produce } from "immer";
import { emptyState } from "@/lib/store/state";
import * as engine from "@/lib/store/engine";
import { cutAlerts, cutLevel } from "./cutAlerts";

const DATE = "2026-12-30T00:00:00.000Z";

function seed() {
  const ids = { wh: "", a: "", b: "", c: "", d: "", other: "" };
  const state = produce(emptyState(), (s) => {
    ids.wh = engine.upsertWarehouse(s, { name: "คลังหลัก", type: "main" });
    const brand = engine.upsertBrand(s, { name: "ISSA Apparel", code: "IS" });
    const bw = engine.createProduct(s, { sellingName: "Billie Wide", sellingPrice: 1090, category: "กางเกง", status: "active", images: [], brandId: brand });
    const other = engine.createProduct(s, { sellingName: "Nova Jogger", sellingPrice: 1090, category: "กางเกง", status: "active", images: [], brandId: brand });
    ids.a = engine.addVariant(s, bw, { color: "ดำ", size: "M", purchasePrice: 400, sellingPrice: 1090 });
    ids.b = engine.addVariant(s, bw, { color: "ดำ", size: "L", purchasePrice: 400, sellingPrice: 1090 });
    ids.c = engine.addVariant(s, bw, { color: "ขาว", size: "M", purchasePrice: 400, sellingPrice: 1090 });
    ids.d = engine.addVariant(s, bw, { color: "ขาว", size: "L", purchasePrice: 400, sellingPrice: 1090 });
    ids.other = engine.addVariant(s, other, { color: "ดำ", size: "M", purchasePrice: 400, sellingPrice: 1090 });
  });
  return { state, ...ids };
}

describe("แจ้งเตือนต้องตัดเพิ่ม", () => {
  it("ระดับตามสต็อก: <=10 ด่วนทันที, 11-20 ด่วน, มากกว่านั้นไม่แจ้ง", () => {
    expect(cutLevel(0)).toBe("now");
    expect(cutLevel(10)).toBe("now");
    expect(cutLevel(11)).toBe("urgent");
    expect(cutLevel(20)).toBe("urgent");
    expect(cutLevel(21)).toBeUndefined();
  });

  it("เฉพาะรุ่นหลัก ที่เคยขาย และไม่มีชิ้นตัดรอเย็บ เรียงด่วนทันทีก่อน", () => {
    const { state, wh, a, b, c, d, other } = seed();
    const next = produce(state, (s) => {
      engine.stockIn(s, { itemType: "product", date: DATE, warehouseId: wh, receivedBy: "u1", receivedByName: "รับ", lines: [{ itemId: a, qty: 15 }, { itemId: b, qty: 5 }, { itemId: c, qty: 50 }, { itemId: d, qty: 3 }, { itemId: other, qty: 1 }] });
      engine.recordFactoryWip(s, { date: DATE, actorId: "u1", actorName: "คุณ", kind: "opening", lines: [{ variantId: d, qty: 10 }] });
    });
    // a: 15 ด่วน / b: 5 ด่วนทันที / c: 50 พอ / d: 3 แต่มีรอเย็บ / other: ไม่ใช่รุ่นหลัก
    const demand = new Map([[a, 30], [b, 8], [c, 30], [d, 30], [other, 30]]);
    const rows = cutAlerts(next, demand);
    expect(rows.map((r) => r.variantId)).toEqual([b, a]);
    expect(rows[0]).toMatchObject({ level: "now", stock: 5, suggestCut: 3 });
    expect(rows[1]).toMatchObject({ level: "urgent", stock: 15, suggestCut: 15 });
  });

  it("ไม่เคยขาย (ยอดขาย 0 หรือไม่มี) ไม่แจ้ง", () => {
    const { state, a, b } = seed();
    expect(cutAlerts(state, new Map([[a, 0]]))).toEqual([]);
    void b;
  });
});
