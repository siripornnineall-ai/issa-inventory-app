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
const RED = "#C62828";
const ORANGE = "#EF6C00";
const GREY = "#9E9E9E";

type FlexNode = Record<string, unknown>;

function cell(text: string, flex: number, opts: { bold?: boolean; color?: string; align?: "start" | "end" | "center"; size?: string } = {}): FlexNode {
  return { type: "text", text, flex, size: opts.size ?? "sm", weight: opts.bold ? "bold" : "regular", color: opts.color ?? "#333333", align: opts.align ?? "end", gravity: "center" };
}

function row(r: CutAlert): FlexNode {
  const cut = r.suggest_cut > 0;
  return {
    type: "box",
    layout: "horizontal",
    paddingTop: "6px",
    paddingBottom: "6px",
    contents: [
      cell("●", 1, { color: r.level === "now" ? RED : ORANGE, align: "start" }),
      cell(`${r.color} ${r.size}`, 7, { align: "start" }),
      cell(String(r.stock), 2),
      cell(String(Math.round(Number(r.demand))), 2),
      cell(String(r.suggest_cut), 2, { bold: cut, color: cut ? RED : GREY }),
    ],
  };
}

function headRow(): FlexNode {
  const h = (t: string, f: number, a: "start" | "end" = "end") => cell(t, f, { color: GREY, size: "xs", align: a });
  return { type: "box", layout: "horizontal", contents: [h("", 1, "start"), h("สี / ไซซ์", 7, "start"), h("คลัง", 2), h("ขาย/ด.", 2), h("ควรตัด", 2)] };
}

// การ์ดต่อรุ่น: รุ่นที่มีด่วนทันทีขึ้นก่อน (ลำดับตามที่ cut_alerts() เรียงมา)
export function buildFlex(rows: CutAlert[], date: Date, appUrl: string): { altText: string; contents: FlexNode } | null {
  if (rows.length === 0) return null;
  const models: string[] = [];
  const byModel = new Map<string, CutAlert[]>();
  for (const r of rows) {
    const key = `${r.product_name}${r.shape ? ` ${r.shape}` : ""}`;
    if (!byModel.has(key)) {
      byModel.set(key, []);
      models.push(key);
    }
    byModel.get(key)!.push(r);
  }
  const now = rows.filter((r) => r.level === "now").length;
  const urgent = rows.length - now;
  const bubbles = models.slice(0, 12).map((m) => {
    const list = byModel.get(m)!;
    return {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#00695C",
        paddingAll: "12px",
        contents: [
          { type: "text", text: m, color: "#FFFFFF", weight: "bold", size: "md", wrap: true },
          { type: "text", text: `ต้องตัดเพิ่ม · ${thaiDate(date)}`, color: "#B2DFDB", size: "xs" },
        ],
      },
      body: { type: "box", layout: "vertical", spacing: "none", paddingAll: "12px", contents: [headRow(), { type: "separator", margin: "sm" }, ...list.slice(0, 40).map(row)] },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "8px",
        contents: [{ type: "text", text: `${list.length} รายการ · ● ด่วนทันที(≤10) ● ด่วน(≤20)`, size: "xxs", color: GREY, wrap: true }, { type: "text", text: "ดูทั้งหมดในแอป", size: "xs", color: "#00695C", action: { type: "uri", label: "ดูทั้งหมด", uri: appUrl }, margin: "sm" }],
      },
    };
  });
  return {
    altText: `ต้องตัดเพิ่ม ${thaiDate(date)}: ด่วนทันที ${now} · ด่วน ${urgent} รายการ`,
    contents: { type: "carousel", contents: bubbles },
  };
}
