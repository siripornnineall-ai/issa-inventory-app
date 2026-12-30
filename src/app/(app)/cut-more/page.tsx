"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Scissors } from "lucide-react";
import { Header } from "@/components/layout/Header";
import { PageContainer } from "@/components/layout/PageContainer";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { useStore } from "@/lib/store";
import { useMonthlyDemand } from "@/lib/utils/useMonthlyDemand";
import { CUT_ALERT_RULES, cutAlerts, type CutLevel } from "@/lib/utils/cutAlerts";
import { formatNumber } from "@/lib/utils/money";

const LEVEL_LABEL: Record<CutLevel, string> = { now: "ด่วนทันที", urgent: "ด่วน" };

export default function CutMorePage() {
  const state = useStore();
  const demand = useMonthlyDemand(state);
  const [level, setLevel] = useState<"" | CutLevel>("");
  const all = useMemo(() => cutAlerts(state, demand), [state, demand]);
  const nowCount = all.filter((r) => r.level === "now").length;
  const rows = level ? all.filter((r) => r.level === level) : all;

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
              <Table>
                <Thead>
                  <Tr>
                    <Th>ระดับ</Th>
                    <Th>รุ่น</Th>
                    <Th>สี / ไซซ์</Th>
                    <Th className="text-right">คลัง</Th>
                    <Th className="text-right">ขาย/เดือน</Th>
                    <Th className="text-right">ควรตัด</Th>
                  </Tr>
                </Thead>
                <Tbody>
                  {rows.map((r) => (
                    <Tr key={r.variantId}>
                      <Td>
                        <Badge tone={r.level === "now" ? "danger" : "warning"}>{LEVEL_LABEL[r.level]}</Badge>
                      </Td>
                      <Td>
                        <Link href={`/products/${r.productId}`} className="font-medium hover:underline">
                          {r.productName}
                        </Link>
                        {r.shape ? <span className="ml-1 text-xs text-[var(--color-on-surface-variant)]">{r.shape}</span> : null}
                      </Td>
                      <Td>
                        {r.color} / {r.size}
                      </Td>
                      <Td className="text-right font-semibold">{formatNumber(r.stock)}</Td>
                      <Td className="text-right">{formatNumber(r.demand)}</Td>
                      <Td className="text-right font-semibold">{formatNumber(r.suggestCut)}</Td>
                    </Tr>
                  ))}
                </Tbody>
              </Table>
            )}
          </CardContent>
        </Card>
        <p className="mt-3 text-xs text-[var(--color-on-surface-variant)]">
          ควรตัด = ยอดขายต่อเดือน − สต็อกคลัง (ให้พอขายหนึ่งเดือน) นับเฉพาะตัวเลือกที่เคยขาย ถ้ามีชิ้นตัดรอเย็บอยู่แล้วไปดูที่หน้าโรงงาน BC
        </p>
      </PageContainer>
    </>
  );
}
