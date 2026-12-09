import { describe, expect, it } from "vitest";
import type { Equipment } from "@/lib/types";
import { groupColorRows, groupEquipment } from "./equipmentGroups";
import { equipmentLabel } from "./equipmentLabel";

const mk = (id: string, size: string, color?: string): Equipment =>
  ({ id, name: "เลเบิ้ล Issa", code: id, type: "x", size, color, unit: "โหล", images: [], purchasePricePerUnit: 0, reorderPoint: 0, reorderQty: 0, status: "active", createdAt: "", updatedAt: "" }) as unknown as Equipment;

describe("equipment colour rows", () => {
  it("รวมชื่อเดียวกันต่างสีเป็นกลุ่มเดียว แล้วแยกแถวตามสี", () => {
    const groups = groupEquipment([mk("a", "M", "เขียว"), mk("b", "S", "เขียว"), mk("c", "M", "ขาว"), mk("d", "S", "ขาว")]);
    expect(groups).toHaveLength(1);
    const g = groupColorRows(groups[0].items);
    expect(g.hasColors).toBe(true);
    expect([...g.colors].sort()).toEqual(["ขาว", "เขียว"]);
    expect(g.sizes).toEqual(["S", "M"]);
    expect(g.cell("ขาว", "M")?.id).toBe("c");
  });
  it("ไม่มีสีไม่ถือว่ามีสี และ label ใส่สีให้", () => {
    expect(groupColorRows([mk("a", "M")]).hasColors).toBe(false);
    expect(equipmentLabel(mk("a", "M", "ดำ"))).toBe("เลเบิ้ล Issa ดำ (M)");
  });
});
