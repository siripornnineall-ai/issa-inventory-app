import type { SupabaseClient } from "@supabase/supabase-js";

// ของที่สั่งผลิตแล้วแต่ยังไม่เข้าคลัง (กรอกเองในหน้าวางแผนผลิต ตาราง production_incoming ของ migration 0050)
// อ่าน/เขียนตรง ไม่ผ่าน state ของแอป ไม่แตะสต็อก

export interface IncomingEdit {
  variantId: string;
  qty: number; // 0 = ลบแถวทิ้ง
}

// ยอดที่กรอกไว้ทั้งหมด (ตัวเลือกสินค้า -> จำนวนชิ้น) ดึงทีละหน้า 1,000 แถว เพราะ PostgREST ตอบสูงสุดเท่านั้นต่อคำขอ
export async function loadIncoming(supabase: SupabaseClient): Promise<Map<string, number>> {
  const PAGE = 1000;
  const out = new Map<string, number>();
  for (let from = 0; ; from += PAGE) {
    const res = await supabase
      .from("production_incoming")
      .select("variant_id, qty")
      .order("variant_id")
      .range(from, from + PAGE - 1);
    if (res.error) throw new Error(res.error.message);
    const page = (res.data ?? []) as { variant_id?: string; qty?: number }[];
    for (const r of page) {
      const qty = Number(r.qty);
      if (r.variant_id && Number.isFinite(qty) && qty > 0) out.set(r.variant_id, qty);
    }
    if (page.length < PAGE) break;
  }
  return out;
}

// บันทึกเฉพาะช่องที่แก้: จำนวน > 0 = เขียนทับ (upsert) / 0 = ลบแถว
export async function saveIncoming(supabase: SupabaseClient, edits: IncomingEdit[], ctx: { userId: string; userName: string }): Promise<void> {
  const writes = edits.filter((e) => e.qty > 0).map((e) => ({ variant_id: e.variantId, qty: Math.floor(e.qty), updated_at: new Date().toISOString(), updated_by: ctx.userId, updated_by_name: ctx.userName }));
  const removes = edits.filter((e) => e.qty <= 0).map((e) => e.variantId);
  for (let i = 0; i < writes.length; i += 500) {
    const res = await supabase.from("production_incoming").upsert(writes.slice(i, i + 500), { onConflict: "variant_id" });
    if (res.error) throw new Error(res.error.message);
  }
  for (let i = 0; i < removes.length; i += 200) {
    const res = await supabase.from("production_incoming").delete().in("variant_id", removes.slice(i, i + 200));
    if (res.error) throw new Error(res.error.message);
  }
}
