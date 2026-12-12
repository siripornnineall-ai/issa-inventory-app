import { describe, it, expect } from "vitest";
import { produce } from "immer";
import { emptyState } from "./state";
import * as engine from "./engine";

const DATE = new Date().toISOString();

function seed() {
  const ids = { warehouse: "", v1: "", v2: "" };
  const state = produce(emptyState(), (d) => {
    ids.warehouse = engine.upsertWarehouse(d, { name: "คลังหลัก", type: "main" });
    const p = engine.createProduct(d, { sellingName: "Wendy Mid", sellingPrice: 1000, category: "กางเกงขายาว", status: "active", images: [] });
    ids.v1 = engine.addVariant(d, p, { color: "ขาว", size: "M", purchasePrice: 400, sellingPrice: 1000, storageLocation: "เดิม" });
    ids.v2 = engine.addVariant(d, p, { color: "ดำ", size: "M", purchasePrice: 400, sellingPrice: 1000 });
  });
  return { state, ...ids };
}

const base = (s: ReturnType<typeof seed>) => ({ itemType: "product" as const, date: DATE, warehouseId: s.warehouse, receivedBy: "u1", receivedByName: "รับ", lines: [{ itemId: s.v1, qty: 3 }, { itemId: s.v2, qty: 2 }] });

describe("รับเข้า: เลือกชั้นวาง", () => {
  it("ตั้งตำแหน่งจัดเก็บของทุกตัวเลือกในใบเป็นชั้นที่เลือก", () => {
    const s = seed();
    const next = produce(s.state, (d) => {
      engine.stockIn(d, { ...base(s), storageLocation: "ชั้น 2" });
    });
    expect(next.variants[s.v1].storageLocation).toBe("ชั้น 2");
    expect(next.variants[s.v2].storageLocation).toBe("ชั้น 2");
  });
  it("ไม่เลือกชั้น = ไม่เปลี่ยนตำแหน่งเดิม", () => {
    const s = seed();
    const next = produce(s.state, (d) => {
      engine.stockIn(d, base(s));
    });
    expect(next.variants[s.v1].storageLocation).toBe("เดิม");
    expect(next.variants[s.v2].storageLocation).toBeUndefined();
  });
});
