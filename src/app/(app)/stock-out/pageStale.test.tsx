import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import StockOutPage from "./page";
import { useStore } from "@/lib/store";
import { emptyState } from "@/lib/store/state";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { getSession: async () => ({ data: { session: null } }) } }) }));
vi.mock("@/components/layout/Header", () => ({ Header: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("@/lib/toast", () => ({ toastError: vi.fn(), toastSuccess: vi.fn() }));
vi.mock("@/lib/utils/beep", () => ({ playBeep: vi.fn(), primeAudio: vi.fn() }));
vi.mock("@/components/stock/CameraScanner", () => ({ CameraScanner: () => null }));

// ดึงข้อมูลจากฐานข้อมูล (จำลอง): ฐานข้อมูลมีของ 1 ชิ้นที่เพิ่งรับเข้าจากอีกเครื่อง
const refresh = vi.hoisted(() => ({ calls: 0, dbQty: 1 }));
vi.mock("@/lib/store/refresh", () => ({
  refreshAppData: async () => {
    refresh.calls += 1;
    useStore.setState({ variantStock: { "vBlk::w1": { variantId: "vBlk", warehouseId: "w1", qtyOnHand: refresh.dbQty, qtyReserved: 0, updatedAt: "" } } } as never);
    return "ok";
  },
  msSinceLastRefresh: () => 0,
  markRefreshed: () => undefined,
}));

const iso = "2026-12-01T00:00:00.000Z";

function seed() {
  useStore.getState().actions.hydrate({
    ...emptyState(),
    users: { u1: { id: "u1", name: "นัท", email: "c@x.com", role: "admin", active: true, createdAt: iso } },
    currentUserId: "u1",
    warehouses: { w1: { id: "w1", name: "คลังหลัก", type: "main", active: true, createdAt: iso } },
    brands: { b1: { id: "b1", name: "ISSA", code: "IS", active: true, createdAt: iso } },
    products: { p1: { id: "p1", sellingName: "Belle booty", brandId: "b1", modelCode: "BEB", images: [] } },
    variants: { vBlk: { id: "vBlk", productId: "p1", color: "เบจ", size: "L", sku: "IS-BEB-BEG-L", active: true, isDefective: false, purchasePrice: 0, sellingPrice: 1090 } },
    variantStock: {}, // เครื่องนี้ยังไม่เห็นของที่เพิ่งรับเข้า
  } as never);
}

describe("เบิกออก: ยอดในเครื่องเก่า (เพิ่งรับเข้าจากอีกเครื่อง)", () => {
  beforeEach(() => {
    cleanup();
    window.localStorage.clear();
    refresh.calls = 0;
    refresh.dbQty = 1;
    seed();
  });

  it("ยิงสินค้าที่เครื่องนี้เห็นว่ามี 0 → ดึงยอดล่าสุดมาเองและบันทึกเบิกออกได้ ไม่ขึ้นว่าไม่มีของ", async () => {
    render(<StockOutPage />);
    const input = screen.getByPlaceholderText(/ค้นหาสินค้า/);
    fireEvent.change(input, { target: { value: "IS-BEB-BEG-L" } });
    fireEvent.keyDown(input, { key: "Enter" });
    // เห็นว่าไม่พอ → ดึงยอดเองเบื้องหลัง
    await waitFor(() => expect(refresh.calls).toBeGreaterThanOrEqual(1));
    fireEvent.click(screen.getAllByRole("button", { name: "บันทึกการเบิกออก" })[0]);
    await waitFor(() => expect(Object.keys(useStore.getState().stockOutDocs)).toHaveLength(1));
    expect(useStore.getState().variantStock["vBlk::w1"].qtyOnHand).toBe(0);
  });

  it("ถ้าฐานข้อมูลก็ไม่มีของจริง ๆ (ดึงแล้วยังเป็น 0) ยังปฏิเสธเหมือนเดิม ไม่ตัดสต็อกติดลบ", async () => {
    refresh.dbQty = 0;
    render(<StockOutPage />);
    const input = screen.getByPlaceholderText(/ค้นหาสินค้า/);
    fireEvent.change(input, { target: { value: "IS-BEB-BEG-L" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(refresh.calls).toBeGreaterThanOrEqual(1));
    fireEvent.click(screen.getAllByRole("button", { name: "บันทึกการเบิกออก" })[0]);
    await waitFor(() => expect(refresh.calls).toBeGreaterThanOrEqual(2)); // ดึงอีกรอบก่อนบันทึก
    expect(Object.keys(useStore.getState().stockOutDocs)).toHaveLength(0);
  });
});
