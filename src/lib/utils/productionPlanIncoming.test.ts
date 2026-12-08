import { describe, expect, it } from "vitest";
import { produce } from "immer";
import { emptyState } from "@/lib/store/state";
import * as engine from "@/lib/store/engine";
import { planCell, planSheetRows, productionPlan } from "./productionPlan";

function seed() {
  const ids = { product: "", variant: "" };
  const state = produce(emptyState(), (d) => {
    const wh = engine.upsertWarehouse(d, { name: "คลังหลัก", type: "main" });
    ids.product = engine.createProduct(d, { sellingName: "Billie Slim", sellingPrice: 1000, category: "กางเกง", status: "active", images: [] } as never);
    ids.variant = engine.addVariant(d, ids.product, { color: "ดำ", size: "M", purchasePrice: 400, sellingPrice: 1000 });
    engine.stockIn(d, { itemType: "product", date: "2026-11-10T00:00:00.000Z", warehouseId: wh, receivedBy: "u1", receivedByName: "รับ", lines: [{ itemId: ids.variant, qty: 30 }] });
  });
  return { state, ...ids };
}

describe("productionPlan: สั่งผลิตแล้วยังไม่เข้า", () => {
  it("planCell: ของที่นับรวมถูกหักจากที่ต้องผลิตเหมือนคลัง", () => {
    expect(planCell(100, 30, 0, 0, 1, 50)).toMatchObject({ have: 80, need: 20, incoming: 50 });
  });

  it("นับรวม (ค่าตั้งต้น) = ที่ต้องผลิตลดลง / ไม่นับ = เหมือนไม่ได้กรอก แต่ยังเห็นยอดที่กรอกไว้", () => {
    const { state, product, variant } = seed();
    const base = [{ productId: product, color: "ดำ", size: "M", qty: 100 }];
    const incoming = new Map([[variant, 50]]);
    const counted = productionPlan(state, base, { incoming })[0];
    expect(counted.totals).toMatchObject({ stock: 30, incoming: 50, have: 80, need: 20 });
    expect(counted.colors[0].cells.M).toMatchObject({ incoming: 50, have: 80, need: 20 });
    const notCounted = productionPlan(state, base, { incoming, includeIncoming: false })[0];
    expect(notCounted.totals).toMatchObject({ incoming: 50, have: 30, need: 70 });
    expect(notCounted.colors[0].cells.M.incoming).toBe(50);
    // ไม่กรอกเลย = เหมือนเดิม
    expect(productionPlan(state, base)[0].totals).toMatchObject({ incoming: 0, have: 30, need: 70 });
  });

  it("ช่องที่ไม่มียอดขายและไม่มีสต็อกแต่มียอดสั่งผลิตไว้ ยังแสดง ไม่ตกหาย", () => {
    const { state, product, variant } = seed();
    const withOther = produce(state, (d) => {
      engine.addVariant(d, product, { color: "ขาว", size: "M", purchasePrice: 400, sellingPrice: 1000 });
    });
    const white = Object.values(withOther.variants).find((v) => v.color === "ขาว")!.id;
    const base = [{ productId: product, color: "ดำ", size: "M", qty: 100 }];
    expect(productionPlan(withOther, base)[0].colors.map((c) => c.color)).toEqual(["ดำ"]);
    const shown = productionPlan(withOther, base, { incoming: new Map([[white, 40], [variant, 0]]) })[0];
    expect(shown.colors.map((c) => c.color)).toContain("ขาว");
    expect(shown.colors.find((c) => c.color === "ขาว")!.cells.M.incoming).toBe(40);
  });

  it("Excel: มีตารางสั่งผลิตแล้วยังไม่เข้าเมื่อมีคนกรอกไว้ ไม่มีก็ไม่เพิ่มตาราง", () => {
    const { state, product, variant } = seed();
    const base = [{ productId: product, color: "ดำ", size: "M", qty: 100 }];
    const without = planSheetRows(state, productionPlan(state, base));
    const withInc = planSheetRows(state, productionPlan(state, base, { incoming: new Map([[variant, 50]]) }));
    expect(without[1].filter((x) => String(x).endsWith("· สั่งผลิตแล้ว ยังไม่เข้า"))).toHaveLength(0);
    expect(withInc[1].filter((x) => String(x).endsWith("· สั่งผลิตแล้ว ยังไม่เข้า"))).toHaveLength(1);
  });
});
