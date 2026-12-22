import { unzipSync, strFromU8 } from "fflate";
import * as XLSX from "xlsx";
import { brandKeyFromShop, type ProductLinks } from "./resaleProducts";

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

// ---- ลิงก์สินค้า (ชีต "ราคาหน้าร้าน": หนึ่งแถวต่อรุ่น × ร้าน, ลิงก์อยู่ในเซลล์ "ลิงก์หลักฐาน") ----
export const RESALE_LINK_SHEET = "ราคาหน้าร้าน";

export interface ResaleLinkRow {
  name: string;
  links: ProductLinks;
}

// ลิงก์สินค้าจริงมีรูปแบบ https://shopee.co.th/product/<ร้าน>/<สินค้า> (ลิงก์หน้าร้าน/ไฟล์หลักฐานอื่นไม่ใช่ลิงก์สินค้า ไม่เอา)
export function isShopeeProductUrl(u: string): boolean {
  return /^https:\/\/shopee\.co\.th\/product\/\d+\/\d+/i.test(u.trim());
}

export function extractResaleLinks(buffer: ArrayBuffer): ResaleLinkRow[] {
  const wb = XLSX.read(new Uint8Array(buffer), { type: "array" });
  const ws = wb.Sheets[RESALE_LINK_SHEET];
  if (!ws) throw new Error(`ไม่พบชีต "${RESALE_LINK_SHEET}" ในไฟล์`);
  const range = XLSX.utils.decode_range(ws["!ref"] ?? "A1");
  const text = (r: number, c: number) => String(ws[XLSX.utils.encode_cell({ r, c })]?.v ?? "").trim();
  let headerRow = -1;
  for (let r = range.s.r; r <= Math.min(range.e.r, range.s.r + 40); r++) {
    for (let c = range.s.c; c <= range.e.c; c++) {
      if (text(r, c).includes("ชื่อรุ่นบริษัท")) headerRow = r;
    }
    if (headerRow >= 0) break;
  }
  if (headerRow < 0) throw new Error('ไม่พบหัวคอลัมน์ "ชื่อรุ่นบริษัท"');
  const col = (key: string) => {
    for (let c = range.s.c; c <= range.e.c; c++) if (text(headerRow, c).includes(key)) return c;
    return -1;
  };
  const nameCol = col("ชื่อรุ่นบริษัท");
  const shopCol = col("ร้าน Shopee");
  if (shopCol < 0) throw new Error('ไม่พบคอลัมน์ "ร้าน Shopee"');
  const byName = new Map<string, ResaleLinkRow>();
  for (let r = headerRow + 1; r <= range.e.r; r++) {
    const name = text(r, nameCol);
    const brand = brandKeyFromShop(text(r, shopCol));
    if (!name || !brand) continue;
    // ลิงก์อยู่ในเซลล์ที่มีข้อความ "เปิดสินค้า"/"ดูหลักฐาน" (hyperlink) ไล่ทุกคอลัมน์ในแถวนั้น
    let url: string | null = null;
    for (let c = range.s.c; c <= range.e.c && !url; c++) {
      const target = ws[XLSX.utils.encode_cell({ r, c })]?.l?.Target;
      if (target && isShopeeProductUrl(target)) url = target.trim();
    }
    if (!url) continue;
    const row = byName.get(name) ?? { name, links: {} };
    row.links[brand] = url;
    byName.set(name, row);
  }
  return [...byName.values()];
}
