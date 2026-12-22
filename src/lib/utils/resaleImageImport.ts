import { unzipSync, strFromU8 } from "fflate";
import * as XLSX from "xlsx";
import type { PurchaseLink } from "./resaleProducts";

// อ่านรูปที่ฝังในไฟล์ Excel สรุปสินค้ารับมาขาย (ชีต "สรุปสินค้า": คอลัมน์ "รูปบริษัท" และ "รูปที่ซื้อจาก Shopee")
// รูปใน .xlsx ไม่ได้อยู่ในช่อง แต่ลอยอยู่ใน drawing ผูกด้วยตำแหน่ง (แถว/คอลัมน์ที่มุมซ้ายบน) จึงต้องอ่านเองจากไฟล์ zip

export interface DrawingImage {
  row: number; // 0-based
  col: number; // 0-based
  media: string; // ชื่อไฟล์ใน xl/media
}

const attr = (tag: string, name: string) => new RegExp(`${name}="([^"]*)"`).exec(tag)?.[1];

// แปลง xml ของ drawing + ไฟล์ rels เป็นรายการรูปพร้อมตำแหน่ง
export function parseDrawing(drawingXml: string, relsXml: string): DrawingImage[] {
  const rels = new Map<string, string>();
  for (const m of relsXml.matchAll(/<Relationship\s[^>]*>/g)) {
    const id = attr(m[0], "Id");
    const target = attr(m[0], "Target");
    if (id && target) rels.set(id, target.split("/").pop() ?? target);
  }
  const out: DrawingImage[] = [];
  for (const m of drawingXml.matchAll(/<xdr:(twoCellAnchor|oneCellAnchor)[\s\S]*?<\/xdr:\1>/g)) {
    const a = m[0];
    const from = /<xdr:from>\s*<xdr:col>(\d+)<\/xdr:col>[\s\S]*?<xdr:row>(\d+)<\/xdr:row>/.exec(a);
    const embed = /r:embed="([^"]+)"/.exec(a)?.[1];
    const media = embed ? rels.get(embed) : undefined;
    if (from && media) out.push({ col: Number(from[1]), row: Number(from[2]), media });
  }
  return out;
}

export interface ResaleImageFile {
  bytes: Uint8Array;
  ext: string;
  contentType: string;
}
export interface ResaleImageRow {
  name: string;
  company?: ResaleImageFile;
  shopee?: ResaleImageFile;
}

const CONTENT_TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp" };

function toFile(files: Record<string, Uint8Array>, media: string): ResaleImageFile | undefined {
  const bytes = files[`xl/media/${media}`];
  if (!bytes) return undefined;
  const ext = (media.split(".").pop() ?? "jpg").toLowerCase();
  const contentType = CONTENT_TYPES[ext];
  if (!contentType) return undefined;
  return { bytes, ext: ext === "jpeg" ? "jpg" : ext, contentType };
}

// หาชื่อไฟล์ชีตของชีตที่ชื่อ sheetName ผ่าน workbook.xml + rels
function sheetPath(files: Record<string, Uint8Array>, sheetName: string): string | null {
  const wb = files["xl/workbook.xml"];
  const wbRels = files["xl/_rels/workbook.xml.rels"];
  if (!wb || !wbRels) return null;
  let rid: string | undefined;
  for (const m of strFromU8(wb).matchAll(/<sheet\s[^>]*>/g)) {
    if (attr(m[0], "name") === sheetName) rid = /r:id="([^"]+)"/.exec(m[0])?.[1];
  }
  if (!rid) return null;
  for (const m of strFromU8(wbRels).matchAll(/<Relationship\s[^>]*>/g)) {
    if (attr(m[0], "Id") === rid) return `xl/${(attr(m[0], "Target") ?? "").replace(/^\/?(xl\/)?/, "")}`;
  }
  return null;
}

export const RESALE_IMAGE_SHEET = "สรุปสินค้า";

export function extractResaleImages(buffer: ArrayBuffer): ResaleImageRow[] {
  const files = unzipSync(new Uint8Array(buffer));
  const path = sheetPath(files, RESALE_IMAGE_SHEET);
  if (!path) throw new Error(`ไม่พบชีต "${RESALE_IMAGE_SHEET}" ในไฟล์`);

  // หัวตารางและชื่อสินค้าต่อแถว
  const wb = XLSX.read(new Uint8Array(buffer), { type: "array" });
  const ws = wb.Sheets[RESALE_IMAGE_SHEET];
  if (!ws) throw new Error(`ไม่พบชีต "${RESALE_IMAGE_SHEET}" ในไฟล์`);
  // sheet_to_json เริ่มนับจากมุมซ้ายบนของช่วงที่มีข้อมูล (ไม่ใช่ A1) ต้องบวกชดเชยให้ตรงกับตำแหน่งรูป
  const start = XLSX.utils.decode_range(ws["!ref"] ?? "A1");
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, blankrows: true, defval: null });
  let headerRow = -1;
  for (let r = 0; r < Math.min(grid.length, 40); r++) {
    if ((grid[r] ?? []).some((v) => typeof v === "string" && v.includes("ชื่อรุ่นบริษัท"))) {
      headerRow = r;
      break;
    }
  }
  if (headerRow < 0) throw new Error('ไม่พบหัวคอลัมน์ "ชื่อรุ่นบริษัท"');
  const header = (grid[headerRow] ?? []).map((v) => String(v ?? ""));
  const colOf = (key: string) => {
    const i = header.findIndex((h) => h.includes(key));
    return i < 0 ? -1 : i + start.s.c;
  };
  const nameCol = colOf("ชื่อรุ่นบริษัท") - start.s.c;
  const companyCol = colOf("รูปบริษัท");
  const shopeeCol = colOf("รูปที่ซื้อ");
  if (companyCol < 0 && shopeeCol < 0) throw new Error('ไม่พบคอลัมน์รูป ("รูปบริษัท" / "รูปที่ซื้อจาก Shopee")');

  // ไฟล์ drawing ของชีตนี้
  const relsFile = files[path.replace("worksheets/", "worksheets/_rels/") + ".rels"];
  const drawingTarget = relsFile ? [...strFromU8(relsFile).matchAll(/<Relationship\s[^>]*>/g)].map((m) => m[0]).find((t) => (attr(t, "Type") ?? "").endsWith("/drawing")) : undefined;
  const drawingName = drawingTarget ? (attr(drawingTarget, "Target") ?? "").split("/").pop() : undefined;
  if (!drawingName) throw new Error("ชีตนี้ไม่มีรูปฝังอยู่");
  const drawingXml = files[`xl/drawings/${drawingName}`];
  const drawingRels = files[`xl/drawings/_rels/${drawingName}.rels`];
  if (!drawingXml || !drawingRels) throw new Error("อ่านรูปในไฟล์ไม่ได้");
  const images = parseDrawing(strFromU8(drawingXml), strFromU8(drawingRels));

  const byCell = new Map<string, string>();
  for (const im of images) byCell.set(`${im.row},${im.col}`, im.media);

  const out: ResaleImageRow[] = [];
  for (let r = headerRow + 1; r < grid.length; r++) {
    const name = String((grid[r] ?? [])[nameCol] ?? "").trim();
    if (!name) continue;
    const c = companyCol >= 0 ? byCell.get(`${r + start.s.r},${companyCol}`) : undefined;
    const s = shopeeCol >= 0 ? byCell.get(`${r + start.s.r},${shopeeCol}`) : undefined;
    const row: ResaleImageRow = { name };
    if (c) row.company = toFile(files, c);
    if (s) row.shopee = toFile(files, s);
    if (row.company || row.shopee) out.push(row);
  }
  return out;
}

// ---- ลิงก์ที่สั่งซื้อมา ----
// ชีต "สรุปสินค้า" คอลัมน์ "ชื่อสินค้าที่ซื้อจริงจาก Shopee" (หนึ่งรุ่นมีได้หลายชื่อ แยกบรรทัด) จับคู่กับชีต "รายการซื้อ Shopee"
// ที่ชื่อสินค้าตรงกัน ลิงก์อยู่ในเซลล์ "ออเดอร์ตัวอย่าง" (hyperlink ลิงก์ออเดอร์ที่ซื้อ) ใช้เฉพาะแถวสรุปรายการไม่ซ้ำ (แถวแรกของแต่ละชื่อ)
export const PURCHASE_SHEET = "รายการซื้อ Shopee";

export interface PurchaseLinkRow {
  name: string;
  links: PurchaseLink[];
}

const normTitle = (t: unknown) => String(t ?? "").replace(/\s+/g, " ").trim().toLowerCase();

export function extractPurchaseLinks(buffer: ArrayBuffer): PurchaseLinkRow[] {
  const wb = XLSX.read(new Uint8Array(buffer), { type: "array" });
  const sum = wb.Sheets[RESALE_IMAGE_SHEET];
  const buy = wb.Sheets[PURCHASE_SHEET];
  if (!sum) throw new Error(`ไม่พบชีต "${RESALE_IMAGE_SHEET}" ในไฟล์`);
  if (!buy) throw new Error(`ไม่พบชีต "${PURCHASE_SHEET}" ในไฟล์`);

  const findHeader = (ws: XLSX.WorkSheet, key: string) => {
    const range = XLSX.utils.decode_range(ws["!ref"] ?? "A1");
    for (let r = range.s.r; r <= Math.min(range.e.r, range.s.r + 40); r++) {
      for (let c = range.s.c; c <= range.e.c; c++) {
        if (String(ws[XLSX.utils.encode_cell({ r, c })]?.v ?? "").includes(key)) return { r, c, range };
      }
    }
    return null;
  };
  const colIn = (ws: XLSX.WorkSheet, h: { r: number; range: XLSX.Range }, key: string) => {
    for (let c = h.range.s.c; c <= h.range.e.c; c++) if (String(ws[XLSX.utils.encode_cell({ r: h.r, c })]?.v ?? "").includes(key)) return c;
    return -1;
  };

  // ชื่อสินค้าที่ซื้อ -> ลิงก์ออเดอร์ (ชื่อซ้ำใช้แถวแรกที่มีลิงก์)
  const bh = findHeader(buy, "ชื่อสินค้าใน Shopee");
  if (!bh) throw new Error('ไม่พบหัวคอลัมน์ "ชื่อสินค้าใน Shopee"');
  const linkCol = colIn(buy, bh, "ออเดอร์ตัวอย่าง");
  if (linkCol < 0) throw new Error('ไม่พบคอลัมน์ลิงก์ออเดอร์ ("ออเดอร์ตัวอย่าง")');
  const urlByTitle = new Map<string, string>();
  for (let r = bh.r + 1; r <= bh.range.e.r; r++) {
    const title = normTitle(buy[XLSX.utils.encode_cell({ r, c: bh.c })]?.v);
    const url = buy[XLSX.utils.encode_cell({ r, c: linkCol })]?.l?.Target?.trim();
    if (title && url && !urlByTitle.has(title)) urlByTitle.set(title, url);
  }

  // รุ่นของบริษัท -> ชื่อสินค้าที่ซื้อจริง (หลายบรรทัด)
  const sh = findHeader(sum, "ชื่อรุ่นบริษัท");
  if (!sh) throw new Error('ไม่พบหัวคอลัมน์ "ชื่อรุ่นบริษัท"');
  const titleCol = colIn(sum, sh, "ชื่อสินค้าที่ซื้อจริง");
  if (titleCol < 0) throw new Error('ไม่พบคอลัมน์ "ชื่อสินค้าที่ซื้อจริงจาก Shopee"');
  const out: PurchaseLinkRow[] = [];
  for (let r = sh.r + 1; r <= sh.range.e.r; r++) {
    const name = String(sum[XLSX.utils.encode_cell({ r, c: sh.c })]?.v ?? "").trim();
    if (!name) continue;
    const links: PurchaseLink[] = [];
    for (const raw of String(sum[XLSX.utils.encode_cell({ r, c: titleCol })]?.v ?? "").split(/\r?\n/)) {
      const url = urlByTitle.get(normTitle(raw));
      if (url && !links.some((l) => l.url === url)) links.push({ title: raw.trim(), url });
    }
    if (links.length) out.push({ name, links });
  }
  return out;
}
