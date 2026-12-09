import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import EquipmentStockOverviewPage from "./page";
import { useStore } from "@/lib/store";
import { emptyState } from "@/lib/store/state";

vi.mock("@/components/layout/Header", () => ({ Header: ({ title }: { title: string }) => <h1>{title}</h1> }));

const NOW = "2026-10-05T00:00:00.000Z";
function eq(id: string, name: string) {
  return { id, name, code: id, type: "packaging", images: [], purchasePricePerUnit: 3, unit: "ม้วน", reorderPoint: 5, reorderQty: 10, status: "active", createdAt: NOW, updatedAt: NOW };
}

describe("หน้าสต็อกภาพรวมอุปกรณ์: ซ่อนรายการไม่มีสต็อก + แบรนด์", () => {
  beforeEach(() => {
    cleanup();
    useStore.getState().actions.hydrate({
      ...emptyState(),
      brands: { fs: { id: "fs", name: "Fasonaf", code: "FS", active: true, color: "#691C32", createdAt: NOW } },
      warehouses: { w1: { id: "w1", name: "คลังหลัก", type: "main", active: true, createdAt: NOW } },
      equipment: { a: eq("a", "เลเบิ้ล Fasonaf"), b: eq("b", "ถุงใส ว่าง") },
      equipmentStock: { "a::w1": { itemId: "a", warehouseId: "w1", qtyOnHand: 12, qtyReserved: 0 } },
    } as never);
  });

  it("ตั้งต้นซ่อนรายการที่ไม่มีสต็อก ติ๊กออกแล้วเห็นทั้งหมด", () => {
    render(<EquipmentStockOverviewPage />);
    expect(screen.getByText("เลเบิ้ล Fasonaf")).toBeTruthy();
    expect(screen.queryByText("ถุงใส ว่าง")).toBeNull();
    fireEvent.click(screen.getByLabelText("ซ่อนรายการที่ไม่มีสต็อก"));
    expect(screen.getByText("ถุงใส ว่าง")).toBeTruthy();
  });

  it("รายการของแบรนด์มีป้ายแบรนด์และแถบสีประจำแบรนด์", () => {
    const { container } = render(<EquipmentStockOverviewPage />);
    expect(screen.getAllByText("Fasonaf").length).toBeGreaterThan(0); // ป้ายแบรนด์ (ไม่มีโลโก้ = ป้ายชื่อ)
    const card = container.querySelector("#eq-" + "เลเบิ้ล fasonaf".replace(/\s+/g, "")) as HTMLElement | null ?? container.querySelector('[id^="eq-"]');
    expect(card?.getAttribute("style") ?? "").toContain("--bar");
  });
});
