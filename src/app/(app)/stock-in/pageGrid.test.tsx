import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import StockInPage from "./page";
import { useStore } from "@/lib/store";
import { emptyState } from "@/lib/store/state";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { getSession: async () => ({ data: { session: null } }) } }) }));
vi.mock("@/components/layout/Header", () => ({ Header: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("@/lib/toast", () => ({ toastError: vi.fn(), toastSuccess: vi.fn() }));
vi.mock("@/lib/utils/beep", () => ({ playBeep: vi.fn(), primeAudio: vi.fn() }));
vi.mock("@/components/stock/CameraScanner", () => ({ CameraScanner: () => null }));

const iso = "2026-10-05T00:00:00.000Z";
const v = (id: string, color: string, size: string) => ({ id, productId: "p1", color, size, sku: `IS-BS-${color}-${size}`, active: true, isDefective: false, purchasePrice: 200 });

function seed() {
  useStore.getState().actions.hydrate({
    ...emptyState(),
    users: { u1: { id: "u1", name: "รับของ", email: "c@x.com", role: "admin", active: true, createdAt: iso } },
    currentUserId: "u1",
    warehouses: { w1: { id: "w1", name: "คลังหลัก", type: "main", active: true, createdAt: iso } },
    brands: { b1: { id: "b1", name: "ISSA", code: "IS", active: true, createdAt: iso } },
    products: { p1: { id: "p1", sellingName: "Billie Slim", brandId: "b1", modelCode: "BS", images: [] } },
    variants: { a: v("a", "ดำ", "S"), b: v("b", "ดำ", "M"), c: v("c", "ขาว", "S"), d: v("d", "ขาว", "M") },
  } as never);
}

// ยิง SKU เพื่อให้ตารางของรุ่นขึ้น (เพิ่มรายการ 1 ชิ้น)
function addByScan(sku: string) {
  const input = screen.getByPlaceholderText(/ค้นหาสินค้า/);
  fireEvent.change(input, { target: { value: sku } });
  fireEvent.keyDown(input, { key: "Enter" });
}
const cell = (color: string, size: string) => screen.getByLabelText(`รับ Billie Slim ${color} ${size}`) as HTMLInputElement;

describe("หน้ารับสินค้าเข้า: กรอกเป็นตาราง สี × ไซซ์", () => {
  beforeEach(() => {
    cleanup();
    window.localStorage.clear();
    seed();
  });

  it("เลือกสินค้าแล้วขึ้นตารางทุกสี/ไซซ์ของรุ่น กรอกจำนวนในช่อง แล้วบันทึกได้ครบทุกช่อง ราคาต่อรุ่นใช้กับทุกช่อง", () => {
    render(<StockInPage />);
    addByScan("IS-BS-ดำ-S");
    expect(cell("ดำ", "S").value).toBe("1"); // จากการยิง 1 ชิ้น
    expect(cell("ขาว", "M").value).toBe(""); // ช่องอื่นของรุ่นเดียวกันว่างให้กรอก

    fireEvent.change(cell("ดำ", "S"), { target: { value: "5" } });
    fireEvent.change(cell("ดำ", "M"), { target: { value: "8" } });
    fireEvent.change(cell("ขาว", "M"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("ราคาต่อหน่วย Billie Slim"), { target: { value: "250" } });

    fireEvent.click(screen.getAllByRole("button", { name: "บันทึกการรับเข้า" })[0]);
    const s = useStore.getState();
    expect(s.variantStock["a::w1"].qtyOnHand).toBe(5);
    expect(s.variantStock["b::w1"].qtyOnHand).toBe(8);
    expect(s.variantStock["d::w1"].qtyOnHand).toBe(3);
    expect(s.variantStock["c::w1"]).toBeUndefined(); // ช่องที่ไม่กรอกไม่ถูกรับ
    const doc = Object.values(s.stockInDocs)[0];
    expect(doc.lines).toHaveLength(3);
    expect(doc.lines.every((l) => l.unitCost === 250)).toBe(true);
  });

  it("ลบตัวเลขในช่อง (ว่างหรือ 0) = เอารายการนั้นออก ไม่ถูกบันทึก", () => {
    render(<StockInPage />);
    addByScan("IS-BS-ดำ-S");
    fireEvent.change(cell("ดำ", "M"), { target: { value: "4" } });
    fireEvent.change(cell("ดำ", "S"), { target: { value: "" } });
    fireEvent.click(screen.getAllByRole("button", { name: "บันทึกการรับเข้า" })[0]);
    const s = useStore.getState();
    expect(Object.values(s.stockInDocs)[0].lines).toHaveLength(1);
    expect(s.variantStock["b::w1"].qtyOnHand).toBe(4);
    expect(s.variantStock["a::w1"]).toBeUndefined();
  });
});
