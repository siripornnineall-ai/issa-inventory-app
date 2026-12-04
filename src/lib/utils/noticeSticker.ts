import type { LabelCalibration } from "./labelCalibration";
import { rollSizeMm } from "./labelPrintCss";

// สติ๊กเกอร์แจ้งลูกค้า "ถ่ายวิดีโอก่อนแกะพัสดุ" (ติดบนกล่องพัสดุ) พิมพ์ด้วยกระดาษเดียวกับป้าย QR/บาร์โค้ด
// ข้อความเป็นของเจ้าของงาน (4 ธ.ค. 2026) ห้ามเปลี่ยนคำโดยไม่ถาม

export type NoticeVariant = "full" | "short";

export interface NoticeText {
  title: string[]; // แต่ละรายการ = หนึ่งบรรทัด
  body: string[];
  small: string[];
}

export const NOTICE_TEXTS: Record<NoticeVariant, NoticeText> = {
  full: {
    title: ["กรุณาถ่ายวิดีโอ", "ก่อนแกะพัสดุ"],
    body: ["เพื่อใช้เป็นหลักฐานกรณี", "สินค้าไม่ครบหรือชำรุด"],
    small: ["หากไม่มีวิดีโอ ร้านขอสงวนสิทธิ์", "ตามเงื่อนไขที่กฎหมายอนุญาต"],
  },
  // ดวงเล็ก (เช่น 50x30 มม.) ตัวหนังสือเต็มข้อความจะเล็กเกินอ่าน ย่อเหลือใจความหลัก
  short: {
    title: ["กรุณาถ่ายวิดีโอ", "ก่อนแกะพัสดุ"],
    body: ["เพื่อใช้เป็นหลักฐานกรณี", "สินค้าไม่ครบหรือชำรุด"],
    small: [],
  },
};

// ขนาดดวงจริงที่ใช้พิมพ์ (มม.) ตรงกับที่ buildLabelPrintCss ตั้งให้ .qr-label-card
export function noticeCellSizeMm(c: LabelCalibration): { w: number; h: number } {
  if (c.paper === "roll") {
    const r = rollSizeMm(c);
    return { w: r.w, h: +(r.h - 0.4).toFixed(2) };
  }
  return { w: c.cellWidthMm, h: c.cellHeightMm };
}

export interface NoticeLayout {
  landscape: boolean;
  iconMm: number;
  titleMm: number;
  bodyMm: number;
  smallMm: number;
  padMm: number;
}

const maxChars = (lines: string[]) => lines.reduce((m, l) => Math.max(m, l.length), 0);

// คำนวณขนาดไอคอนและตัวอักษร (หน่วย มม. ของความสูงตัวอักษร) ให้ข้อความทุกบรรทัดอยู่ในดวง
// ดวงกว้างกว่าสูงมาก: ไอคอนซ้าย ข้อความขวา / ดวงสูงหรือจัตุรัส: ไอคอนบน ข้อความล่าง
export function noticeLayout(wMm: number, hMm: number, text: NoticeText): NoticeLayout {
  const pad = 1.5;
  const innerW = Math.max(5, wMm - pad * 2);
  const innerH = Math.max(5, hMm - pad * 2);
  const landscape = wMm >= hMm * 1.25;
  const gap = Math.min(innerW, innerH) * 0.06;
  const hasSmall = text.small.length > 0;

  // ขนาดอักษรหลัก t (มม.): หัวข้อ = t, ข้อความรอง = 0.58t, ข้อความเล็ก = 0.5t
  const BODY = 0.58;
  const SMALL = 0.5;
  // ความกว้างต่อตัวอักษรไทย (เท่าของขนาดตัวอักษร) วัดจากฟอนต์ IBM Plex Sans Thai จริง: หนา 0.435-0.46, ปกติ 0.41-0.47 เผื่ออีกเล็กน้อย
  const WTITLE = 0.49;
  const WREG = 0.49;
  const lh = 1.3;

  const textLinesH = (t: number) => text.title.length * t * lh + text.body.length * t * BODY * lh + text.small.length * t * SMALL * lh + gap * (hasSmall ? 2 : 1);

  let iconMm = landscape ? Math.min(innerH * 0.7, innerW * 0.28) : Math.min(innerW * 0.45, innerH * 0.28);
  let textW = landscape ? innerW - iconMm - gap : innerW;
  let textH = landscape ? innerH : innerH - iconMm - gap;

  const fit = (tw: number, th: number) => {
    const byW = Math.min(
      tw / (Math.max(1, maxChars(text.title)) * WTITLE),
      tw / (Math.max(1, maxChars(text.body)) * WREG * BODY),
      hasSmall ? tw / (maxChars(text.small) * WREG * SMALL) : Infinity,
    );
    const lines = textLinesH(1);
    const byH = (th - gap * (hasSmall ? 2 : 1)) / (lines - gap * (hasSmall ? 2 : 1));
    return Math.min(byW, byH);
  };

  let t = fit(textW, textH);
  // ตัวหนังสือเล็กเกินไป (ดวงเล็กมาก) ลดขนาดไอคอนลงเพื่อเอาที่ให้ตัวอักษร
  if (t < 2.2) {
    iconMm = iconMm * 0.7;
    textW = landscape ? innerW - iconMm - gap : innerW;
    textH = landscape ? innerH : innerH - iconMm - gap;
    t = Math.max(t, fit(textW, textH));
  }
  t = Math.min(t, 8);
  const r2 = (n: number) => +n.toFixed(2);
  // ปัดตัวอักษรลงเสมอ กันล้นดวงจากเศษทศนิยม
  const down = (n: number) => Math.floor(n * 100) / 100;
  return { landscape, iconMm: r2(iconMm), titleMm: down(t), bodyMm: down(t * BODY), smallMm: down(t * SMALL), padMm: pad };
}
