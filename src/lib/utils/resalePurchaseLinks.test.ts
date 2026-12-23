import { describe, it, expect } from "vitest";
import { cleanLinkUrl, cleanPurchaseLinks } from "./resaleProducts";

describe("ลิงก์ที่สั่งซื้อ", () => {
  it("รับเฉพาะ https", () => {
    expect(cleanLinkUrl("javascript:alert(1)")).toBeNull();
    expect(cleanLinkUrl("http://x.com")).toBeNull();
    expect(cleanLinkUrl(" https://shopee.co.th/user/purchase/order/1 ")).toBe("https://shopee.co.th/user/purchase/order/1");
  });
  it("ทิ้งลิงก์ไม่ถูกต้องและลิงก์ซ้ำ เก็บชื่อไว้", () => {
    expect(
      cleanPurchaseLinks([
        { title: " A ", url: "https://a.com/1" },
        { title: "ซ้ำ", url: "https://a.com/1" },
        { title: "ผิด", url: "ftp://x" },
        { url: "https://b.com" },
        null,
      ]),
    ).toEqual([
      { title: "A", url: "https://a.com/1" },
      { title: "", url: "https://b.com" },
    ]);
  });
  it("ไม่ใช่อาร์เรย์ = ว่าง", () => {
    expect(cleanPurchaseLinks({})).toEqual([]);
  });
});

import { shopeeSearchUrl } from "./resaleProducts";
describe("ลิงก์ค้นหา Shopee", () => {
  it("เข้ารหัสชื่อและตัดช่องว่างซ้ำ", () => {
    expect(shopeeSearchUrl("  เสื้อ  A&B ")).toBe("https://shopee.co.th/search?keyword=" + encodeURIComponent("เสื้อ A&B"));
  });
});
