"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PackageSearch, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Header } from "@/components/layout/Header";
import { PageContainer } from "@/components/layout/PageContainer";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Select, FormField } from "@/components/ui/Field";
import { Dialog, ConfirmDialog } from "@/components/ui/Dialog";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { EmptyState } from "@/components/ui/EmptyState";
import { useCan, useCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/client";
import { deleteResaleProduct, loadResaleProducts, saveResaleProduct, type ResaleInput } from "@/lib/supabase/resaleProducts";
import { toastError, toastSuccess } from "@/lib/toast";
import { RESALE_BRANDS, conservativeProfit, filterResale, formatRange, sellRange, type ResaleBrandKey, type ResaleProduct } from "@/lib/utils/resaleProducts";

type SortKey = "name" | "buy" | "profit";

const toNum = (s: string): number | null => {
  const t = s.trim().replace(/,/g, "");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const toStr = (n: number | null) => (n === null ? "" : String(n));

function ProfitCell({ p }: { p: ResaleProduct }) {
  const v = conservativeProfit(p);
  if (v === null) return <span className="text-[var(--color-on-surface-variant)]">-</span>;
  return <span className={v < 0 ? "font-semibold text-[var(--color-danger)]" : "font-semibold text-[var(--color-success)]"}>{v.toLocaleString("en-US")}</span>;
}

export default function ResalePage() {
  const canWrite = useCan("product.write");
  const user = useCurrentUser();
  const [items, setItems] = useState<ResaleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [brand, setBrand] = useState<ResaleBrandKey | "">("");
  const [sort, setSort] = useState<SortKey>("name");
  const [editing, setEditing] = useState<ResaleProduct | "new" | null>(null);
  const [deleting, setDeleting] = useState<ResaleProduct | null>(null);

  // เริ่มที่ loading = true อยู่แล้ว โหลดซ้ำหลังบันทึกไม่ต้องกลับไปหน้าโหลด (ตารางเดิมค้างไว้จนข้อมูลใหม่มา)
  const reload = useCallback(async () => {
    try {
      setItems(await loadResaleProducts(createClient()));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "โหลดข้อมูลไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดตอนเปิดหน้า
    void reload();
  }, [reload]);

  const rows = useMemo(() => {
    const list = filterResale(items, { search, brand });
    const buy = (p: ResaleProduct) => p.buyMax ?? p.buyMin ?? -1;
    if (sort === "buy") return [...list].sort((a, b) => buy(b) - buy(a));
    if (sort === "profit") return [...list].sort((a, b) => (conservativeProfit(a) ?? Infinity) - (conservativeProfit(b) ?? Infinity));
    return [...list].sort((a, b) => a.name.localeCompare(b.name, "en"));
  }, [items, search, brand, sort]);

  async function onSave(input: ResaleInput) {
    try {
      await saveResaleProduct(createClient(), input, user?.name ?? "");
      toastSuccess("บันทึกสินค้ารับมาขายแล้ว");
      setEditing(null);
      await reload();
    } catch (e) {
      toastError(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ");
    }
  }

  async function onDelete() {
    if (!deleting) return;
    try {
      await deleteResaleProduct(createClient(), deleting.id);
      toastSuccess("ลบสินค้าแล้ว");
      setDeleting(null);
      await reload();
    } catch (e) {
      toastError(e instanceof Error ? e.message : "ลบไม่สำเร็จ");
    }
  }

  return (
    <>
      <Header
        title="สินค้ารับมาขาย"
        description="สินค้าที่ซื้อมาขายต่อ (ไม่ได้ผลิตเอง) พร้อมราคาซื้อและราคาขายแยกแบรนด์ ยังไม่ตัดสต็อก"
      />
      <PageContainer>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-on-surface-variant)]" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหาชื่อสินค้า..." aria-label="ค้นหาชื่อสินค้า" className="w-64 pl-9" />
          </div>
          <Select value={brand} onChange={(e) => setBrand(e.target.value as ResaleBrandKey | "")} aria-label="แบรนด์ที่ขาย" className="w-52">
            <option value="">ทุกแบรนด์</option>
            {RESALE_BRANDS.map((b) => (
              <option key={b.key} value={b.key}>
                ขายที่ {b.label}
              </option>
            ))}
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="เรียงตาม" className="w-56">
            <option value="name">เรียงตามชื่อ</option>
            <option value="buy">ราคาซื้อสูงสุดก่อน</option>
            <option value="profit">กำไรน้อยสุดก่อน</option>
          </Select>
          <span className="text-sm text-[var(--color-on-surface-variant)]">{rows.length.toLocaleString("en-US")} รายการ</span>
          {canWrite && (
            <Button className="ml-auto" onClick={() => setEditing("new")}>
              <Plus className="h-4 w-4" /> เพิ่มสินค้า
            </Button>
          )}
        </div>

        {error && (
          <p role="alert" className="rounded-xl bg-[var(--color-danger-container)] px-4 py-3 text-sm text-[var(--color-danger)]">
            {error}
          </p>
        )}

        <Card>
          {loading ? (
            <p className="p-8 text-center text-sm text-[var(--color-on-surface-variant)]">กำลังโหลด...</p>
          ) : rows.length === 0 ? (
            <div className="p-8">
              <EmptyState icon={<PackageSearch className="h-10 w-10" />} title="ไม่พบสินค้าที่ตรงกับเงื่อนไข" />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <Thead>
                  <Tr>
                    <Th>ชื่อสินค้า</Th>
                    <Th className="text-right">ราคาซื้อ (บาท)</Th>
                    {RESALE_BRANDS.map((b) => (
                      <Th key={b.key} className="text-right">
                        ขาย {b.label}
                      </Th>
                    ))}
                    <Th className="text-right" title="ราคาขายต่ำสุดที่ตั้งไว้ ลบราคาซื้อสูงสุด">
                      กำไร/ชิ้น (ประมาณ)
                    </Th>
                    {canWrite && <Th></Th>}
                  </Tr>
                </Thead>
                <Tbody>
                  {rows.map((p) => (
                    <Tr key={p.id}>
                      <Td className="font-medium">{p.name}</Td>
                      <Td className="text-right">
                        {formatRange(p.buyMin, p.buyMax)}
                        {p.buyUnit ? <span className="text-xs text-[var(--color-on-surface-variant)]"> / {p.buyUnit}</span> : null}
                      </Td>
                      {RESALE_BRANDS.map((b) => {
                        const [lo, hi] = sellRange(p, b.key);
                        return (
                          <Td key={b.key} className="text-right">
                            {formatRange(lo, hi)}
                          </Td>
                        );
                      })}
                      <Td className="text-right">
                        <ProfitCell p={p} />
                      </Td>
                      {canWrite && (
                        <Td className="text-right">
                          <button type="button" onClick={() => setEditing(p)} aria-label={`แก้ไข ${p.name}`} className="rounded-lg p-1.5 text-[var(--color-on-surface-variant)] hover:bg-[var(--color-surface-container)]">
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => setDeleting(p)} aria-label={`ลบ ${p.name}`} className="rounded-lg p-1.5 text-[var(--color-danger)] hover:bg-[var(--color-surface-container)]">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </Td>
                      )}
                    </Tr>
                  ))}
                </Tbody>
              </Table>
            </div>
          )}
        </Card>
        <p className="px-1 text-xs text-[var(--color-on-surface-variant)]">ราคาเป็นช่วง (ต่ำสุด – สูงสุด) เพราะซื้อ/ตั้งขายหลายรอบราคาไม่เท่ากัน กำไรประมาณคิดแบบระวัง: ราคาขายต่ำสุด − ราคาซื้อสูงสุด</p>
      </PageContainer>

      {editing && <ResaleDialog key={editing === "new" ? "new" : editing.id} product={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSave={onSave} />}
      <ConfirmDialog open={Boolean(deleting)} onClose={() => setDeleting(null)} onConfirm={onDelete} title="ลบสินค้ารับมาขาย" description={deleting ? `ลบ "${deleting.name}" ออกจากรายการ? (ไม่กระทบสต็อก)` : undefined} confirmLabel="ลบ" danger />
    </>
  );
}

function PriceRange({ label, min, max, setMin, setMax }: { label: string; min: string; max: string; setMin: (v: string) => void; setMax: (v: string) => void }) {
  return (
    <FormField label={label}>
      <div className="flex items-center gap-2">
        <Input inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} placeholder="ต่ำสุด" aria-label={`${label} ต่ำสุด`} />
        <span className="text-[var(--color-on-surface-variant)]">–</span>
        <Input inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} placeholder="สูงสุด" aria-label={`${label} สูงสุด`} />
      </div>
    </FormField>
  );
}

function ResaleDialog({ product, onClose, onSave }: { product: ResaleProduct | null; onClose: () => void; onSave: (p: ResaleInput) => Promise<void> }) {
  const [name, setName] = useState(product?.name ?? "");
  const [buyMin, setBuyMin] = useState(toStr(product?.buyMin ?? null));
  const [buyMax, setBuyMax] = useState(toStr(product?.buyMax ?? null));
  const [buyUnit, setBuyUnit] = useState(product?.buyUnit ?? "");
  const [aw, setAw] = useState<[string, string]>([toStr(product?.sellActivewearMin ?? null), toStr(product?.sellActivewearMax ?? null)]);
  const [ap, setAp] = useState<[string, string]>([toStr(product?.sellApparelMin ?? null), toStr(product?.sellApparelMax ?? null)]);
  const [fs, setFs] = useState<[string, string]>([toStr(product?.sellFasonafMin ?? null), toStr(product?.sellFasonafMax ?? null)]);
  const [note, setNote] = useState(product?.note ?? "");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  // ช่องเดียวที่กรอก = ใช้เป็นทั้งต่ำสุดและสูงสุด
  const pair = (a: string, b: string): [number | null, number | null] => {
    const lo = toNum(a);
    const hi = toNum(b);
    const l = lo ?? hi;
    const h = hi ?? lo;
    return l !== null && h !== null && l > h ? [h, l] : [l, h];
  };

  async function submit() {
    if (!name.trim()) return setErr("กรุณากรอกชื่อสินค้า");
    const buy = pair(buyMin, buyMax);
    const a = pair(aw[0], aw[1]);
    const p = pair(ap[0], ap[1]);
    const f = pair(fs[0], fs[1]);
    setSaving(true);
    await onSave({
      id: product?.id,
      name,
      buyMin: buy[0],
      buyMax: buy[1],
      buyUnit: buyUnit.trim() || null,
      sellActivewearMin: a[0],
      sellActivewearMax: a[1],
      sellApparelMin: p[0],
      sellApparelMax: p[1],
      sellFasonafMin: f[0],
      sellFasonafMax: f[1],
      note: note.trim() || null,
    });
    setSaving(false);
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={product ? "แก้ไขสินค้ารับมาขาย" : "เพิ่มสินค้ารับมาขาย"}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button onClick={submit} loading={saving}>
            บันทึก
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="ชื่อสินค้า" required error={err} className="sm:col-span-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} aria-label="ชื่อสินค้า" />
        </FormField>
        <PriceRange label="ราคาซื้อ (บาท)" min={buyMin} max={buyMax} setMin={setBuyMin} setMax={setBuyMax} />
        <FormField label="หน่วยราคาซื้อ" hint='เช่น "ชุด" ถ้าราคาซื้อเป็นราคาต่อชุด ว่าง = ต่อชิ้น'>
          <Input value={buyUnit} onChange={(e) => setBuyUnit(e.target.value)} />
        </FormField>
        <PriceRange label="ขาย ISSA Activewear" min={aw[0]} max={aw[1]} setMin={(v) => setAw([v, aw[1]])} setMax={(v) => setAw([aw[0], v])} />
        <PriceRange label="ขาย ISSA Apparel" min={ap[0]} max={ap[1]} setMin={(v) => setAp([v, ap[1]])} setMax={(v) => setAp([ap[0], v])} />
        <PriceRange label="ขาย Fasonaf" min={fs[0]} max={fs[1]} setMin={(v) => setFs([v, fs[1]])} setMax={(v) => setFs([fs[0], v])} />
        <FormField label="หมายเหตุ" className="sm:col-span-2">
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </FormField>
      </div>
    </Dialog>
  );
}
