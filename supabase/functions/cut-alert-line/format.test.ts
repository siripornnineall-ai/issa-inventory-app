import { describe, it, expect } from "vitest";
import { buildMessage, MAX_TEXT, thaiDate, type CutAlert } from "./format";

const row = (o: Partial<CutAlert>): CutAlert => ({ product_name: "Billie Wide", shape: "ทรงกระบอกใหญ่", color: "ดำ", size: "M", stock: 3, demand: "20.00", suggest_cut: 17, level: "now", ...o });

describe("ข้อความแจ้งเตือนต้องตัดเพิ่ม", () => {
  it("ไม่มีรายการ = ไม่ส่ง", () => {
    expect(buildMessage([], new Date(), "https://x")).toBeNull();
  });
  it("แยกด่วนทันที/ด่วน จัดกลุ่มตามรุ่น มีลิงก์ท้ายข้อความ", () => {
    const msg = buildMessage([row({}), row({ size: "L", stock: 15, level: "urgent", suggest_cut: 5 })], new Date("2026-12-30T01:00:00Z"), "https://app/cut-more")!;
    expect(msg).toContain("30 ธ.ค. 2026");
    expect(msg).toContain("ด่วนทันที 1 รายการ · ด่วน 1 รายการ");
    expect(msg).toContain("• ดำ M: คลัง 3 · ขาย 20/เดือน · ควรตัด 17");
    expect(msg).toContain("• ดำ L: คลัง 15");
    expect(msg.trim().endsWith("https://app/cut-more")).toBe(true);
  });
  it("รายการเยอะไม่เกินความยาวที่ LINE รับ และบอกจำนวนที่ตัดออก", () => {
    const rows = Array.from({ length: 400 }, (_, i) => row({ size: `S${i}`, product_name: `รุ่น ${i % 7}` }));
    const msg = buildMessage(rows, new Date(), "https://app")!;
    expect(msg.length).toBeLessThanOrEqual(MAX_TEXT + 200);
    expect(msg).toMatch(/…และอีก \d+ รายการ/);
  });
  it("วันที่ใช้เวลาไทย (เลยเที่ยงคืน UTC+7 เป็นวันถัดไป)", () => {
    expect(thaiDate(new Date("2026-12-30T18:00:00Z"))).toBe("31 ธ.ค. 2026");
  });
});

import { buildFlex } from "./format";

describe("การ์ดตาราง (Flex)", () => {
  it("ไม่มีรายการ = null", () => {
    expect(buildFlex([], new Date(), "https://x")).toBeNull();
  });
  it("หนึ่งการ์ดต่อรุ่น มีแถวตามจำนวนรายการ", () => {
    const f = buildFlex([row({}), row({ size: "L" }), row({ product_name: "Wendy Mid", shape: "ทรงขากระบอกกลาง", level: "urgent" })], new Date("2026-12-30T01:00:00Z"), "https://app")!;
    const c = f.contents as { contents: { body: { contents: unknown[] } }[] };
    expect(c.contents).toHaveLength(2);
    expect(c.contents[0].body.contents).toHaveLength(2 + 2); // หัวตาราง + เส้น + 2 แถว
    expect(f.altText).toContain("ด่วนทันที 2 · ด่วน 1");
  });
});
