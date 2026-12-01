"use client";

import { useMemo } from "react";
import { Trash2 } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { useStore } from "@/lib/store";
import { sortColors } from "@/lib/utils/colorOrder";
import { compareSizes } from "@/lib/utils/sizes";
import { formatNumber, formatTHB } from "@/lib/utils/money";

export interface GridLine {
  key: string;
  variantId: string;
  qty: number;
  unitCost: number;
}

// ตารางกรอกจำนวนรับเข้าของสินค้าหนึ่งรุ่น: แถว = สี คอลัมน์ = ไซซ์ ช่องละหนึ่งตัวเลข (ว่าง = ไม่รับสี/ไซซ์นั้น) กด Enter ไปช่องถัดไป
// ราคาต่อหน่วยตั้งต่อรุ่น (ใช้กับทุกช่องที่กรอก) รายการที่ไม่อยู่ในตาราง (ตัวเลือกมีตำหนิ/ปิดใช้งาน) แสดงเป็นแถวแยกด้านล่าง
export function ProductQtyGrid({
  productId,
  lines,
  onQty,
  onCost,
  onRemoveProduct,
  onRemoveLine,
  wipBefore,
}: {
  productId: string;
  lines: GridLine[]; // เฉพาะรายการของรุ่นนี้
  onQty: (variantId: string, qty: number | undefined) => void;
  onCost: (cost: number) => void;
  onRemoveProduct: () => void;
  onRemoveLine: (variantId: string) => void;
  wipBefore?: (variantId: string) => number; // โหมดรับจากโรงงาน BC: ยอดยังไม่เย็บของช่องนั้น
}) {
  const product = useStore((s) => s.products[productId]);
  const variants = useStore((s) => s.variants);

  const { colors, sizes, cell, extra } = useMemo(() => {
    const own = Object.values(variants).filter((v) => v.productId === productId && v.active && !v.isDefective);
    const colorList = sortColors(Array.from(new Set(own.map((v) => v.color))), product);
    const sizeList = Array.from(new Set(own.map((v) => v.size))).sort(compareSizes);
    const byKey = new Map(own.map((v) => [`${v.color}|${v.size}`, v]));
    const inGrid = new Set(own.map((v) => v.id));
    return {
      colors: colorList,
      sizes: sizeList,
      cell: (color: string, size: string) => byKey.get(`${color}|${size}`),
      extra: lines.filter((l) => !inGrid.has(l.variantId)),
    };
  }, [variants, productId, product, lines]);

  if (!product) return null;
  const qtyOf = new Map(lines.map((l) => [l.variantId, l.qty]));
  const q = (variantId: string) => qtyOf.get(variantId) ?? 0;
  const total = lines.reduce((t, l) => t + (l.qty || 0), 0);
  const cost = lines[0]?.unitCost ?? 0;

  function nextOnEnter(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const inputs = Array.from(e.currentTarget.closest("table")?.querySelectorAll<HTMLInputElement>("input[data-receive-cell]") ?? []);
    inputs[inputs.indexOf(e.currentTarget) + 1]?.focus();
  }

  const rowTotal = (color: string) => sizes.reduce((t, s) => t + q(cell(color, s)?.id ?? ""), 0);
  const colTotal = (size: string) => colors.reduce((t, c) => t + q(cell(c, size)?.id ?? ""), 0);

  return (
    <Card className="p-4" aria-label={product.sellingName}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold">
          {product.sellingName}
          {product.shape && <span className="ml-2 text-xs font-normal text-[var(--color-on-surface-variant)]">{product.shape}</span>}
        </h3>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            ราคาต่อหน่วย
            <input
              type="number"
              min={0}
              aria-label={`ราคาต่อหน่วย ${product.sellingName}`}
              value={cost}
              onChange={(e) => onCost(Math.max(0, Number(e.target.value) || 0))}
              className="h-9 w-24 rounded-lg border border-[var(--color-border)] bg-white px-2 text-right text-sm"
            />
          </label>
          <button type="button" onClick={onRemoveProduct} className="text-[var(--color-danger)]" aria-label={`เอา ${product.sellingName} ออก`}>
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-max border-collapse text-sm">
          <thead>
            <tr className="bg-[var(--color-primary-container)] text-white">
              <th className="sticky left-0 z-10 w-24 bg-[var(--color-primary-container)] px-3 py-2 text-left font-medium">สี</th>
              {sizes.map((s) => (
                <th key={s} className="w-16 px-1 py-2 text-center font-medium">
                  {s}
                </th>
              ))}
              <th className="w-16 bg-[var(--color-primary)] px-2 py-2 text-center font-medium">รวม</th>
            </tr>
          </thead>
          <tbody>
            {colors.map((color) => (
              <tr key={color} className="border-b border-[var(--color-border)]">
                <td className="sticky left-0 z-10 whitespace-nowrap bg-white px-3 py-1.5 font-medium">{color}</td>
                {sizes.map((size) => {
                  const v = cell(color, size);
                  if (!v) return <td key={size} className="px-1 py-1.5 text-center text-[var(--color-on-surface-variant)]/40">–</td>;
                  const qty = q(v.id);
                  const before = wipBefore?.(v.id);
                  const over = before !== undefined && qty > before;
                  return (
                    <td key={size} className="px-1 py-1.5 text-center">
                      <input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        data-receive-cell
                        aria-label={`รับ ${product.sellingName} ${color} ${size}`}
                        value={qty > 0 ? qty : ""}
                        placeholder="–"
                        onChange={(ev) => {
                          const raw = ev.target.value;
                          onQty(v.id, raw === "" ? undefined : Math.max(0, Math.floor(Number(raw)) || 0));
                        }}
                        onKeyDown={nextOnEnter}
                        className={`h-9 w-14 rounded-lg border bg-white px-1 text-center text-sm font-semibold focus:outline-none ${over ? "border-[var(--color-danger)] text-[var(--color-danger)]" : "border-[var(--color-border)] focus:border-[var(--color-primary-container)]"}`}
                      />
                      {before !== undefined && <div className={`text-[10px] leading-tight ${over ? "font-semibold text-[var(--color-danger)]" : "text-[var(--color-on-surface-variant)]"}`}>ค้าง {formatNumber(before)}</div>}
                    </td>
                  );
                })}
                <td className="bg-[var(--color-surface-container)] px-2 py-1.5 text-center font-semibold">{rowTotal(color) > 0 ? formatNumber(rowTotal(color)) : "–"}</td>
              </tr>
            ))}
            <tr className="bg-[var(--color-surface-container)] font-semibold">
              <td className="sticky left-0 z-10 bg-[var(--color-surface-container)] px-3 py-2">รวม</td>
              {sizes.map((s) => (
                <td key={s} className="px-1 py-2 text-center">
                  {colTotal(s) > 0 ? formatNumber(colTotal(s)) : "–"}
                </td>
              ))}
              <td className="px-2 py-2 text-center">{formatNumber(total - extra.reduce((t, l) => t + (l.qty || 0), 0))}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {extra.length > 0 && (
        <div className="mt-3 flex flex-col gap-1.5 rounded-lg border border-[var(--color-border)] p-2 text-sm">
          <p className="text-xs font-medium text-[var(--color-on-surface-variant)]">รายการอื่นของรุ่นนี้ (ไม่อยู่ในตาราง เช่น ตัวเลือกมีตำหนิ)</p>
          {extra.map((l) => {
            const v = variants[l.variantId];
            return (
              <div key={l.key} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate">
                  {v?.color} / {v?.size} · {v?.sku}
                  {v?.isDefective ? " (ตำหนิ)" : ""}
                </span>
                <span className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    aria-label={`จำนวน ${v?.sku}`}
                    value={l.qty}
                    onChange={(e) => onQty(l.variantId, e.target.value === "" ? undefined : Math.max(0, Math.floor(Number(e.target.value)) || 0))}
                    className="h-8 w-16 rounded-lg border border-[var(--color-border)] bg-white px-1 text-center text-sm"
                  />
                  <button type="button" onClick={() => onRemoveLine(l.variantId)} className="text-[var(--color-danger)]" aria-label={`ลบ ${v?.sku}`}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </span>
              </div>
            );
          })}
        </div>
      )}

      {wipBefore && (
        <div className="mt-2 flex flex-col gap-0.5 text-xs text-[var(--color-danger)]">
          {lines
            .filter((l) => (wipBefore(l.variantId) ?? 0) - (l.qty || 0) < 0)
            .map((l) => {
              const v = variants[l.variantId];
              const before = wipBefore(l.variantId) ?? 0;
              return (
                <p key={l.key} className="font-semibold">
                  {v?.color} / {v?.size}: ยังไม่เย็บ {formatNumber(before)} → {formatNumber(before - (l.qty || 0))} (ติดลบ)
                </p>
              );
            })}
        </div>
      )}

      <p className="mt-2 text-right text-sm text-[var(--color-on-surface-variant)]">
        {formatNumber(total)} ชิ้น · มูลค่า {formatTHB(lines.reduce((t, l) => t + (l.qty || 0) * (l.unitCost || 0), 0))}
      </p>
    </Card>
  );
}
