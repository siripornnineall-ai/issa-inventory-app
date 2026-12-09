import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import EquipmentStockCountPage from "./page";
import { useStore } from "@/lib/store";
import { emptyState } from "@/lib/store/state";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { getSession: async () => ({ data: { session: null } }) } }) }));
vi.mock("@/components/layout/Header", () => ({ Header: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("@/lib/toast", () => ({ toastError: vi.fn(), toastSuccess: vi.fn() }));
vi.mock("@/lib/store/refresh", () => ({ refreshAppData: async () => undefined }));

const iso = "2026-10-05T00:00:00.000Z";
const eq = (id: string, size: string, color: string) => ({ id, name: "เลเบิ้ล Issa", code: id, type: "x", size, color, images: [], purchasePricePerUnit: 3, unit: "โหล", reorderPoint: 0, reorderQty: 0, status: "active", createdAt: iso, updatedAt: iso });

describe("นับสต็อกอุปกรณ์", () => {
  beforeEach(() => {
    cleanup();
    window.localStorage.clear();
    useStore.getState().actions.hydrate({
      ...emptyState(),
      users: { u1: { id: "u1", name: "นับ", email: "c@x.com", role: "admin", active: true, createdAt: iso } },
      currentUserId: "u1",
      warehouses: { w1: { id: "w1", name: "คลังหลัก", type: "main", active: true, createdAt: iso } },
      equipment: { gS: eq("gS", "S", "เขียว"), gM: eq("gM", "M", "เขียว"), wS: eq("wS", "S", "ขาว"), wM: eq("wM", "M", "ขาว") },
      equipmentStock: { "gS::w1": { itemId: "gS", warehouseId: "w1", qtyOnHand: 25, qtyReserved: 0 } },
    } as never);
  });

  it("แสดงตารางสี × ไซซ์ แล้วบันทึกปรับยอดเฉพาะช่องที่นับ", async () => {
    render(<EquipmentStockCountPage />);
    fireEvent.change(screen.getByPlaceholderText("พิมพ์ชื่ออุปกรณ์..."), { target: { value: "เลเบิ้ล" } });
    fireEvent.click(await screen.findByRole("button", { name: "เลเบิ้ล Issa" }));
    expect(screen.getAllByRole("spinbutton")).toHaveLength(4);
    fireEvent.change(screen.getByLabelText("นับ เลเบิ้ล Issa เขียว (S)"), { target: { value: "30" } });
    fireEvent.change(screen.getByLabelText("นับ เลเบิ้ล Issa ขาว (M)"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: /บันทึกผลการนับ \(2\)/ }));
    fireEvent.click(await screen.findByRole("button", { name: "ยืนยันบันทึก" }));
    await waitFor(() => expect(useStore.getState().equipmentStock["gS::w1"].qtyOnHand).toBe(30));
    expect(useStore.getState().equipmentStock["wM::w1"].qtyOnHand).toBe(12);
    expect(useStore.getState().equipmentStock["gM::w1"]?.qtyOnHand ?? 0).toBe(0);
    const reasons = Object.values(useStore.getState().movements).map((m) => m.reason);
    expect(reasons.every((r) => r?.startsWith("นับสต็อก"))).toBe(true);
  });
});
