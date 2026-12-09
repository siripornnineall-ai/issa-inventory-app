import { describe, it, expect } from "vitest";
import { emptyState, type AppState } from "@/lib/store/state";
import { defaultRecountMonth } from "./recountMatrix";

const mv = (id: string, createdAt: string, variantId: string) => ({
  id, createdAt, refNo: id, itemType: "product", itemId: variantId, variantId, itemName: "x", sku: "x",
  movementType: "adjustment", qtyChange: 1, qtyBefore: 0, qtyAfter: 1, warehouseToId: "w1", reason: "นับสต็อก — x", actorId: "u", actorName: "u",
});
const build = (list: ReturnType<typeof mv>[]) => ({ ...emptyState(), movements: Object.fromEntries(list.map((m) => [m.id, m])) }) as unknown as AppState;

describe("defaultRecountMonth", () => {
  it("ไม่เคยนับ = null", () => {
    expect(defaultRecountMonth(build([]))).toBeNull();
  });
  it("เดือนล่าสุดนับแค่ไม่กี่ตัวเลือก แต่เดือนก่อนนับเยอะ ใช้เดือนก่อน", () => {
    const nov = Array.from({ length: 30 }, (_, i) => mv("n" + i, "2026-11-10T10:00:00", "v" + i));
    expect(defaultRecountMonth(build([...nov, mv("d1", "2026-12-01T10:00:00", "v0")]))).toEqual({ year: 2026, month0: 10 });
  });
  it("เดือนล่าสุดนับมากพอ ใช้เดือนล่าสุด", () => {
    expect(defaultRecountMonth(build([mv("a", "2026-11-10T10:00:00", "v1"), mv("b", "2026-12-01T10:00:00", "v2")]))).toEqual({ year: 2026, month0: 11 });
  });
});
