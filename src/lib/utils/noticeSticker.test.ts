import { describe, it, expect } from "vitest";
import { DEFAULT_LABEL_CALIBRATION } from "./labelCalibration";
import { NOTICE_TEXTS, noticeCellSizeMm, noticeLayout } from "./noticeSticker";

describe("สติ๊กเกอร์แจ้งลูกค้า", () => {
  it("ข้อความตรงกับที่เจ้าของงานกำหนด", () => {
    const t = NOTICE_TEXTS.full;
    expect(t.title.join("")).toBe("กรุณาถ่ายวิดีโอก่อนแกะพัสดุ");
    expect(t.body.join("")).toBe("เพื่อใช้เป็นหลักฐานกรณีสินค้าไม่ครบหรือชำรุด");
    expect(t.small.join(" ")).toBe("หากไม่มีวิดีโอ ร้านขอสงวนสิทธิ์ ตามเงื่อนไขที่กฎหมายอนุญาต");
  });

  it("ขนาดดวงม้วนหักความสูง 0.4 มม. เหมือนป้าย QR ส่วน A4 ใช้ขนาดดวงตรง ๆ", () => {
    expect(noticeCellSizeMm({ ...DEFAULT_LABEL_CALIBRATION, paper: "roll", rollWidthMm: 50, rollHeightMm: 30 })).toEqual({ w: 50, h: 29.6 });
    expect(noticeCellSizeMm({ ...DEFAULT_LABEL_CALIBRATION, paper: "a4-sheet", cellWidthMm: 64, cellHeightMm: 34 })).toEqual({ w: 64, h: 34 });
  });

  it.each([
    [50, 29.6, "short"],
    [64, 34, "short"],
    [64, 34, "full"],
    [70, 100, "full"],
    [50, 25, "short"],
  ] as const)("ดวง %s×%s มม. (%s) ตัวอักษรกว้างไม่เกินดวงและสูงไม่เกินดวง", (w, h, v) => {
    const t = NOTICE_TEXTS[v];
    const L = noticeLayout(w, h, t);
    const longest = (lines: string[]) => Math.max(...lines.map((l) => l.length), 0);
    const widest = Math.max(longest(t.title) * L.titleMm * 0.49, longest(t.body) * L.bodyMm * 0.49, longest(t.small) * L.smallMm * 0.49);
    const textW = L.landscape ? w - L.padMm * 2 - L.iconMm : w - L.padMm * 2;
    expect(widest).toBeLessThanOrEqual(textW + 0.01);
    const textH = t.title.length * L.titleMm * 1.3 + t.body.length * L.bodyMm * 1.3 + t.small.length * L.smallMm * 1.3;
    const avail = L.landscape ? h - L.padMm * 2 : h - L.padMm * 2 - L.iconMm;
    expect(textH).toBeLessThanOrEqual(avail + 0.01);
    expect(L.titleMm).toBeGreaterThan(1.5);
  });

  it("ดวงกว้างกว่าสูงมากวางไอคอนซ้าย ดวงสูงวางไอคอนบน", () => {
    expect(noticeLayout(50, 30, NOTICE_TEXTS.short).landscape).toBe(true);
    expect(noticeLayout(70, 100, NOTICE_TEXTS.full).landscape).toBe(false);
  });
});
