import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";

const fake = vi.hoisted(() => ({ calls: [] as { fn: string; args: unknown }[], status: { token: true, secret: false, to: false } }));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    rpc: async (fn: string, args?: unknown) => {
      fake.calls.push({ fn, args });
      return { data: fn === "line_settings_status" ? fake.status : null, error: null };
    },
  }),
}));
vi.mock("@/lib/toast", () => ({ toastError: vi.fn(), toastSuccess: vi.fn() }));

import { LineSettingsCard } from "./LineSettingsCard";

describe("LineSettingsCard", () => {
  beforeEach(() => {
    fake.calls = [];
  });

  it("แสดงสถานะตั้งแล้ว/ยังไม่ตั้ง ไม่แสดงค่าลับ", async () => {
    render(<LineSettingsCard />);
    await waitFor(() => expect(screen.getAllByText("ตั้งค่าแล้ว").length).toBe(1));
    expect(screen.getAllByText("ยังไม่ตั้ง").length).toBe(2);
  });

  it("กดบันทึกส่งค่าที่กรอกไปฟังก์ชันฐานข้อมูล", async () => {
    render(<LineSettingsCard />);
    await waitFor(() => expect(screen.getAllByText("ตั้งค่าแล้ว").length).toBe(1));
    fireEvent.change(screen.getByLabelText("ID ปลายทาง"), { target: { value: "Cabc" } });
    fireEvent.click(screen.getByText("บันทึก"));
    await waitFor(() => expect(fake.calls.some((c) => c.fn === "set_line_settings")).toBe(true));
    expect(fake.calls.find((c) => c.fn === "set_line_settings")?.args).toEqual({ p_token: "", p_secret: "", p_to: "Cabc" });
  });
});
