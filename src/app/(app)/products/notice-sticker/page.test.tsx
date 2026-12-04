import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import NoticeStickerPage, { fullSheetCount } from "./page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

describe("พิมพ์สติ๊กเกอร์แจ้งลูกค้า", () => {
  beforeEach(() => {
    localStorage.clear();
    window.print = vi.fn();
  });
  afterEach(() => cleanup());

  it("แสดงข้อความของเจ้าของงานและพิมพ์ตามจำนวนดวงที่กรอก", () => {
    render(<NoticeStickerPage />);
    // ค่าตั้งต้นเป็นแผ่น A4 ดวง 50×25 มม. จึงเลือกข้อความย่อให้
    expect(screen.getAllByTestId("notice-sticker")).toHaveLength(1);
    expect(screen.getByText("ก่อนแกะพัสดุ")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("จำนวนดวง"), { target: { value: "5" } });
    expect(screen.getAllByTestId("notice-sticker")).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: /พิมพ์สติ๊กเกอร์ \(5 ดวง\)/ }));
    expect(window.print).toHaveBeenCalled();
  });

  it("ข้อความเต็มมีประโยคสงวนสิทธิ์ ข้อความย่อไม่มี", () => {
    render(<NoticeStickerPage />);
    expect(screen.queryByText("ตามเงื่อนไขที่กฎหมายอนุญาต")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /ข้อความเต็ม/ }));
    expect(screen.getByText("ตามเงื่อนไขที่กฎหมายอนุญาต")).toBeTruthy();
  });

  it("ปุ่มเต็มแผ่น A4 นับดวงตามขนาดดวงที่ตั้งไว้", () => {
    expect(fullSheetCount({ columns: 3, cellHeightMm: 34, rowGapMm: 3, marginTopMm: 2.5 })).toBe(24);
    render(<NoticeStickerPage />);
    fireEvent.click(screen.getByRole("button", { name: /เต็มแผ่น A4/ }));
    expect((screen.getByLabelText("จำนวนดวง") as HTMLInputElement).value).toBe(String(fullSheetCount({ columns: 3, cellHeightMm: 25, rowGapMm: 3, marginTopMm: 8 })));
  });
});
