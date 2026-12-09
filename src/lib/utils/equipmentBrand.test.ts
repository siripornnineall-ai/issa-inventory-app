import { describe, it, expect } from "vitest";
import { brandForEquipment } from "./equipmentBrand";
import type { Brand } from "@/lib/types";

const b = (id: string, name: string): Brand => ({ id, name, code: id, active: true, createdAt: "2026-10-01T00:00:00.000Z" });
const brands = [b("ap", "ISSA Apparel"), b("ac", "ISSA Activewear"), b("fs", "Fasonaf")];

describe("เดาแบรนด์ของอุปกรณ์", () => {
  it("ตามชื่อ/ประเภท", () => {
    expect(brandForEquipment({ name: "เลเบิ้ล Fasonaf" }, "เลเบิ้ลไซซ์", brands)?.id).toBe("fs");
    expect(brandForEquipment({ name: "เลเบิ้ล Issa" }, "เลเบิ้ลไซซ์", brands)?.id).toBe("ap");
    expect(brandForEquipment({ name: "ถุงซิป Active" }, "ถุงแบรนด์ ISSA Activewear", brands)?.id).toBe("ac");
    expect(brandForEquipment({ name: "ถุงพัสดุ X" }, "ถุงแบรนด์ ISSA Activewear", brands)?.id).toBe("ac");
    expect(brandForEquipment({ name: "ตะขอกางเกง" }, "กระดุม/ซิป", brands)).toBeUndefined();
  });
});
