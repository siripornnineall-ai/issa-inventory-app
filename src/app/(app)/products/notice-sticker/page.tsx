"use client";

import { useState } from "react";
import { ArrowLeft, Printer } from "lucide-react";
import { BackLink } from "@/components/ui/BackLink";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { LabelCalibrationPanel } from "@/components/products/LabelCalibrationPanel";
import { PrintableNoticeStickers } from "@/components/products/PrintableNoticeStickers";
import { useLabelCalibration } from "@/lib/utils/labelCalibration";
import { noticeCellSizeMm, type NoticeVariant } from "@/lib/utils/noticeSticker";

const A4_H = 297;

// จำนวนดวงที่เต็มหนึ่งแผ่น A4 ตามค่ากระดาษที่ตั้งไว้ (ประมาณจากขนาดดวง ระยะห่าง และขอบ)
export function fullSheetCount(c: { columns: number; cellHeightMm: number; rowGapMm: number; marginTopMm: number }): number {
  const rows = Math.max(1, Math.floor((A4_H - c.marginTopMm + c.rowGapMm) / (c.cellHeightMm + c.rowGapMm)));
  return Math.max(1, c.columns) * rows;
}

export default function NoticeStickerPage() {
  const { calibration, update, reset } = useLabelCalibration();
  const [variant, setVariant] = useState<NoticeVariant>(() => (noticeCellSizeMm(calibration).w < 60 ? "short" : "full"));
  const [copies, setCopies] = useState(1);
  const isRoll = calibration.paper === "roll";
  const full = fullSheetCount(calibration);
  const size = noticeCellSizeMm(calibration);

  const variants: { key: NoticeVariant; title: string; hint: string }[] = [
    { key: "full", title: "ข้อความเต็ม", hint: "มีประโยค \"ขอสงวนสิทธิ์…\" เหมาะกับดวงใหญ่ (ราว 60 มม. ขึ้นไป)" },
    { key: "short", title: "ข้อความย่อ", hint: "ตัดประโยคสงวนสิทธิ์ออก ตัวอักษรใหญ่ขึ้น เหมาะกับดวงเล็ก เช่น 50×30 มม." },
  ];

  return (
    <div className="qr-print-root pt-safe mx-auto max-w-5xl p-6">
      <div className="mb-6 flex items-center justify-between print:hidden">
        <BackLink href="/products" className="flex items-center gap-1.5 text-sm text-[var(--color-on-surface-variant)] hover:text-[var(--color-on-surface)]">
          <ArrowLeft className="h-4 w-4" /> กลับ
        </BackLink>
        <Button onClick={() => window.print()} disabled={copies <= 0}>
          <Printer className="h-4 w-4" /> พิมพ์สติ๊กเกอร์ ({copies} ดวง)
        </Button>
      </div>

      <h1 className="mb-1 text-lg font-semibold print:hidden">พิมพ์สติ๊กเกอร์แจ้งลูกค้า — ถ่ายวิดีโอก่อนแกะพัสดุ</h1>
      <p className="mb-4 text-xs text-[var(--color-on-surface-variant)] print:hidden">
        ใช้กระดาษและค่าตั้งเดียวกับป้ายบาร์โค้ด/QR (ตอนนี้ดวงขนาด {size.w}×{size.h} มม.) ตั้งค่ากระดาษด้านล่างได้เลย ระบบจำค่าไว้ให้
      </p>

      <div className="mb-6 flex flex-col gap-3 rounded-xl border border-[var(--color-border)] p-4 print:hidden">
        <p className="text-sm font-medium">ข้อความบนสติ๊กเกอร์</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="group" aria-label="ข้อความบนสติ๊กเกอร์">
          {variants.map((v) => (
            <button
              key={v.key}
              type="button"
              aria-pressed={variant === v.key}
              onClick={() => setVariant(v.key)}
              className={`flex flex-col items-start rounded-xl border px-4 py-2.5 text-left ${
                variant === v.key ? "border-[var(--color-primary-container)] bg-[var(--color-primary-container)]/10 text-[var(--color-primary-container)]" : "border-[var(--color-border)] hover:bg-[var(--color-surface-container)]"
              }`}
            >
              <span className="text-sm font-medium">
                {variant === v.key ? "✓ " : ""}
                {v.title}
              </span>
              <span className="text-xs font-normal text-[var(--color-on-surface-variant)]">{v.hint}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label htmlFor="notice-copies" className="font-medium">
            จำนวนดวง
          </label>
          <Input id="notice-copies" type="number" min={1} value={copies} onChange={(e) => setCopies(Math.max(0, Math.min(500, Math.floor(Number(e.target.value)) || 0)))} className="h-9 w-24 px-2 py-1" />
          {!isRoll && (
            <button type="button" onClick={() => setCopies(full)} className="text-xs text-[var(--color-primary)] underline">
              เต็มแผ่น A4 ({full} ดวง)
            </button>
          )}
        </div>
      </div>

      <LabelCalibrationPanel calibration={calibration} onChange={update} onReset={reset} hideCodeType />

      <PrintableNoticeStickers copies={copies} variant={variant} calibration={calibration} />
    </div>
  );
}
