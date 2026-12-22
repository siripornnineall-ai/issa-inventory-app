import { describe, it, expect } from "vitest";
import { isShopeeProductUrl } from "./resaleImageImport";
import { brandKeyFromShop, cleanLinks, cleanLinkUrl } from "./resaleProducts";

describe("ลิงก์สินค้ารับมาขาย", () => {
  it("รับเฉพาะลิงก์สินค้า Shopee ไม่เอาลิงก์หน้าร้านหรือไฟล์หลักฐาน", () => {
    expect(isShopeeProductUrl("https://shopee.co.th/product/272255747/51264528980")).toBe(true);
    expect(isShopeeProductUrl("https://shopee.co.th/issa.activewear")).toBe(false);
    expect(isShopeeProductUrl("https://chatgpt.com/library?file_id=x")).toBe(false);
  });
  it("จับชื่อร้านเป็นแบรนด์", () => {
    expect(brandKeyFromShop("ISSA Activewear")).toBe("activewear");
    expect(brandKeyFromShop("ISSA Apparel")).toBe("apparel");
    expect(brandKeyFromShop("Fasonaf Apparel")).toBe("fasonaf");
    expect(brandKeyFromShop("ร้านอื่น")).toBeNull();
  });
  it("cleanLinks ทิ้งลิงก์ที่ไม่ใช่ https และคีย์ที่ไม่รู้จัก", () => {
    expect(cleanLinkUrl("javascript:alert(1)")).toBeNull();
    expect(cleanLinks({ apparel: " https://shopee.co.th/product/1/2 ", fasonaf: "http://x", other: "https://y" })).toEqual({ apparel: "https://shopee.co.th/product/1/2" });
  });
});
