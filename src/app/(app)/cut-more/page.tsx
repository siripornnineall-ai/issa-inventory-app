"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Scissors } from "lucide-react";
import { Header } from "@/components/layout/Header";
import { PageContainer } from "@/components/layout/PageContainer";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { useStore } from "@/lib/store";
import { useMonthlyDemand } from "@/lib/utils/useMonthlyDemand";
import { CUT_ALERT_RULES, cutAlerts, type CutLevel } from "@/lib/utils/cutAlerts";
import { cutMatrices } from "@/lib/utils/cutMatrix";
import { formatNumber } from "@/lib/utils/money";

const LEVEL_LABEL: Record<CutLevel, string> = { now: "ด่วนทันที", urgent: "ด่วน" };

export default function CutMorePage() {
  const state = useStore();
  const demand = useMonthlyDemand(state);
  const [level, setLevel] = useState<"" | CutLevel>("");
  const all = useMemo(() => cutAlerts(state, demand), [state, demand]);
  const nowCount = all.filter((r) => r.level === "now").length;
  const rows = level ? all.filter((r) => r.level === level) : all;
  const matrices = useMemo(() => cutMatrices(rows), [rows]);

  return (
    <>
      <Header title="ต้องตัดเพิ่ม" description={`รุ่นหลัก 3 รุ่นที่คลังใกล้หมดและไม่มีชิ้นตัดรอเย็บอยู่ (ด่วนทันที ≤ ${CUT_ALERT_RULES.now} ชิ้น · ด่วน ≤ ${CUT_ALERT_RULES.urgent} ชิ้น)`} />
      <PageContainer>
        <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="กรองระดับ">
          {([["", `ทั้งหมด ${all.length}`], ["now", `ด่วนทันที ${nowCount}`], ["urgent", `ด่วน ${all.length - nowCount}`]] as const).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={level === k} onClick={() => setLevel(k)} className={`rounded-full px-3 py-1.5 text-sm font-medium ${level === k ? "bg-[var(--color-primary)] text-[var(--color-on-primary)]" : "bg-[var(--color-surface-container)]"}`}>
              {label}
            </button>
          ))}
        </div>
        <Card>
          <CardContent className="p-0">
            {rows.length === 0 ? (
              <div className="p-8">
                <EmptyState icon={<Scissors className="h-10 w-10" />} title="ไม่มีรายการที่ต้องตัดเพิ่มในขณะนี้" />
              </div>
            ) : (
              <div className="space-y-6 p-3 sm:p-4">
                {matrices.map((m) => (
                  <section key={m.productId} aria-label={m.name}>
                    <div className="mb-2 flex flex-wrap items-baseline gap-x-2">
                      <Link href={`/products/${m.productId}`} className="text-base font-semibold hover:underline">
                        {m.name}
                      </Link>
                      {m.shape ? <span className="text-xs text-[var(--color-on-surface-variant)]">{m.shape}</span> : null}
                      <span className="ml-auto text-xs text-[var(--color-on-surface-variant)]">
                        {m.count} รายการ · ควรตัดรวม {formatNumber(m.totalCut)} ตัว
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table data-cut-matrix className="mx-compact w-full table-fixed border-collapse text-sm">
                        <thead>
                          <tr className="h-10 bg-[var(--color-primary-container)] text-white">
                            <th className="w-24 px-3 py-2 text-left font-medium">สี</th>
                            {m.sizes.map((sz) => (
                              <th key={sz} className="w-12 px-0.5 py-2 text-center font-medium">
                                {sz}
                              </th>
                            ))}
                            <th className="w-16 bg-[var(--color-primary)] px-2 py-2 text-center font-medium">รวม</th>
                          </tr>
                        </thead>
                        <tbody>
                          {m.colors.map((c) => (
                            <tr key={c.color} className="h-12 border-b border-[var(--color-border)]">
                              <td className="whitespace-nowrap px-3 py-1 font-medium">{c.color}</td>
                              {m.sizes.map((sz) => {
                                const cell = c.cells[sz];
                                if (!cell) return <td key={sz} className="px-1 py-1 text-center text-[var(--color-on-surface-variant)]/40">–</td>;
                                return (
                                  <td key={sz} title={`${LEVEL_LABEL[cell.level]} · คลัง ${cell.stock} · ขาย ${Math.round(cell.demand)}/เดือน`} className={`px-0.5 py-1 text-center leading-tight ${cell.level === "now" ? "bg-[#F8D7DA]" : "bg-[#FFF2CC]"}`}>
                                    <div className={`font-semibold ${cell.suggestCut > 0 ? "text-[#B71C1C]" : "text-[var(--color-on-surface-variant)]"}`}>{formatNumber(cell.suggestCut)}</div>
                                    <div className="text-[10px] text-[var(--color-on-surface-variant)]">คลัง {formatNumber(cell.stock)}</div>
                                  </td>
                                );
                              })}
                              <td className="px-2 py-1 text-center font-semibold">{formatNumber(c.totalCut)}</td>
                            </tr>
                          ))}
                          <tr className="h-10 bg-[var(--color-surface-container)] font-semibold">
                            <td className="px-3 py-1">รวม</td>
                            {m.sizes.map((sz) => (
                              <td key={sz} className="px-0.5 py-1 text-center">
                                {formatNumber(m.sizeTotals[sz] ?? 0)}
                              </td>
                            ))}
                            <td className="px-2 py-1 text-center">{formatNumber(m.totalCut)}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </section>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
        <p className="mt-3 text-xs text-[var(--color-on-surface-variant)]">
          ตัวเลขในช่อง = ควรตัด (ยอดขายต่อเดือน − สต็อกคลัง ให้พอขายหนึ่งเดือน) ตัวเล็กคือสต็อกคลัง พื้นแดง = ด่วนทันที พื้นเหลือง = ด่วน ช่องว่าง (–) = ไม่เข้าเกณฑ์ นับเฉพาะตัวเลือกที่เคยขาย ถ้ามีชิ้นตัดรอเย็บอยู่แล้วไปดูที่หน้าโรงงาน BC
        </p>
      </PageContainer>
    </>
  );
}
