"use client";

import { useState } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useStore } from "@/lib/store";
import { toastError } from "@/lib/toast";
import { formatNumber } from "@/lib/utils/money";
import { matchIncoming, parseIncomingSheets, type IncomingImportMatch } from "@/lib/utils/incomingImport";
import type { IncomingEdit } from "@/lib/supabase/productionIncoming";

// นำเข้าไฟล์ Excel/CSV เติมตาราง "สั่งผลิตแล้ว ยังไม่เข้า" อัตโนมัติ: อ่านไฟล์ → โชว์สรุปให้ตรวจ → กดยืนยันถึงบันทึก
// ยอดในไฟล์ทับยอดเดิมของช่องนั้น ช่องที่ไม่อยู่ในไฟล์ไม่แตะ (ยกเว้นติ๊ก "ล้างช่องอื่นของรุ่นที่อยู่ในไฟล์")
export function IncomingImport({ incoming, onApply }: { incoming: Map<string, number>; onApply: (edits: IncomingEdit[]) => Promise<void> }) {
  const state = useStore();
  const [fileName, setFileName] = useState("");
  const [match, setMatch] = useState<IncomingImportMatch | null>(null);
  const [clearOthers, setClearOthers] = useState(false);
  const [busy, setBusy] = useState(false);

  async function pick(file: File | undefined) {
    if (!file) return;
    try {
      setFileName(file.name);
      let csvs: string[];
      if (/\.xlsx?$/i.test(file.name)) {
        const XLSX = await import("xlsx");
        const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
        csvs = wb.SheetNames.map((n) => XLSX.utils.sheet_to_csv(wb.Sheets[n]));
      } else csvs = [await file.text()];
      const blocks = parseIncomingSheets(csvs);
      if (blocks.length === 0) throw new Error("empty");
      setMatch(matchIncoming(state, blocks));
    } catch {
      setMatch(null);
      toastError("อ่านไฟล์ไม่ได้ ต้องเป็น Excel/CSV แบบบล็อกต่อรุ่น (สี × ไซซ์) หรือรายการที่มีคอลัมน์ รุ่น / สี / ไซซ์ / จำนวน");
    }
  }

  function buildEdits(m: IncomingImportMatch): IncomingEdit[] {
    const edits = new Map<string, number>(m.cells.map((c) => [c.variantId, c.qty]));
    if (clearOthers) {
      const models = new Set(m.cells.map((c) => c.productId));
      for (const v of Object.values(state.variants)) {
        if (models.has(v.productId) && !edits.has(v.id) && (incoming.get(v.id) ?? 0) > 0) edits.set(v.id, 0);
      }
    }
    return [...edits].map(([variantId, qty]) => ({ variantId, qty })).filter((e) => e.qty !== (incoming.get(e.variantId) ?? 0));
  }

  async function apply() {
    if (!match) return;
    const edits = buildEdits(match);
    if (edits.length === 0) {
      setMatch(null);
      return;
    }
    setBusy(true);
    try {
      await onApply(edits);
      setMatch(null);
    } catch {
      /* หน้าหลักแจ้ง error แล้ว เก็บสรุปไว้ให้กดซ้ำได้ */
    } finally {
      setBusy(false);
    }
  }

  async function clearAll() {
    const ids = [...incoming].filter(([, q]) => q > 0).map(([variantId]) => variantId);
    if (ids.length === 0) return;
    if (!window.confirm(`ล้างยอด "สั่งผลิตแล้ว ยังไม่เข้า" ทุกรุ่นทั้งหมด (${ids.length} ช่อง) ใช่ไหม ย้อนกลับไม่ได้`)) return;
    setBusy(true);
    try {
      await onApply(ids.map((variantId) => ({ variantId, qty: 0 })));
      setMatch(null);
    } catch {
      /* หน้าหลักแจ้ง error แล้ว */
    } finally {
      setBusy(false);
    }
  }

  const pending = match ? buildEdits(match) : [];
  const totalQty = match ? match.cells.reduce((s, c) => s + c.qty, 0) : 0;
  return (
    <Card className="p-5">
      <details>
        <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
          <Upload className="h-4 w-4" /> นำเข้า “สั่งผลิตแล้ว ยังไม่เข้า” จากไฟล์ Excel
        </summary>
        <div className="mt-4 flex flex-col gap-3 text-sm">
          <p className="text-[var(--color-on-surface-variant)]">
            ไฟล์แบบบล็อกต่อรุ่น (ชื่อรุ่นเป็นหัว สี × ไซซ์ จบที่แถว “รวมจำนวนต่อไซส์”) หรือรายการแถวละหนึ่งช่องที่มีคอลัมน์ <b>รุ่น / สี / ไซซ์ / จำนวน</b> ตัวเลขคือจำนวนชิ้นตรง ๆ ยอดในไฟล์จะ<b>ทับ</b>ยอดเดิมของช่องนั้น ตรวจสรุปก่อนกดยืนยัน
          </p>
          <input type="file" accept=".csv,text/csv,.xlsx,.xls" aria-label="ไฟล์สั่งผลิตแล้ว" onChange={(e) => void pick(e.target.files?.[0])} />
          <div>
            <Button type="button" onClick={() => void clearAll()} disabled={busy || ![...incoming.values()].some((q) => q > 0)} className="bg-red-700 text-white">
              ล้างยอดสั่งผลิตแล้วทั้งหมด (รีเซ็ต)
            </Button>
            <span className="ml-2 text-xs text-[var(--color-on-surface-variant)]">ใช้เมื่อนำเข้าไฟล์ผิด ลบทุกช่องของทุกรุ่น แล้วกรอก/นำเข้าใหม่</span>
          </div>
          {match && (
            <div className="flex flex-col gap-2 rounded-xl border border-[var(--color-border)] p-3">
              <p>
                {fileName}: จับคู่ได้ <b>{formatNumber(match.cells.length)}</b> ช่อง รวม {formatNumber(totalQty)} ชิ้น (จากในไฟล์ {formatNumber(match.totalFile)} ชิ้น)
              </p>
              {match.unmatchedModels.length > 0 && <p className="text-amber-800">ข้ามรุ่นที่ไม่พบในระบบ: {match.unmatchedModels.join(", ")}</p>}
              {match.unmatchedCells.length > 0 && (
                <p className="text-amber-800">
                  สี/ไซซ์ที่ไม่พบในระบบ {formatNumber(match.unmatchedCells.length)} ช่อง เช่น {match.unmatchedCells.slice(0, 5).map((c) => `${c.model} ${c.color} ${c.size}`).join(", ")}
                </p>
              )}
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={clearOthers} onChange={(e) => setClearOthers(e.target.checked)} />
                ล้างช่องอื่นของรุ่นที่อยู่ในไฟล์ให้เป็น 0 (ช่องที่ไม่มีในไฟล์)
              </label>
              <div>
                <Button onClick={() => void apply()} disabled={busy || match.cells.length === 0}>
                  {busy ? "กำลังบันทึก..." : pending.length === 0 ? "ไม่มีช่องที่เปลี่ยน" : `ยืนยันและบันทึก (${formatNumber(pending.length)} ช่องที่เปลี่ยน)`}
                </Button>
              </div>
            </div>
          )}
        </div>
      </details>
    </Card>
  );
}
