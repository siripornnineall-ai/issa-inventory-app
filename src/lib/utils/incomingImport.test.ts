import { describe, it, expect } from "vitest";
import { produce } from "immer";
import { emptyState } from "@/lib/store/state";
import * as engine from "@/lib/store/engine";
import { matchIncoming, parseIncomingFlat, parseIncomingSheets } from "./incomingImport";

function seed() {
  const ids = { wendyBlkM: "", wendyBlkS: "", wendyWhtM: "" };
  const state = produce(emptyState(), (d) => {
    const brand = engine.upsertBrand(d, { name: "ISSA Apparel", code: "IS" });
    const wendy = engine.createProduct(d, { sellingName: "Wendy Mid", sellingPrice: 1000, category: "กางเกง", status: "active", images: [], brandId: brand });
    const v = (color: string, size: string) => engine.addVariant(d, wendy, { color, size, purchasePrice: 400, sellingPrice: 1000 });
    ids.wendyBlkS = v("ดำ", "S");
    ids.wendyBlkM = v("ดำ", "M");
    ids.wendyWhtM = v("ขาว", "M");
  });
  return { state, ...ids };
}

const BLOCK = ["Wendy Mid,S,M,รวมจำนวนต่อสี", "ดำ,10,20,30", "ขาว,,5,5", "ยอดไม่มี,3,,3", "รวมจำนวนต่อไซส์,13,25,38"].join("\n");
const FLAT = ["รุ่น,สี,ไซซ์,จำนวน", "Wendy Mid,ดำ,S,10", "Wendy Mid,ดำ,S,5", "Wendy Mid,ขาว,M,\"1,200\"", "Wendy Mid,ดำ,M,0", "Nope,ดำ,S,4"].join("\n");

describe("นำเข้าสั่งผลิตแล้ว ยังไม่เข้า", () => {
  it("แบบบล็อกต่อรุ่น: จับคู่ตัวเลือก ตัวเลขเป็นชิ้นตรง ๆ ไม่หารเดือน", () => {
    const { state, wendyBlkS, wendyBlkM, wendyWhtM } = seed();
    const blocks = parseIncomingSheets(["ยอดขาย7 เดือน,,,\n" + BLOCK]);
    expect(blocks[0].months).toBe(1);
    const m = matchIncoming(state, blocks);
    expect(Object.fromEntries(m.cells.map((c) => [c.variantId, c.qty]))).toEqual({ [wendyBlkS]: 10, [wendyBlkM]: 20, [wendyWhtM]: 5 });
    expect(m.unmatchedCells.map((c) => c.color)).toContain("ยอดไม่มี");
  });

  it("แบบรายการ: รวมช่องซ้ำ ข้าม 0 และรุ่นที่ไม่พบ", () => {
    const { state, wendyBlkS, wendyWhtM } = seed();
    expect(parseIncomingFlat(FLAT).map((b) => b.label)).toEqual(["Wendy Mid", "Nope"]);
    const m = matchIncoming(state, parseIncomingSheets([FLAT]));
    expect(Object.fromEntries(m.cells.map((c) => [c.variantId, c.qty]))).toEqual({ [wendyBlkS]: 15, [wendyWhtM]: 1200 });
    expect(m.unmatchedModels).toEqual(["Nope"]);
  });

  it("ไฟล์ที่ไม่ใช่ทั้งสองแบบได้ 0 บล็อก", () => {
    expect(parseIncomingSheets(["a,b\n1,2"])).toEqual([]);
  });
});

describe("หัวบล็อกมีทรงในวงเล็บ", () => {
  it("Wendy Mid (กระบอกกลาง) จับคู่กับ Wendy Mid ได้", () => {
    const { state, wendyBlkM } = seed();
    const blocks = parseIncomingSheets(["Wendy Mid (กระบอกกลาง),S,M,รวมจำนวนต่อสี\nดำ,1,9,10\nรวมจำนวนต่อไซส์,1,9,10"]);
    const m = matchIncoming(state, blocks);
    expect(m.unmatchedModels).toEqual([]);
    expect(m.cells.find((c) => c.variantId === wendyBlkM)?.qty).toBe(9);
  });
});
