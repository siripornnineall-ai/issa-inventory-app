"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { formatNumber } from "@/lib/utils/money";
import type { PlanMatrix } from "@/lib/utils/productionPlan";
import type { IncomingEdit } from "@/lib/supabase/productionIncoming";

// ตารางกรอก "สั่งผลิตแล้ว ยังไม่เข้า" ของแต่ละรุ่น (สี x ไซซ์ ช่องละหนึ่งตัวเลข ว่าง = 0) วางต่อจากตารางสต็อกปัจจุบัน
// กรอกแล้วกดบันทึก (เก็บลงฐานข้อมูล ทุกเครื่องเห็นตรงกัน) ของเข้าแล้วให้กลับมาแก้/ลบตัวเลขเอง ระบบไม่ลดให้
// ตัวเลขที่กรอกค้างไว้ (draft) เป็นของตารางนี้เอง คนที่ไม่มีสิทธิ์แก้เห็นเป็นตัวเลขเฉยๆ
// ใช้ key ที่เปลี่ยนตามยอดที่บันทึกแล้วจากภายนอก ให้ตารางเริ่มใหม่จากค่าล่าสุดหลังบันทึกหรือโหลดใหม่
export function IncomingTable({ m, canEdit, onSave }: { m: PlanMatrix; canEdit: boolean; onSave: (edits: IncomingEdit[]) => Promise<void> }) {
  const saved = (variantId: string) => {
    for (const c of m.colors) for (const cell of Object.values(c.cells)) if (cell.variantId === variantId) return cell.incoming;
    return 0;
  };
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const shown = (variantId: string, original: number) => (variantId in draft ? draft[variantId] : original > 0 ? String(original) : "");
  const valueOf = (variantId: string, original: number) => Math.max(0, Math.floor(Number(shown(variantId, original))) || 0);
  const edits: IncomingEdit[] = Object.keys(draft)
    .map((variantId) => ({ variantId, qty: Math.max(0, Math.floor(Number(draft[variantId])) || 0) }))
    .filter((e) => e.qty !== saved(e.variantId));

  const rowTotal = (cells: PlanMatrix["colors"][number]["cells"]) => Object.values(cells).reduce((t, c) => t + valueOf(c.variantId, c.incoming), 0);
  const colTotal = (size: string) => m.colors.reduce((t, c) => t + (c.cells[size] ? valueOf(c.cells[size].variantId, c.cells[size].incoming) : 0), 0);
  const grand = m.colors.reduce((t, c) => t + rowTotal(c.cells), 0);

  function nextOnEnter(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const inputs = Array.from(e.currentTarget.closest("table")?.querySelectorAll<HTMLInputElement>("input[data-incoming-cell]") ?? []);
    inputs[inputs.indexOf(e.currentTarget) + 1]?.focus();
  }

  // ล้างทั้งรุ่น: ลบยอดที่บันทึกไว้ของทุกช่องในรุ่นนี้ (ใช้เมื่อกรอก/นำเข้าผิด)
  const savedVariantIds = m.colors.flatMap((c) => Object.values(c.cells).filter((x) => x.incoming > 0).map((x) => x.variantId));
  async function clearModel() {
    if (!window.confirm(`ล้างยอด "สั่งผลิตแล้ว ยังไม่เข้า" ของ ${m.name} ทั้งรุ่น (${savedVariantIds.length} ช่อง) ใช่ไหม`)) return;
    setBusy(true);
    try {
      await onSave(savedVariantIds.map((variantId) => ({ variantId, qty: 0 })));
      setDraft({});
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    try {
      await onSave(edits);
      setDraft({});
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full sm:w-[56rem] sm:shrink-0">
      <p className="mb-1 flex min-h-10 flex-wrap items-center gap-x-3 text-sm font-semibold">
        <span>
          สั่งผลิตแล้ว ยังไม่เข้า (ชิ้น) <span className="font-normal text-[var(--color-on-surface-variant)]">· {canEdit ? "กรอกจำนวนที่ลงผลิตไปแล้วแต่ยังไม่เข้าคลัง ของเข้าแล้วให้กลับมาแก้ตัวเลขเอง" : "ผู้มีสิทธิ์แก้สินค้าเป็นคนกรอก"}</span>
        </span>
        {canEdit && (
          <span className="flex items-center gap-2">
            <Button type="button" onClick={() => void save()} disabled={busy || edits.length === 0} className="h-8 px-3 text-xs">
              {busy ? "กำลังบันทึก..." : edits.length > 0 ? `บันทึก (${edits.length} ช่อง)` : "บันทึก"}
            </Button>
            {savedVariantIds.length > 0 && !busy && (
              <button type="button" onClick={() => void clearModel()} className="text-xs text-red-700 underline">
                ล้างทั้งรุ่น
              </button>
            )}
            {edits.length > 0 && !busy && (
              <button type="button" onClick={() => setDraft({})} className="text-xs text-[var(--color-on-surface-variant)] underline">
                ยกเลิกที่แก้
              </button>
            )}
          </span>
        )}
      </p>
      <table data-incoming className="mx-compact w-full table-fixed border-collapse text-sm">
        <thead>
          <tr className="h-10 bg-[var(--bar,var(--color-primary-container))] text-[color:var(--bar-fg,#fff)]">
            <th className="w-24 px-3 py-2 text-left font-medium">สี</th>
            {m.sizes.map((s) => (
              <th key={s} className="w-12 px-0.5 py-2 text-center font-medium">
                {s}
              </th>
            ))}
            <th className="w-20 bg-[var(--bar-strong,var(--color-primary))] px-2 py-2 text-center font-medium text-[color:var(--bar-strong-fg,#fff)]">รวม</th>
          </tr>
        </thead>
        <tbody>
          {m.colors.map((c) => (
            <tr key={c.color} className="h-11 border-b border-[var(--color-border)] sm:h-14">
              <td className="whitespace-nowrap px-3 py-2 font-medium">{c.color}</td>
              {m.sizes.map((s) => {
                const cell = c.cells[s];
                if (!cell) return <td key={s} className="px-1 py-2 text-center text-[var(--color-on-surface-variant)]/40">–</td>;
                if (!canEdit) {
                  return (
                    <td key={s} className={`px-1 py-2 text-center ${cell.incoming > 0 ? "bg-[#FFF2CC] font-semibold" : "text-[var(--color-on-surface-variant)]/40"}`}>
                      {cell.incoming > 0 ? formatNumber(cell.incoming) : "–"}
                    </td>
                  );
                }
                const changed = cell.variantId in draft && valueOf(cell.variantId, cell.incoming) !== cell.incoming;
                return (
                  <td key={s} className="px-0.5 py-1 text-center">
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      data-incoming-cell
                      aria-label={`สั่งผลิต ${m.name} ${c.color} ${s}`}
                      value={shown(cell.variantId, cell.incoming)}
                      placeholder="–"
                      onChange={(e) => setDraft((d) => ({ ...d, [cell.variantId]: e.target.value }))}
                      onKeyDown={nextOnEnter}
                      className={`h-9 w-full min-w-0 rounded-lg border bg-white px-0.5 text-center text-sm font-semibold focus:outline-none focus:border-[var(--color-primary-container)] ${changed ? "border-amber-500 bg-amber-50" : "border-[var(--color-border)]"}`}
                    />
                  </td>
                );
              })}
              <td className="bg-[var(--color-surface-container)] px-2 py-2 text-center font-semibold">{rowTotal(c.cells) > 0 ? formatNumber(rowTotal(c.cells)) : "–"}</td>
            </tr>
          ))}
          <tr className="h-14 bg-[var(--color-surface-container)] font-semibold">
            <td className="px-3 py-2">รวม</td>
            {m.sizes.map((s) => (
              <td key={s} className="px-1 py-2 text-center">
                {colTotal(s) > 0 ? formatNumber(colTotal(s)) : "–"}
              </td>
            ))}
            <td className="px-2 py-2 text-center">{grand > 0 ? formatNumber(grand) : "–"}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
