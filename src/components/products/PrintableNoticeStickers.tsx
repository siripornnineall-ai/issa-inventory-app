"use client";

import type { LabelCalibration } from "@/lib/utils/labelCalibration";
import { buildLabelPrintCss } from "@/lib/utils/labelPrintCss";
import { NOTICE_TEXTS, noticeCellSizeMm, noticeLayout, type NoticeVariant } from "@/lib/utils/noticeSticker";

const MM_TO_PT = 2.8346;

// สติ๊กเกอร์แจ้งลูกค้าให้ถ่ายวิดีโอก่อนแกะพัสดุ ใช้ตารางพิมพ์เดียวกับป้าย QR (class qr-label-*) จึงตามค่ากระดาษที่ตั้งไว้ (A4 หลายดวง / ม้วน) ทันที
export function PrintableNoticeStickers({ copies, variant, calibration }: { copies: number; variant: NoticeVariant; calibration: LabelCalibration }) {
  if (copies <= 0) return null;
  const { w, h } = noticeCellSizeMm(calibration);
  const text = NOTICE_TEXTS[variant];
  const L = noticeLayout(w, h, text);
  const pt = (mm: number) => `${+(mm * MM_TO_PT).toFixed(2)}pt`;

  return (
    <>
      <style>{buildLabelPrintCss({ ...calibration, codeType: "qr" })}</style>
      <style>{`
        .notice-card { display: flex; align-items: center; justify-content: center; text-align: center; background: #fff; color: #000; font-family: var(--font-ibm-plex-thai), sans-serif; }
        .notice-card * { color: #000 !important; }
        /* ต้องมี !important เพราะกฎป้าย QR (.qr-label-card svg) กำหนดขนาด svg แบบ !important */
        .notice-card svg.notice-icon { flex-shrink: 0; width: ${L.iconMm}mm !important; height: ${L.iconMm}mm !important; }
        .notice-card p { margin: 0; }
      `}</style>
      <div className="qr-label-page">
        <div className="qr-label-grid grid grid-cols-2 gap-3 sm:grid-cols-3">
          {Array.from({ length: copies }, (_, i) => (
            <div
              key={i}
              data-testid="notice-sticker"
              className="qr-label-card notice-card rounded-lg border border-dashed border-[var(--color-border)]"
              style={{ flexDirection: L.landscape ? "row" : "column", gap: `${(Math.min(w, h) * 0.06).toFixed(2)}mm` }}
            >
              <svg className="notice-icon" viewBox="0 0 64 64" fill="none" stroke="#000" strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" aria-hidden>
                <rect x="4" y="16" width="38" height="32" rx="6" />
                <path d="M42 29l16-9v24l-16-9z" />
                <circle cx="17" cy="32" r="3.5" fill="#000" />
              </svg>
              <div style={{ minWidth: 0 }}>
                <p style={{ fontSize: pt(L.titleMm), fontWeight: 700, lineHeight: 1.3, whiteSpace: "nowrap" }}>
                  {text.title.map((line, k) => (
                    <span key={k} className="block">
                      {line}
                    </span>
                  ))}
                </p>
                <p style={{ fontSize: pt(L.bodyMm), fontWeight: 500, lineHeight: 1.3, marginTop: "0.6mm", whiteSpace: "nowrap" }}>
                  {text.body.map((line, k) => (
                    <span key={k} className="block">
                      {line}
                    </span>
                  ))}
                </p>
                {text.small.length > 0 && (
                  <p style={{ fontSize: pt(L.smallMm), fontWeight: 500, lineHeight: 1.3, marginTop: "0.6mm", whiteSpace: "nowrap" }}>
                    {text.small.map((line, k) => (
                      <span key={k} className="block">
                        {line}
                      </span>
                    ))}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
