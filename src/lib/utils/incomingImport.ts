import type { AppState } from "@/lib/store/state";
import { matchBaseline, parseBaselineCsv, parseCsv, type BaselineBlock, type BaselineMatch } from "./salesBaselineImport";

// อ่านไฟล์ Excel/CSV ของ "สั่งผลิตแล้ว ยังไม่เข้า" ใช้กับตารางในหน้าวางแผนผลิต รองรับ 2 แบบ
// 1) บล็อกต่อรุ่น (หัวบล็อกชื่อรุ่น + ไซซ์ แถวถัดไปสี + จำนวน จบที่ "รวมจำนวนต่อไซส์") แบบเดียวกับชีตยอดขายของเจ้าของงาน
// 2) รายการแถวละหนึ่งช่อง: คอลัมน์ รุ่น / สี / ไซซ์ / จำนวน (หัวคอลัมน์ภาษาไทยหรืออังกฤษก็ได้)
// ตัวเลขในไฟล์เป็นจำนวนชิ้นตรง ๆ ไม่หารเดือน

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");

function flatColumns(header: string[]): { model: number; color: number; size: number; qty: number } | null {
  const find = (keys: string[]) => header.findIndex((c) => keys.some((k) => norm(c).includes(k)));
  const model = find(["รุ่น", "model"]);
  const color = find(["สี", "color", "colour"]);
  const size = find(["ไซซ์", "ไซส์", "size"]);
  const qty = find(["จำนวน", "qty", "quantity"]);
  if ([model, color, size, qty].some((i) => i < 0) || new Set([model, color, size, qty]).size < 4) return null;
  return { model, color, size, qty };
}

export function parseIncomingFlat(text: string): BaselineBlock[] {
  const rows = parseCsv(text.replace(/^﻿/, ""));
  const byModel = new Map<string, BaselineBlock>();
  let cols: ReturnType<typeof flatColumns> = null;
  for (const r of rows) {
    if (!cols) {
      cols = flatColumns(r);
      continue;
    }
    const model = (r[cols.model] ?? "").trim();
    const color = (r[cols.color] ?? "").trim();
    const size = (r[cols.size] ?? "").trim();
    const qty = Number((r[cols.qty] ?? "").replace(/[,\s]/g, ""));
    if (!model || !color || !size || !Number.isFinite(qty) || qty <= 0) continue;
    const b = byModel.get(model) ?? { label: model, months: 1, rows: [] };
    b.rows.push({ color, size, qty });
    byModel.set(model, b);
  }
  return [...byModel.values()];
}

// รวมชีตทั้งหมดของไฟล์ (หรือ CSV เดียว) เป็นบล็อก ลองแบบรายการก่อน ไม่เจอค่อยลองแบบบล็อกต่อรุ่น
export function parseIncomingSheets(csvs: string[]): BaselineBlock[] {
  const out: BaselineBlock[] = [];
  for (const csv of csvs) {
    const flat = parseIncomingFlat(csv);
    const blocks = flat.length > 0 ? flat : parseBaselineCsv(csv).map((b) => ({ ...b, months: 1 }));
    out.push(...blocks);
  }
  return out;
}

export interface IncomingImportMatch extends BaselineMatch {
  cells: { variantId: string; productId: string; productName: string; color: string; size: string; qty: number }[];
}

// จับคู่กับสินค้าในระบบ (ชื่อรุ่น/สีที่เขียนต่างใช้ตารางชื่อเรียกเดียวกับนำเข้ายอดขาย) ช่องซ้ำในไฟล์รวมยอดเป็นช่องเดียว
export function matchIncoming(state: AppState, blocks: BaselineBlock[]): IncomingImportMatch {
  const m = matchBaseline(state, blocks);
  const sum = new Map<string, IncomingImportMatch["cells"][number]>();
  for (const r of m.rows) {
    if (!r.variantId) continue;
    const q = Math.round(r.qty);
    if (q <= 0) continue;
    const cur = sum.get(r.variantId);
    if (cur) cur.qty += q;
    else sum.set(r.variantId, { variantId: r.variantId, productId: r.productId, productName: r.productName, color: r.color, size: r.size, qty: q });
  }
  return { ...m, cells: [...sum.values()] };
}
