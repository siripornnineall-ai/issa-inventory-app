import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent } from "@testing-library/react";
import { produce } from "immer";
import ResalePage from "./page";
import { useStore } from "@/lib/store";
import { emptyState } from "@/lib/store/state";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }) }));
vi.mock("@/components/layout/Header", () => ({ Header: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("@/lib/toast", () => ({ toastError: vi.fn(), toastSuccess: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

const list = [
  { id: "1", name: "Flow Wide", buyMin: 200, buyMax: 299, buyUnit: null, sellActivewearMin: 1036, sellActivewearMax: 1036, sellApparelMin: 840, sellApparelMax: 1190, sellFasonafMin: null, sellFasonafMax: null, note: null },
  { id: "2", name: "Hayden Hoodie", buyMin: 89, buyMax: 104, buyUnit: null, sellActivewearMin: null, sellActivewearMax: null, sellApparelMin: null, sellApparelMax: null, sellFasonafMin: 990, sellFasonafMax: 990, note: null },
];
const saved: unknown[] = [];
vi.mock("@/lib/supabase/resaleProducts", () => ({
  loadResaleProducts: () => Promise.resolve(list),
  saveResaleProduct: (_s: unknown, p: unknown) => {
    saved.push(p);
    return Promise.resolve();
  },
  deleteResaleProduct: () => Promise.resolve(),
}));

function seed(role: "admin" | "sales") {
  const state = produce(emptyState(), (d) => {
    d.users.u1 = { id: "u1", name: "ผู้ใช้", email: "a@x.com", role, active: true, createdAt: "2026-11-01T00:00:00.000Z" } as never;
    d.currentUserId = "u1";
  });
  useStore.getState().actions.hydrate(state as never);
}

describe("หน้าสินค้ารับมาขาย", () => {
  beforeEach(() => {
    cleanup();
    saved.length = 0;
  });
  it("แสดงรายการ ราคาซื้อ ราคาขาย และกำไรประมาณ", async () => {
    seed("admin");
    render(<ResalePage />);
    expect(await screen.findByText("Flow Wide")).toBeTruthy();
    expect(screen.getByText("200 – 299")).toBeTruthy();
    expect(screen.getByText("840 – 1,190")).toBeTruthy();
    expect(screen.getByText("541")).toBeTruthy(); // 840 - 299
  });
  it("ค้นหาด้วยชื่อ", async () => {
    seed("admin");
    render(<ResalePage />);
    await screen.findByText("Flow Wide");
    fireEvent.change(screen.getByLabelText("ค้นหาชื่อสินค้า"), { target: { value: "hayden" } });
    expect(screen.queryByText("Flow Wide")).toBeNull();
    expect(screen.getByText("Hayden Hoodie")).toBeTruthy();
  });
  it("ผู้มีสิทธิ์เพิ่มสินค้าได้ และกรอกช่องเดียวใช้เป็นทั้งต่ำสุด-สูงสุด", async () => {
    seed("admin");
    render(<ResalePage />);
    await screen.findByText("Flow Wide");
    fireEvent.click(screen.getByRole("button", { name: /เพิ่มสินค้า/ }));
    fireEvent.change(screen.getByLabelText("ชื่อสินค้า"), { target: { value: "New Top" } });
    fireEvent.change(screen.getByLabelText("ราคาซื้อ (บาท) ต่ำสุด"), { target: { value: "100" } });
    fireEvent.click(screen.getByRole("button", { name: "บันทึก" }));
    await waitFor(() => expect(saved.length).toBe(1));
    expect(saved[0]).toMatchObject({ name: "New Top", buyMin: 100, buyMax: 100 });
  });
  it("ผู้ไม่มีสิทธิ์แก้ไขไม่เห็นปุ่มเพิ่ม/แก้/ลบ", async () => {
    seed("sales");
    render(<ResalePage />);
    await screen.findByText("Flow Wide");
    expect(screen.queryByRole("button", { name: /เพิ่มสินค้า/ })).toBeNull();
    expect(screen.queryByLabelText("แก้ไข Flow Wide")).toBeNull();
  });
});
