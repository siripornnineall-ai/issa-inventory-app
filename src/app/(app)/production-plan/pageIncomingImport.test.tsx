import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent } from "@testing-library/react";
import { produce } from "immer";
import ProductionPlanPage from "./page";
import { useStore } from "@/lib/store";
import { emptyState } from "@/lib/store/state";
import * as engine from "@/lib/store/engine";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }) }));
vi.mock("@/components/layout/Header", () => ({ Header: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("@/lib/toast", () => ({ toastError: vi.fn(), toastSuccess: vi.fn() }));

let variantId = "";
let otherId = "";
let productId = "";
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
    const p = (productId = engine.createProduct(d, { sellingName: "Billie Slim", sellingPrice: 1000, category: "กางเกง", status: "active", images: [], brandId: brand }));
    variantId = engine.addVariant(d, p, { color: "ดำ", size: "M", purchasePrice: 400, sellingPrice: 1000 });
    otherId = engine.addVariant(d, p, { color: "ขาว", size: "M", purchasePrice: 400, sellingPrice: 1000 });
    engine.stockIn(d, { itemType: "product", date: "2026-11-10T00:00:00.000Z", warehouseId: wh, receivedBy: "u1", receivedByName: "รับ", lines: [{ itemId: variantId, qty: 30 }] });
    d.users.u1 = { id: "u1", name: "ผู้ใช้", email: "a@x.com", role, active: true, createdAt: "2026-11-01T00:00:00.000Z" } as never;
    d.currentUserId = "u1";
  });
  useStore.getState().actions.hydrate(state as never);
}

const csvFile = (text: string) => new File([text], "สั่งผลิต.csv", { type: "text/csv" });

describe("หน้าวางแผนผลิต: นำเข้าสั่งผลิตแล้วจากไฟล์", () => {
  beforeEach(() => {
    cleanup();
    db.incoming = new Map();
    db.saved = [];
  });

  it("อ่านไฟล์รายการ โชว์สรุป แล้วกดยืนยันบันทึกลงช่อง", async () => {
    seed();
    render(<ProductionPlanPage />);
    const input = (await screen.findByLabelText("ไฟล์สั่งผลิตแล้ว")) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [csvFile("รุ่น,สี,ไซซ์,จำนวน\nBillie Slim,ดำ,M,40\nรุ่นไม่มี,ดำ,M,5")] } });
    await screen.findByText(/จับคู่ได้/);
    expect(screen.getByText(/ข้ามรุ่นที่ไม่พบในระบบ: รุ่นไม่มี/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /ยืนยันและบันทึก/ }));
    await waitFor(() => expect(db.saved).toEqual([[{ variantId, qty: 40 }]]));
  });

  it("ติ๊กล้างช่องอื่น: ช่องที่มียอดเดิมแต่ไม่อยู่ในไฟล์ถูกตั้งเป็น 0", async () => {
    seed();
    db.incoming.set(otherId, 7);
    render(<ProductionPlanPage />);
    const input = (await screen.findByLabelText("ไฟล์สั่งผลิตแล้ว")) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [csvFile("รุ่น,สี,ไซซ์,จำนวน\nBillie Slim,ดำ,M,40")] } });
    await screen.findByText(/จับคู่ได้/);
    fireEvent.click(screen.getByLabelText(/ล้างช่องอื่นของรุ่นที่อยู่ในไฟล์/));
    fireEvent.click(screen.getByRole("button", { name: /ยืนยันและบันทึก/ }));
    await waitFor(() => expect(db.saved).toHaveLength(1));
    expect(db.saved[0]).toEqual(expect.arrayContaining([{ variantId, qty: 40 }, { variantId: otherId, qty: 0 }]));
  });

  it("ผู้ไม่มีสิทธิ์แก้ไม่เห็นช่องนำเข้า", async () => {
    seed("sales");
    render(<ProductionPlanPage />);
    await screen.findByText(/วางแผนผลิต/);
    expect(screen.queryByLabelText("ไฟล์สั่งผลิตแล้ว")).toBeNull();
  });

  it("ปุ่มรีเซ็ต: ล้างทุกช่องที่มียอด (หลังยืนยัน)", async () => {
    seed();
    db.incoming.set(variantId, 7);
    db.incoming.set(otherId, 9);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<ProductionPlanPage />);
    fireEvent.click(await screen.findByRole("button", { name: /ล้างยอดสั่งผลิตแล้วทั้งหมด/ }));
    await waitFor(() => expect(db.saved).toHaveLength(1));
    expect(db.saved[0]).toEqual(expect.arrayContaining([{ variantId, qty: 0 }, { variantId: otherId, qty: 0 }]));
    expect(db.incoming.size).toBe(0);
  });

  it("ปุ่มล้างทั้งรุ่น: ล้างเฉพาะรุ่นนั้น", async () => {
    seed();
    db.incoming.set(variantId, 7);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<ProductionPlanPage />);
    fireEvent.click(await screen.findByText("ล้างทั้งรุ่น"));
    await waitFor(() => expect(db.saved).toEqual([[{ variantId, qty: 0 }]]));
  });
});
