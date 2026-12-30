// ข้อความแจ้งเตือน "ต้องตัดเพิ่ม" ส่งเข้า LINE (ใช้ร่วมกับ index.ts มีเทสต์)
export interface CutAlert {
  product_name: string;
  shape: string | null;
  color: string;
  size: string;
  stock: number;
  demand: number | string;
  suggest_cut: number;
  level: "now" | "urgent";
}

export const MAX_TEXT = 4500; // LINE จำกัดข้อความละ 5,000 ตัวอักษร เผื่อไว้

const THAI_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

// วันที่แบบไทย (เวลาไทย) เช่น 30 ธ.ค. 2026
export function thaiDate(d: Date): string {
  const th = new Date(d.getTime() + 7 * 3600000);
  return `${th.getUTCDate()} ${THAI_MONTHS[th.getUTCMonth()]} ${th.getUTCFullYear()}`;
}

function line(r: CutAlert): string {
  const d = Math.round(Number(r.demand));
  return `• ${r.color} ${r.size}: คลัง ${r.stock} · ขาย ${d}/เดือน · ควรตัด ${r.suggest_cut}`;
}

// ไม่มีรายการ = คืน null (ไม่ส่งข้อความ ประหยัดโควตาข้อความของ LINE)
export function buildMessage(rows: CutAlert[], date: Date, appUrl: string): string | null {
  if (rows.length === 0) return null;
  const now = rows.filter((r) => r.level === "now");
  const urgent = rows.filter((r) => r.level === "urgent");
  const head = `✂️ ต้องตัดเพิ่ม · ${thaiDate(date)}\nด่วนทันที ${now.length} รายการ · ด่วน ${urgent.length} รายการ`;
  const foot = `\nดูทั้งหมด: ${appUrl}`;
  const blocks: string[] = [];
  const section = (title: string, list: CutAlert[]) => {
    if (list.length === 0) return;
    blocks.push(`\n${title}`);
    let cur = "";
    for (const r of list) {
      const key = `${r.product_name}${r.shape ? ` ${r.shape}` : ""}`;
      if (key !== cur) {
        blocks.push(`【${key}】`);
        cur = key;
      }
      blocks.push(line(r));
    }
  };
  section("🔴 ด่วนทันที (คลังเหลือไม่เกิน 10)", now);
  section("🟠 ด่วน (คลังเหลือไม่เกิน 20)", urgent);

  let text = head;
  let shown = 0;
  for (const b of blocks) {
    if ((text + "\n" + b + foot).length > MAX_TEXT) break;
    text += "\n" + b;
    if (b.startsWith("• ")) shown += 1;
  }
  if (shown < rows.length) text += `\n…และอีก ${rows.length - shown} รายการ`;
  return text + foot;
}

// ---- Flex Message: การ์ดตารางแยกตามรุ่น (เลื่อนซ้าย-ขวา) ----
const RED = "#B71C1C";
const GREY = "#9E9E9E";
const SIZE_ORDER = ["S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL", "6XL", "7XL", "8XL", "9XL"];

export function compareSizes(a: string, b: string): number {
  const ia = SIZE_ORDER.indexOf(a.toUpperCase());
  const ib = SIZE_ORDER.indexOf(b.toUpperCase());
  const ra = ia === -1 ? SIZE_ORDER.length : ia;
  const rb = ib === -1 ? SIZE_ORDER.length : ib;
  return ra !== rb ? ra - rb : a.localeCompare(b);
}

type FlexNode = Record<string, unknown>;

function cell(text: string, flex: number, opts: { bold?: boolean; color?: string; bg?: string; align?: "start" | "center"; size?: string } = {}): FlexNode {
  const t: FlexNode = { type: "text", text, size: opts.size ?? "xxs", weight: opts.bold ? "bold" : "regular", color: opts.color ?? "#333333", align: opts.align ?? "center", gravity: "center", wrap: false };
  return { type: "box", layout: "vertical", flex, justifyContent: "center", paddingTop: "6px", paddingBottom: "6px", ...(opts.bg ? { backgroundColor: opts.bg } : {}), contents: [t] };
}

export interface ModelMatrix {
  name: string;
  sizes: string[];
  colors: { color: string; cells: Map<string, CutAlert>; total: number }[];
  sizeTotals: Map<string, number>;
  total: number;
  count: number;
}

// จัดรายการเป็นตารางสี × ไซซ์ต่อรุ่น (ช่องที่ไม่เข้าเกณฑ์ว่าง)
export function modelMatrices(rows: CutAlert[]): ModelMatrix[] {
  const order: string[] = [];
  const byModel = new Map<string, CutAlert[]>();
  for (const r of rows) {
    const key = `${r.product_name}${r.shape ? ` ${r.shape}` : ""}`;
    if (!byModel.has(key)) {
      byModel.set(key, []);
      order.push(key);
    }
    byModel.get(key)!.push(r);
  }
  return order.map((name) => {
    const list = byModel.get(name)!;
    const sizes = Array.from(new Set(list.map((r) => r.size))).sort(compareSizes);
    const colors = Array.from(new Set(list.map((r) => r.color))).map((color) => {
      const cells = new Map<string, CutAlert>();
      for (const r of list.filter((x) => x.color === color)) cells.set(r.size, r);
      return { color, cells, total: Array.from(cells.values()).reduce((a, r) => a + r.suggest_cut, 0) };
    });
    const sizeTotals = new Map(sizes.map((sz) => [sz, colors.reduce((a, c) => a + (c.cells.get(sz)?.suggest_cut ?? 0), 0)]));
    return { name, sizes, colors, sizeTotals, total: colors.reduce((a, c) => a + c.total, 0), count: list.length };
  });
}

// การ์ดตารางสี × ไซซ์ต่อรุ่น (เลื่อนซ้าย-ขวา) ช่อง = ควรตัด พื้นแดง = ด่วนทันที พื้นเหลือง = ด่วน
export function buildFlex(rows: CutAlert[], date: Date, appUrl: string): { altText: string; contents: FlexNode } | null {
  if (rows.length === 0) return null;
  const now = rows.filter((r) => r.level === "now").length;
  const urgent = rows.length - now;
  const bubbles = modelMatrices(rows).slice(0, 12).map((m) => {
    const head: FlexNode = {
      type: "box",
      layout: "horizontal",
      contents: [cell("สี", 4, { color: GREY, align: "start" }), ...m.sizes.map((sz) => cell(sz, 2, { color: GREY, bold: true })), cell("รวม", 2, { color: GREY, bold: true })],
    };
    const body = m.colors.map((c): FlexNode => ({
      type: "box",
      layout: "horizontal",
      margin: "xs",
      contents: [
        cell(c.color, 4, { align: "start", size: "xs" }),
        ...m.sizes.map((sz) => {
          const r = c.cells.get(sz);
          if (!r) return cell("–", 2, { color: "#CFCFCF" });
          return cell(String(r.suggest_cut), 2, { bold: r.suggest_cut > 0, color: r.suggest_cut > 0 ? RED : GREY, bg: r.level === "now" ? "#F8D7DA" : "#FFF2CC", size: "xs" });
        }),
        cell(String(c.total), 2, { bold: true, size: "xs" }),
      ],
    }));
    const total: FlexNode = {
      type: "box",
      layout: "horizontal",
      margin: "sm",
      backgroundColor: "#F1F3F4",
      contents: [cell("รวม", 4, { align: "start", bold: true, size: "xs" }), ...m.sizes.map((sz) => cell(String(m.sizeTotals.get(sz) ?? 0), 2, { bold: true, size: "xs" })), cell(String(m.total), 2, { bold: true, size: "xs" })],
    };
    return {
      type: "bubble",
      size: m.sizes.length > 8 ? "giga" : m.sizes.length > 5 ? "kilo" : "micro",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#00695C",
        paddingAll: "12px",
        contents: [
          { type: "text", text: m.name, color: "#FFFFFF", weight: "bold", size: "md", wrap: true },
          { type: "text", text: `ต้องตัดเพิ่ม · ${thaiDate(date)} · ควรตัดรวม ${m.total} ตัว`, color: "#B2DFDB", size: "xs", wrap: true },
        ],
      },
      body: { type: "box", layout: "vertical", paddingAll: "8px", contents: [head, { type: "separator", margin: "xs" }, ...body, total] },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "8px",
        contents: [
          { type: "text", text: "ตัวเลข = ควรตัด · พื้นแดง = ด่วนทันที (คลัง≤10) · พื้นเหลือง = ด่วน (≤20)", size: "xxs", color: GREY, wrap: true },
          { type: "text", text: "ดูคลังและรายละเอียดในแอป", size: "xs", color: "#00695C", action: { type: "uri", label: "ดูทั้งหมด", uri: appUrl }, margin: "sm" },
        ],
      },
    };
  });
  return {
    altText: `ต้องตัดเพิ่ม ${thaiDate(date)}: ด่วนทันที ${now} · ด่วน ${urgent} รายการ`,
    contents: { type: "carousel", contents: bubbles },
  };
}
