"use client";

import { useEffect, useMemo, useState } from "react";
import type { AppState } from "@/lib/store/state";
import { createClient } from "@/lib/supabase/client";
import { loadBaseline } from "@/lib/supabase/salesBaseline";
import { netSalesByVariant } from "@/lib/utils/salesMatrix";

// ยอดขายต่อเดือนของแต่ละตัวเลือก: ใช้ไฟล์ยอดขายอ้างอิงเดือนล่าสุดที่นำเข้า (เหมือนหน้าวางแผนผลิต/โรงงาน BC)
// ถ้าไม่มีหรืออ่านไม่ได้ ใช้ยอดขายที่บันทึกในระบบ 30 วันล่าสุด
export function useMonthlyDemand(state: AppState): Map<string, number> {
  const [nowMs] = useState(() => Date.now());
  const [baseline, setBaseline] = useState<Awaited<ReturnType<typeof loadBaseline>> | null>(null);
  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const b = await loadBaseline(createClient());
        if (!off) setBaseline(b);
      } catch {
        // อ่านไฟล์ยอดขายไม่ได้ ใช้ยอดขายในระบบแทน
      }
    })();
    return () => {
      off = true;
    };
  }, []);
  return useMemo(() => {
    const out = new Map<string, number>();
    const month = baseline?.months[0];
    if (baseline && month) {
      const idByKey = new Map<string, string>();
      for (const v of Object.values(state.variants)) idByKey.set(`${v.productId}|${v.color ?? ""}|${v.size ?? ""}`, v.id);
      for (const r of baseline.rows) {
        if (r.month !== month) continue;
        const id = idByKey.get(`${r.productId}|${r.color}|${r.size}`);
        if (id) out.set(id, (out.get(id) ?? 0) + r.qty);
      }
      return out;
    }
    for (const [id, q] of netSalesByVariant(state, nowMs - 30 * 86400000, nowMs)) out.set(id, q);
    return out;
  }, [state, baseline, nowMs]);
}
