"use client";

import { Trash2 } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { useStore } from "@/lib/store";
import { getStockLevel } from "@/lib/store/engine";
import { equipmentGroupKey, groupColorRows, groupEquipment } from "@/lib/utils/equipmentGroups";
import { formatNumber, formatTHB } from "@/lib/utils/money";

// ตารางกรอกจำนวนของอุปกรณ์หนึ่งกลุ่มชื่อ (เช่น เลเบิ้ล Issa): หนึ่งคอลัมน์ต่อไซซ์ แถวบนบอกคงเหลือ แถวล่างให้กรอกจำนวน (ว่าง = ไม่เอาไซซ์นั้น)
// ใช้ร่วมกันในหน้ารับเข้า / เบิกออก / โอนย้ายอุปกรณ์ กด Enter ไปช่องถัดไป
// รับเข้า: ส่ง onCost เพื่อโชว์ช่องราคาต่อหน่วย (ตั้งต่อกลุ่ม ใช้กับทุกไซซ์) / เบิกออก-โอนย้าย: ส่ง warnOver ให้ช่องที่กรอกเกินคงเหลือขึ้นแดง
export function EquipmentQtyGrid({
  groupKey,
  warehouseId,
  qtys,
  unitCost = 0,
  onQty,
  onCost,
  onRemove,
  qtyLabel = "รับเข้า",
  stockLabel = "คงเหลือตอนนี้",
  ariaVerb = "รับ",
  warnOver = false,
}: {
  groupKey: string; // equipmentGroupKey: อุปกรณ์มีไซซ์รวมกลุ่มตามชื่อ ไม่มีไซซ์เป็นกลุ่มของตัวเอง
  warehouseId: string;
  qtys: Record<string, number>;
  unitCost?: number;
  onQty: (equipmentId: string, qty: number | undefined) => void;
  onCost?: (cost: number) => void;
  onRemove: () => void;
  qtyLabel?: string; // หัวแถวช่องกรอก เช่น รับเข้า / เบิกออก / โอน
  stockLabel?: string; // หัวแถวคงเหลือ
  ariaVerb?: string; // ใช้ใน aria-label ของช่องกรอก เช่น "รับ เลเบิ้ล Issa S"
  warnOver?: boolean;
}) {
  const equipment = useStore((s) => s.equipment);
  const stock = useStore((s) => s.equipmentStock);
  const items = groupEquipment(Object.values(equipment).filter((e) => e.status === "active" && equipmentGroupKey(e) === groupKey))[0]?.items ?? [];
  if (items.length === 0) return null;
  const name = items[0].name;
  const colorGrid = groupColorRows(items);
  const unit = items[0].unit;
  const total = items.reduce((t, e) => t + (qtys[e.id] ?? 0), 0);

  function nextOnEnter(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const inputs = Array.from(e.currentTarget.closest("table")?.querySelectorAll<HTMLInputElement>("input[data-receive-cell]") ?? []);
    inputs[inputs.indexOf(e.currentTarget) + 1]?.focus();
  }

  return (
    <Card className="p-4" aria-label={name}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold">
          {name} <span className="text-xs font-normal text-[var(--color-on-surface-variant)]">หน่วย: {unit}</span>
        </h3>
        <div className="flex items-center gap-3">
          {onCost && (
            <label className="flex items-center gap-2 text-sm">
              ราคาต่อหน่วย
              <input
                type="number"
                min={0}
                aria-label={`ราคาต่อหน่วย ${name}`}
                value={unitCost}
                onChange={(e) => onCost(Math.max(0, Number(e.target.value) || 0))}
                className="h-9 w-24 rounded-lg border border-[var(--color-border)] bg-white px-2 text-right text-sm"
              />
            </label>
          )}
          <button type="button" onClick={onRemove} className="text-[var(--color-danger)]" aria-label={`เอา ${name} ออก`}>
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="overflow-x-auto">
        {colorGrid.hasColors ? (
          <table className="w-max border-collapse text-sm">
            <thead>
              <tr className="bg-[var(--color-primary-container)] text-white">
                <th className="w-28 px-3 py-2 text-left font-medium">สี</th>
                {colorGrid.sizes.map((sz) => (
                  <th key={sz} className="w-20 px-1 py-2 text-center font-medium">{sz || "จำนวน"}</th>
                ))}
                <th className="w-20 bg-[var(--color-primary)] px-2 py-2 text-center font-medium">รวม</th>
              </tr>
            </thead>
            <tbody>
              {colorGrid.colors.map((c) => {
                const rowTotal = colorGrid.sizes.reduce((t, sz) => t + (qtys[colorGrid.cell(c, sz)?.id ?? ""] ?? 0), 0);
                return (
                  <tr key={c || "-"} className="border-b border-[var(--color-border)]">
                    <td className="px-3 py-2 font-medium">{c || "ไม่ระบุสี"}</td>
                    {colorGrid.sizes.map((sz) => {
                      const e = colorGrid.cell(c, sz);
                      if (!e) return <td key={sz} className="px-1 py-1.5 text-center text-[var(--color-on-surface-variant)]/40">–</td>;
                      const onHand = warehouseId ? getStockLevel(stock, e.id, warehouseId).qtyOnHand : 0;
                      const over = warnOver && (qtys[e.id] ?? 0) > onHand;
                      return (
                        <td key={sz} className="px-1 py-1.5 text-center">
                          <input
                            type="number"
                            min={0}
                            inputMode="numeric"
                            data-receive-cell
                            aria-label={`${ariaVerb} ${name} ${c}${e.size ? ` ${e.size}` : ""}`.replace("  ", " ")}
                            value={qtys[e.id] ?? ""}
                            placeholder="–"
                            onChange={(ev) => {
                              const raw = ev.target.value;
                              onQty(e.id, raw === "" ? undefined : Math.max(0, Math.floor(Number(raw)) || 0));
                            }}
                            onKeyDown={nextOnEnter}
                            className={`h-9 w-16 rounded-lg border bg-white px-1 text-center text-sm font-semibold focus:outline-none ${over ? "border-[var(--color-danger)] text-[var(--color-danger)]" : "border-[var(--color-border)] focus:border-[var(--color-primary-container)]"}`}
                          />
                          <div className={`mt-0.5 text-[10px] ${over ? "font-semibold text-[var(--color-danger)]" : "text-[var(--color-on-surface-variant)]"}`}>{stockLabel} {formatNumber(onHand)}</div>
                        </td>
                      );
                    })}
                    <td className="bg-[var(--color-surface-container)] px-2 py-2 text-center font-semibold">{formatNumber(rowTotal)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
        <table className="w-max border-collapse text-sm">
          <thead>
            <tr className="bg-[var(--color-primary-container)] text-white">
              <th className="w-28 px-3 py-2 text-left font-medium">&nbsp;</th>
              {items.map((e) => (
                <th key={e.id} className="w-20 px-1 py-2 text-center font-medium">
                  {e.size ?? "จำนวน"}
                </th>
              ))}
              <th className="w-20 bg-[var(--color-primary)] px-2 py-2 text-center font-medium">รวม</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-[var(--color-border)] text-[var(--color-on-surface-variant)]">
              <td className="px-3 py-2 text-xs">{stockLabel}</td>
              {items.map((e) => {
                const onHand = warehouseId ? getStockLevel(stock, e.id, warehouseId).qtyOnHand : 0;
                const over = warnOver && (qtys[e.id] ?? 0) > onHand;
                return (
                  <td key={e.id} className={`px-1 py-2 text-center text-xs ${over ? "font-semibold text-[var(--color-danger)]" : ""}`}>
                    {formatNumber(onHand)}
                  </td>
                );
              })}
              <td className="px-2 py-2" />
            </tr>
            <tr>
              <td className="px-3 py-2 font-medium">{qtyLabel} ({unit})</td>
              {items.map((e) => {
                const over = warnOver && (qtys[e.id] ?? 0) > (warehouseId ? getStockLevel(stock, e.id, warehouseId).qtyOnHand : 0);
                return (
                <td key={e.id} className="px-1 py-1.5 text-center">
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    data-receive-cell
                    aria-label={`${ariaVerb} ${name}${e.size ? ` ${e.size}` : ""}`}
                    value={qtys[e.id] ?? ""}
                    placeholder="–"
                    onChange={(ev) => {
                      const raw = ev.target.value;
                      onQty(e.id, raw === "" ? undefined : Math.max(0, Math.floor(Number(raw)) || 0));
                    }}
                    onKeyDown={nextOnEnter}
                    className={`h-9 w-16 rounded-lg border bg-white px-1 text-center text-sm font-semibold focus:outline-none ${over ? "border-[var(--color-danger)] text-[var(--color-danger)]" : "border-[var(--color-border)] focus:border-[var(--color-primary-container)]"}`}
                  />
                </td>
                );
              })}
              <td className="bg-[var(--color-surface-container)] px-2 py-2 text-center font-semibold">{formatNumber(total)}</td>
            </tr>
          </tbody>
        </table>
        )}
      </div>
      {onCost && total > 0 && <p className="mt-2 text-right text-sm text-[var(--color-on-surface-variant)]">มูลค่า {formatTHB(total * unitCost)}</p>}
    </Card>
  );
}
