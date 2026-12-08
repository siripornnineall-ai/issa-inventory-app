import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent, within } from "@testing-library/react";
import { produce } from "immer";
import ProductionPlanPage from "./page";
import { useStore } from "@/lib/store";
import { emptyState } from "@/lib/store/state";
import * as engine from "@/lib/store/engine";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }) }));
vi.mock("@/components/layout/Header", () => ({ Header: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("@/lib/toast", () => ({ toastError: vi.fn(), toastSuccess: vi.fn() }));

let productId = "";
let variantId = "";
// ยอดที่ "ฐานข้อมูล" เก็บไว้ (ตาราง production_incoming) และรายการที่ถูกเรียกบันทึก
const db = { incoming: new Map<string, number>(), saved: [] as { variantId: string; qty: number }[][] };

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from() {
      const chain: Record<string, unknown> = {};
      for (const f of ["select", "order", "limit", "range"]) chain[f] = () => chain;
      chain.then = (resolve: (r: unknown) => unknown) => Promise.resolve(resolve({ data: [{ month: "2026-10-01", product_id: productId, color: "ดำ", size: "M", qty: 100 }], error: null }));
      return chain;
    },
  }),
}));
vi.mock("@/lib/supabase/productionIncoming", () => ({
  loadIncoming: () => Promise.resolve(new Map(db.incoming)),
  saveIncoming: (_s: unknown, edits: { variantId: string; qty: number }[]) => {
    db.saved.push(edits);
    for (const e of edits) {
      if (e.qty > 0) db.incoming.set(e.variantId, e.qty);
      else db.incoming.delete(e.variantId);
    }
    return Promise.resolve();
  },
}));

function seed(role: "admin" | "sales" = "admin") {
  const state = produce(emptyState(), (d) => {
    const wh = engine.upsertWarehouse(d, { name: "คลังหลัก", type: "main" });
    const brand = engine.upsertBrand(d, { name: "ISSA Apparel", code: "IS" });
    productId = engine.createProduct(d, { sellingName: "Billie Slim", sellingPrice: 1000, category: "กางเกง", status: "active", images: [], brandId: brand });
    variantId = engine.addVariant(d, productId, { color: "ดำ", size: "M", purchasePrice: 400, sellingPrice: 1000 });
    engine.stockIn(d, { itemType: "product", date: "2026-11-10T00:00:00.000Z", warehouseId: wh, receivedBy: "u1", receivedByName: "รับ", lines: [{ itemId: variantId, qty: 30 }] });
    d.users.u1 = { id: "u1", name: "ผู้ใช้", email: "a@x.com", role, active: true, createdAt: "2026-11-01T00:00:00.000Z" } as never;
    d.currentUserId = "u1";
  });
  useStore.getState().actions.hydrate(state as never);
}

const needTable = (c: HTMLElement) => c.querySelectorAll("table:not([data-material]):not([data-incoming])")[2] as HTMLTableElement;

describe("หน้าวางแผนผลิต: กรอกสั่งผลิตแล้วยังไม่เข้า", () => {
  beforeEach(() => {
    cleanup();
    db.incoming = new Map();
    db.saved = [];
    seed();
  });

  it("กรอกแล้วบันทึก เก็บลงฐานข้อมูล และที่ต้องผลิตลดลงตามยอดที่กรอก", async () => {
    const { container } = render(<ProductionPlanPage />);
    const input = (await screen.findByLabelText("สั่งผลิต Billie Slim ดำ M")) as HTMLInputElement;
    // ขาย 100 คลัง 30 -> ต้องผลิต 70
    expect(within(needTable(container)).getAllByText("-70").length).toBeGreaterThan(0);
    const save = screen.getByRole("button", { name: "บันทึก" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true); // ยังไม่ได้แก้
    fireEvent.change(input, { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: /บันทึก \(1 ช่อง\)/ }));
    await waitFor(() => expect(db.saved).toEqual([[{ variantId, qty: 50 }]]));
    // ขาย 100 - (คลัง 30 + สั่งผลิตแล้ว 50) = 20
    await waitFor(() => expect(within(needTable(container)).getAllByText("-20").length).toBeGreaterThan(0));
    expect((screen.getByLabelText("สั่งผลิต Billie Slim ดำ M") as HTMLInputElement).value).toBe("50");
  });

  it("ติ๊กออก ไม่นับของที่สั่งผลิตแล้วยังไม่เข้า ที่ต้องผลิตกลับมาเป็น 70 แต่ยังเห็นยอดที่กรอกไว้", async () => {
    db.incoming = new Map([[variantId, 50]]);
    const { container } = render(<ProductionPlanPage />);
    await waitFor(() => expect(within(needTable(container)).getAllByText("-20").length).toBeGreaterThan(0));
    fireEvent.click(screen.getByLabelText("นับของที่สั่งผลิตแล้วยังไม่เข้า รวมด้วย"));
    await waitFor(() => expect(within(needTable(container)).getAllByText("-70").length).toBeGreaterThan(0));
    expect((screen.getByLabelText("สั่งผลิต Billie Slim ดำ M") as HTMLInputElement).value).toBe("50");
  });

  it("ลบตัวเลขให้ว่างแล้วบันทึก = ลบยอดนั้นทิ้ง (ส่งจำนวน 0)", async () => {
    db.incoming = new Map([[variantId, 50]]);
    render(<ProductionPlanPage />);
    const input = (await screen.findByLabelText("สั่งผลิต Billie Slim ดำ M")) as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe("50"));
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /บันทึก \(1 ช่อง\)/ }));
    await waitFor(() => expect(db.saved).toEqual([[{ variantId, qty: 0 }]]));
  });

  it("ผู้ใช้ที่ไม่มีสิทธิ์แก้สินค้าเห็นตัวเลขอย่างเดียว กรอกไม่ได้", async () => {
    cleanup();
    seed("sales");
    db.incoming = new Map([[variantId, 50]]);
    render(<ProductionPlanPage />);
    await waitFor(() => expect(screen.getAllByText(/สั่งผลิตแล้ว ยังไม่เข้า/).length).toBeGreaterThan(0));
    expect(screen.queryByLabelText("สั่งผลิต Billie Slim ดำ M")).toBeNull();
    expect(screen.queryByRole("button", { name: /บันทึก/ })).toBeNull();
  });
});
