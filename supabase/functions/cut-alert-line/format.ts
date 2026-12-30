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
  let lines = 0;
  for (const b of blocks) {
    if ((text + "\n" + b + foot).length > MAX_TEXT) break;
    text += "\n" + b;
    lines += 1;
    if (b.startsWith("• ")) shown += 1;
  }
  void lines;
  if (shown < rows.length) text += `\n…และอีก ${rows.length - shown} รายการ`;
  return text + foot;
}
