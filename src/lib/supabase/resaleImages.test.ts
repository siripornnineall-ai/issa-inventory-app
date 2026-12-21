import { describe, it, expect, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { importResaleImages } from "./resaleImages";
import type { ResaleProduct } from "@/lib/utils/resaleProducts";

const base = { buyMin: null, buyMax: null, buyUnit: null, sellActivewearMin: null, sellActivewearMax: null, sellApparelMin: null, sellApparelMax: null, sellFasonafMin: null, sellFasonafMax: null, note: null };
const products: ResaleProduct[] = [
  { ...base, id: "1", name: "Flow Wide" },
  { ...base, id: "2", name: "Hayden Hoodie", imageUrl: "https://x/old.jpg" },
];
const file = { bytes: new Uint8Array([1]), ext: "jpg", contentType: "image/jpeg" };

function fakeClient() {
  const updates: unknown[] = [];
  const upload = vi.fn().mockResolvedValue({ error: null });
  const client = {
    storage: { from: () => ({ upload, getPublicUrl: (p: string) => ({ data: { publicUrl: `https://cdn/${p}` } }) }) },
    from: () => ({ update: (v: unknown) => ({ eq: () => (updates.push(v), Promise.resolve({ error: null })) }) }),
  } as unknown as SupabaseClient;
  return { client, updates, upload };
}

describe("importResaleImages", () => {
  it("อัปโหลดและผูกรูปตามชื่อ ข้ามช่องที่มีรูปแล้ว และรายงานชื่อที่ไม่พบ", async () => {
    const { client, updates, upload } = fakeClient();
    const r = await importResaleImages(
      client,
      products,
      [
        { name: "flow wide", company: file, shopee: file },
        { name: "Hayden Hoodie", company: file, shopee: file },
        { name: "ไม่มีในระบบ", company: file },
      ],
      { overwrite: false },
    );
    expect(r.uploaded).toBe(3); // Flow Wide 2 รูป + Hayden Shopee 1 รูป
    expect(r.skippedHasImage).toBe(1);
    expect(r.notFound).toEqual(["ไม่มีในระบบ"]);
    expect(upload).toHaveBeenCalledTimes(3);
    expect(updates).toHaveLength(3);
  });
  it("สั่งทับแล้วอัปโหลดรูปที่มีอยู่ใหม่", async () => {
    const { client } = fakeClient();
    const r = await importResaleImages(client, products, [{ name: "Hayden Hoodie", company: file }], { overwrite: true });
    expect(r.uploaded).toBe(1);
    expect(r.skippedHasImage).toBe(0);
  });
});
