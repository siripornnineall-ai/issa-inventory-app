import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadIncoming, saveIncoming } from "./productionIncoming";

describe("productionIncoming", () => {
  it("loadIncoming ดึงทีละหน้า 1,000 แถวจนหมด และข้ามแถวที่ไม่มีรหัสหรือจำนวนไม่ใช่บวก", async () => {
    const pages = [
      Array.from({ length: 1000 }, (_, i) => ({ variant_id: `a${i}`, qty: 5 })),
      [{ variant_id: "b1", qty: 7 }, { variant_id: "b2", qty: 0 }, { qty: 3 }],
    ];
    const ranges: number[] = [];
    const supabase = {
      from: () => {
        const chain: Record<string, unknown> = {};
        for (const f of ["select", "order"]) chain[f] = () => chain;
        chain.range = (from: number) => {
          ranges.push(from);
          return Promise.resolve({ data: pages[from / 1000], error: null });
        };
        return chain;
      },
    } as unknown as SupabaseClient;
    const map = await loadIncoming(supabase);
    expect(ranges).toEqual([0, 1000]);
    expect(map.size).toBe(1001);
    expect(map.get("b1")).toBe(7);
    expect(map.has("b2")).toBe(false);
  });

  it("saveIncoming เขียนทับช่องที่มีจำนวน และลบแถวของช่องที่เป็น 0", async () => {
    const upsert = vi.fn(() => Promise.resolve({ error: null }));
    const inFn = vi.fn(() => Promise.resolve({ error: null }));
    const supabase = { from: () => ({ upsert, delete: () => ({ in: inFn }) }) } as unknown as SupabaseClient;
    await saveIncoming(supabase, [{ variantId: "v1", qty: 50 }, { variantId: "v2", qty: 0 }, { variantId: "v3", qty: 12.9 }], { userId: "u1", userName: "คุณ" });
    expect(upsert).toHaveBeenCalledTimes(1);
    const [rows, opts] = upsert.mock.calls[0] as unknown as [{ variant_id: string; qty: number; updated_by: string }[], { onConflict: string }];
    expect(rows.map((r) => [r.variant_id, r.qty, r.updated_by])).toEqual([["v1", 50, "u1"], ["v3", 12, "u1"]]);
    expect(opts).toEqual({ onConflict: "variant_id" });
    expect(inFn).toHaveBeenCalledWith("variant_id", ["v2"]);
  });

  it("ส่งข้อผิดพลาดของฐานข้อมูลออกมา", async () => {
    const supabase = { from: () => ({ upsert: () => Promise.resolve({ error: { message: "ไม่มีสิทธิ์" } }) }) } as unknown as SupabaseClient;
    await expect(saveIncoming(supabase, [{ variantId: "v1", qty: 5 }], { userId: "u", userName: "n" })).rejects.toThrow("ไม่มีสิทธิ์");
  });
});
