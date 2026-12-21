import { describe, it, expect } from "vitest";
import { conservativeProfit, filterResale, formatRange, hasSellPrice, sellRange, type ResaleProduct } from "./resaleProducts";

const base: ResaleProduct = { id: "1", name: "Flow Wide", buyMin: 200, buyMax: 299, buyUnit: null, sellActivewearMin: 1036, sellActivewearMax: 1036, sellApparelMin: 840, sellApparelMax: 1190, sellFasonafMin: null, sellFasonafMax: null, note: null };

describe("สินค้ารับมาขาย", () => {
  it("แสดงช่วงราคา", () => {
    expect(formatRange(200, 299)).toBe("200 – 299");
    expect(formatRange(169, 169)).toBe("169");
    expect(formatRange(1190, null)).toBe("1,190");
    expect(formatRange(null, null)).toBe("-");
  });
  it("กำไรประมาณ = ราคาขายต่ำสุดของทุกแบรนด์ − ราคาซื้อสูงสุด", () => {
    expect(conservativeProfit(base)).toBe(840 - 299);
  });
  it("ไม่มีราคาขายหรือราคาซื้อ = ไม่คิดกำไร", () => {
    expect(conservativeProfit({ ...base, sellActivewearMin: null, sellActivewearMax: null, sellApparelMin: null, sellApparelMax: null })).toBeNull();
    expect(conservativeProfit({ ...base, buyMin: null, buyMax: null })).toBeNull();
    expect(hasSellPrice({ ...base, sellActivewearMin: null, sellActivewearMax: null, sellApparelMin: null, sellApparelMax: null })).toBe(false);
  });
  it("ขายต่ำกว่าซื้อ กำไรติดลบ", () => {
    expect(conservativeProfit({ ...base, buyMin: 500, buyMax: 900 })).toBe(840 - 900);
  });
  it("กรองตามชื่อและแบรนด์ที่ขาย", () => {
    const b = { ...base, id: "2", name: "Hayden Hoodie", sellActivewearMin: null, sellActivewearMax: null, sellApparelMin: null, sellApparelMax: null, sellFasonafMin: 990, sellFasonafMax: 990 };
    expect(filterResale([base, b], { search: "hayden" }).map((p) => p.id)).toEqual(["2"]);
    expect(filterResale([base, b], { brand: "fasonaf" }).map((p) => p.id)).toEqual(["2"]);
    expect(filterResale([base, b], { brand: "apparel" }).map((p) => p.id)).toEqual(["1"]);
    expect(sellRange(base, "apparel")).toEqual([840, 1190]);
  });
});
