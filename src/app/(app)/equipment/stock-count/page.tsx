"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, ClipboardCheck, ClipboardList, Plus, X } from "lucide-react";
import { BackLink } from "@/components/ui/BackLink";
import { Header } from "@/components/layout/Header";
import { PageContainer } from "@/components/layout/PageContainer";
import { RequireAccess } from "@/components/layout/RequireAccess";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Select, FormField } from "@/components/ui/Field";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { DraftBanner } from "@/components/stock/DraftBanner";
import { useStore, useActions } from "@/lib/store";
import { getStockLevel } from "@/lib/store/engine";
import { useCurrentUser } from "@/lib/auth/session";
import { toastError, toastSuccess } from "@/lib/toast";
import { useDraft } from "@/lib/utils/useDraft";
import { refreshAppData } from "@/lib/store/refresh";
import { useSaveGuard } from "@/lib/utils/saveGuard";
import { groupColorRows, groupEquipment, type EquipmentGroup } from "@/lib/utils/equipmentGroups";
import { equipmentLabel } from "@/lib/utils/equipmentLabel";
import type { Equipment, StockMovement } from "@/lib/types";

interface CountRow {
  item: Equipment;
  system: number;
  counted: number;
  touched: boolean;
  during: number; // ของที่เข้า/ออกหลังจากกรอกจำนวนนับ
  final: number; // ยอดที่จะตั้ง = นับได้ + เข้า/ออกหลังนับ
  diff: number;
}

function diffLabel(n: number) {
  return n > 0 ? `+${n}` : String(n);
}

// ตารางนับ สี × ไซซ์ ของอุปกรณ์หนึ่งกลุ่มชื่อ (ไม่มีสี = แถวเดียว ไม่มีไซซ์ = คอลัมน์เดียว) ช่องละหนึ่งตัวเลข ว่าง = ยังไม่นับ
function EquipmentCountGrid({ group, rows, onChange }: { group: EquipmentGroup; rows: CountRow[]; onChange: (id: string, raw: string) => void }) {
  const grid = groupColorRows(group.items);
  const byId = new Map(rows.map((r) => [r.item.id, r]));
  function nextOnEnter(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const inputs = Array.from(e.currentTarget.closest("table")?.querySelectorAll<HTMLInputElement>("input[data-count-cell]") ?? []);
    inputs[inputs.indexOf(e.currentTarget) + 1]?.focus();
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-max border-collapse text-sm">
        <thead>
          <tr className="bg-[var(--color-primary-container)] text-white">
            <th className="sticky left-0 z-10 w-28 bg-[var(--color-primary-container)] px-3 py-2 text-left font-medium">{grid.hasColors ? "สี" : " "}</th>
            {grid.sizes.map((sz) => (
              <th key={sz} className="w-20 px-1 py-2 text-center font-medium">{sz || "จำนวน"}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.colors.map((color) => (
            <tr key={color || "-"} className="border-b border-[var(--color-border)]">
              <td className="sticky left-0 z-10 whitespace-nowrap bg-white px-3 py-2 font-medium">{color || (grid.hasColors ? "ไม่ระบุสี" : "นับได้")}</td>
              {grid.sizes.map((sz) => {
                const item = grid.cell(color, sz);
                const r = item ? byId.get(item.id) : undefined;
                if (!item || !r) return <td key={sz} className="px-1 py-2 text-center text-[var(--color-on-surface-variant)]/40">–</td>;
                return (
                  <td key={sz} className={`px-1 py-1.5 text-center align-top ${r.touched && r.diff !== 0 ? "bg-[var(--color-warning-container)]" : ""}`}>
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      data-count-cell
                      aria-label={`นับ ${equipmentLabel(item)}`}
                      value={r.touched ? r.counted : ""}
                      placeholder="–"
                      onChange={(e) => onChange(item.id, e.target.value)}
                      onKeyDown={nextOnEnter}
                      className="h-9 w-16 rounded-lg border border-[var(--color-border)] bg-white px-1 text-center text-sm font-semibold focus:border-[var(--color-primary-container)] focus:outline-none"
                    />
                    <div className="mt-0.5 text-[10px] leading-tight text-[var(--color-on-surface-variant)]">ระบบ {r.system}</div>
                    {r.touched && r.diff !== 0 && <div className={`text-[11px] font-semibold leading-tight ${r.diff > 0 ? "text-[var(--color-success)]" : "text-[var(--color-danger)]"}`}>{diffLabel(r.diff)}</div>}
                    {r.touched && r.diff === 0 && <div className="text-[11px] leading-tight text-[var(--color-success)]">✓</div>}
                    {r.touched && r.during !== 0 && (
                      <div className="text-[10px] font-semibold leading-tight text-[var(--color-warning)]">เข้า/ออก {diffLabel(r.during)} → {r.final}</div>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EquipmentCountForm() {
  const state = useStore();
  const { adjustStock } = useActions();
  const user = useCurrentUser();
  const activeWarehouses = useMemo(() => Object.values(state.warehouses).filter((w) => w.active), [state.warehouses]);
  const [warehouseId, setWarehouseId] = useState(activeWarehouses[0]?.id ?? "");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [groupKeys, setGroupKeys] = useState<string[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [countedAt, setCountedAt] = useState<Record<string, string>>({});
  const [checking, setChecking] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const guard = useSaveGuard();
  const [summary, setSummary] = useState<{ adjusted: number; matched: number; uncounted: { label: string; qty: number }[] } | null>(null);

  const allGroups = useMemo(() => groupEquipment(Object.values(state.equipment).filter((e) => e.status === "active")), [state.equipment]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return allGroups.filter((g) => !groupKeys.includes(g.key) && g.name.toLowerCase().includes(q)).slice(0, 20);
  }, [query, allGroups, groupKeys]);

  function addGroup(key: string) {
    setGroupKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
    setQuery("");
    setOpen(false);
  }
  function addAllWithStock() {
    if (!warehouseId) return;
    const keys = allGroups.filter((g) => g.items.some((e) => getStockLevel(state.equipmentStock, e.id, warehouseId).qtyOnHand !== 0)).map((g) => g.key);
    setGroupKeys((prev) => [...prev, ...keys.filter((k) => !prev.includes(k))]);
  }
  function resetAll() {
    setGroupKeys([]);
    setCounts({});
    setCountedAt({});
  }
  function changeWarehouse(id: string) {
    setWarehouseId(id);
    setCounts({});
    setCountedAt({});
  }
  function removeGroup(key: string) {
    const ids = new Set(allGroups.find((g) => g.key === key)?.items.map((e) => e.id) ?? []);
    setGroupKeys((prev) => prev.filter((k) => k !== key));
    setCounts((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !ids.has(id))));
    setCountedAt((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !ids.has(id))));
  }
  function setCount(id: string, raw: string) {
    setCounts((prev) => {
      const next = { ...prev };
      if (raw === "") delete next[id];
      else next[id] = Math.max(0, Math.floor(Number(raw)) || 0);
      return next;
    });
    setCountedAt((prev) => {
      const next = { ...prev };
      if (raw === "") delete next[id];
      else next[id] = new Date().toISOString();
      return next;
    });
  }

  // ของที่เข้า/ออกของอุปกรณ์นี้ในคลังนี้ หลังเวลาที่กรอกจำนวนนับ (ไม่เอาจำนวนนับไปทับของที่ขยับไปแล้ว)
  function movedAfterCount(movements: Record<string, StockMovement>, id: string, atIso: string | undefined): number {
    if (!atIso || !warehouseId) return 0;
    const at = new Date(atIso).getTime();
    let sum = 0;
    for (const m of Object.values(movements)) {
      if (m.itemType !== "equipment" || m.itemId !== id) continue;
      if (m.warehouseToId !== warehouseId && m.warehouseFromId !== warehouseId) continue;
      if (new Date(m.createdAt).getTime() > at) sum += m.qtyChange;
    }
    return sum;
  }

  const groups = groupKeys
    .map((k) => allGroups.find((g) => g.key === k))
    .filter((g): g is EquipmentGroup => Boolean(g))
    .map((group) => {
      const rows: CountRow[] = group.items.map((item) => {
        const system = warehouseId ? getStockLevel(state.equipmentStock, item.id, warehouseId).qtyOnHand : 0;
        const touched = item.id in counts;
        const counted = counts[item.id] ?? 0;
        const during = touched ? movedAfterCount(state.movements, item.id, countedAt[item.id]) : 0;
        const final = touched ? Math.max(0, counted + during) : system;
        return { item, system, counted, touched, during, final, diff: final - system };
      });
      return { group, rows };
    });
  const allRows = groups.flatMap((g) => g.rows);
  const touchedRows = allRows.filter((r) => r.touched);
  const diffRows = touchedRows.filter((r) => r.diff !== 0);
  const movedRows = touchedRows.filter((r) => r.during !== 0);
  const uncountedRows = allRows.filter((r) => !r.touched);
  const totalSystem = touchedRows.reduce((s, r) => s + r.system, 0);
  const totalCounted = touchedRows.reduce((s, r) => s + r.counted, 0);
  const totalDiff = touchedRows.reduce((s, r) => s + r.diff, 0);

  function markAsZero(rows: CountRow[]) {
    const fresh = rows.filter((r) => !r.touched);
    const at = new Date().toISOString();
    setCounts((prev) => ({ ...prev, ...Object.fromEntries(fresh.map((r) => [r.item.id, 0])) }));
    setCountedAt((prev) => ({ ...prev, ...Object.fromEntries(fresh.map((r) => [r.item.id, at])) }));
  }

  const draftValue = useMemo(() => ({ warehouseId, groupKeys, counts, countedAt }), [warehouseId, groupKeys, counts, countedAt]);
  const draft = useDraft({
    key: user ? `issa-draft:equipment-count:${user.id}` : null,
    value: draftValue,
    hasContent: groupKeys.length > 0 && Object.keys(counts).length > 0,
    onRestore: (v) => {
      if (v.warehouseId && activeWarehouses.some((w) => w.id === v.warehouseId)) setWarehouseId(v.warehouseId);
      setGroupKeys((v.groupKeys ?? []).filter((k) => allGroups.some((g) => g.key === k)));
      setCounts(Object.fromEntries(Object.entries(v.counts ?? {}).filter(([id]) => state.equipment[id])));
      setCountedAt(v.countedAt ?? {});
    },
  });

  async function openConfirm() {
    setChecking(true);
    try {
      await refreshAppData();
    } finally {
      setChecking(false);
    }
    setConfirmOpen(true);
  }

  function handleSave() {
    if (!user || !warehouseId || touchedRows.length === 0) return;
    guard.run(save);
  }

  function save(): "keep" | "release" {
    if (!user || !warehouseId) return "release";
    try {
      const summaryNow = {
        adjusted: diffRows.length,
        matched: touchedRows.length - diffRows.length,
        uncounted: uncountedRows.filter((r) => r.system > 0).map((r) => ({ label: equipmentLabel(r.item), qty: r.system })),
      };
      for (const row of touchedRows) {
        const live = getStockLevel(useStore.getState().equipmentStock, row.item.id, warehouseId).qtyOnHand;
        const during = movedAfterCount(useStore.getState().movements, row.item.id, countedAt[row.item.id]);
        const finalQty = Math.max(0, row.counted + during);
        const moved = during !== 0 ? ` (นับได้ ${row.counted} ${during > 0 ? "+" : "−"} เข้า/ออกหลังนับ ${Math.abs(during)})` : "";
        adjustStock({
          itemType: "equipment",
          itemId: row.item.id,
          warehouseId,
          newQty: finalQty,
          reason: (finalQty === live ? `นับสต็อกอุปกรณ์ (ตรงกับระบบ) — ${equipmentLabel(row.item)}` : `นับสต็อกอุปกรณ์ — ${equipmentLabel(row.item)}`) + moved,
          actorId: user.id,
          actorName: user.name,
        });
      }
      draft.clear();
      toastSuccess(`บันทึกผลการนับแล้ว: ปรับยอด ${diffRows.length} รายการ, ยืนยันยอดที่ตรง ${touchedRows.length - diffRows.length} รายการ`);
      setConfirmOpen(false);
      setSummary(summaryNow);
      setCounts({});
      setCountedAt({});
      return "release";
    } catch (e) {
      toastError(e instanceof Error ? e.message : "เกิดข้อผิดพลาด");
      return "release";
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {draft.draft && (
        <DraftBanner savedAt={draft.draft.savedAt} summary={`${Object.keys(draft.draft.value.counts ?? {}).length} รายการ`} onRestore={draft.restore} onDiscard={draft.discard} />
      )}
      <Card>
        <CardHeader>
          <CardTitle>เริ่มนับสต็อกอุปกรณ์</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3 sm:gap-4">
          <FormField label="คลังที่นับ" required>
            <Select value={warehouseId} onChange={(e) => changeWarehouse(e.target.value)}>
              <option value="">เลือกคลัง</option>
              {activeWarehouses.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </Select>
          </FormField>
          <FormField label="เพิ่มอุปกรณ์ที่จะนับ" required hint="นับพร้อมกันได้หลายรายการ">
            <div className="relative">
              <Input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setOpen(true);
                }}
                onFocus={() => setOpen(true)}
                placeholder="พิมพ์ชื่ออุปกรณ์..."
              />
              {open && results.length > 0 && (
                <div className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-[var(--color-border)] bg-white py-1 shadow-[var(--shadow-micro)]">
                  {results.map((g) => (
                    <button key={g.key} type="button" onClick={() => addGroup(g.key)} className="block w-full px-4 py-2 text-left text-sm hover:bg-[var(--color-surface-container)]">
                      {g.name}
                    </button>
                  ))}
                </div>
              )}
              {open && query.trim() && results.length === 0 && (
                <div className="absolute z-30 mt-1 w-full rounded-xl border border-[var(--color-border)] bg-white px-4 py-3 text-sm text-[var(--color-on-surface-variant)] shadow-[var(--shadow-micro)]">
                  ไม่พบอุปกรณ์ที่ตรงกับคำค้นหา (หรือเพิ่มเข้ารอบแล้ว)
                </div>
              )}
            </div>
          </FormField>
          <div className="col-span-2 flex flex-wrap items-center gap-2">
            {groupKeys.map((k) => (
              <span key={k} className="flex items-center gap-1 rounded-lg bg-[var(--color-surface-container)] px-2 py-1 text-xs font-medium">
                {allGroups.find((g) => g.key === k)?.name ?? "?"}
                <button type="button" onClick={() => removeGroup(k)} aria-label={`เอา ${allGroups.find((g) => g.key === k)?.name ?? ""} ออกจากรอบนับ`}>
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            <Button type="button" size="sm" variant="ghost" onClick={addAllWithStock} disabled={!warehouseId}>
              <Plus className="h-3.5 w-3.5" /> เพิ่มทุกอย่างที่มีสต็อกในคลังนี้
            </Button>
            {groupKeys.length > 0 && (
              <Button type="button" size="sm" variant="ghost" onClick={resetAll}>
                ล้างรอบนับ
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {groupKeys.length === 0 && (
        <Card>
          <CardContent>
            <EmptyState icon={<ClipboardList className="h-10 w-10" />} title="เพิ่มอุปกรณ์ที่จะนับก่อน" description="พิมพ์ชื่ออุปกรณ์แล้วเลือกจากรายการด้านบน หรือกด “เพิ่มทุกอย่างที่มีสต็อกในคลังนี้”" />
          </CardContent>
        </Card>
      )}

      {groups.length > 0 && warehouseId && (
        <Card>
          <CardHeader>
            <CardTitle>รอบนับนี้ {groups.length} รายการ</CardTitle>
            <p className="mt-1 text-sm text-[var(--color-on-surface-variant)]">นับแล้ว {touchedRows.length} จาก {allRows.length} ช่อง</p>
            {touchedRows.length > 0 && (
              <p className="mt-1 text-sm">
                รวมที่นับแล้ว — ในระบบ <span className="font-semibold">{totalSystem}</span> · นับได้จริง <span className="font-semibold">{totalCounted}</span> · ผลต่าง{" "}
                <span className={`font-semibold ${totalDiff === 0 ? "" : totalDiff > 0 ? "text-[var(--color-success)]" : "text-[var(--color-danger)]"}`}>{diffLabel(totalDiff)}</span>
              </p>
            )}
          </CardHeader>
          <CardContent className="pt-0">
            {movedRows.length > 0 && (
              <div role="alert" className="mb-3 rounded-xl border border-[var(--color-warning)] bg-[var(--color-warning-container)] p-3 text-sm">
                หลังจากที่นับ มีของเข้า/ออก {movedRows.length} ช่อง ระบบรวมให้เองตอนบันทึก (ยอดที่ตั้ง = นับได้ + เข้า/ออกหลังนับ)
              </div>
            )}
            {uncountedRows.length > 0 && touchedRows.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
                <span className="text-[var(--color-on-surface-variant)]">ยังไม่ได้นับ {uncountedRows.length} ช่อง (ถ้าไม่นับ ยอดเดิมไม่เปลี่ยน)</span>
                <Button size="sm" variant="ghost" onClick={() => markAsZero(allRows)}>ตั้งช่องที่ยังไม่นับเป็น 0</Button>
              </div>
            )}
            <div className="flex flex-col gap-6">
              {groups.map(({ group, rows }) => (
                <section key={group.key} aria-label={group.name}>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] pb-1.5">
                    <h3 className="text-base font-semibold">
                      {group.name} <span className="text-xs font-normal text-[var(--color-on-surface-variant)]">หน่วย: {group.primary.unit} · นับแล้ว {rows.filter((r) => r.touched).length}/{rows.length}</span>
                    </h3>
                    {rows.some((r) => !r.touched) && rows.some((r) => r.touched) && (
                      <Button size="sm" variant="ghost" onClick={() => markAsZero(rows)}>ตั้งที่ยังไม่นับเป็น 0</Button>
                    )}
                  </div>
                  <EquipmentCountGrid group={group} rows={rows} onChange={setCount} />
                </section>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {groupKeys.length > 0 && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {touchedRows.length === 0 && <p role="status" className="text-sm text-[var(--color-on-surface-variant)]">ยังไม่ได้นับช่องไหนเลย กรอกจำนวนที่นับได้ก่อน</p>}
          <Button onClick={() => void openConfirm()} disabled={touchedRows.length === 0} loading={checking}>
            <ClipboardCheck className="h-4 w-4" /> บันทึกผลการนับ ({touchedRows.length})
          </Button>
        </div>
      )}

      <Dialog
        open={summary !== null}
        onClose={() => setSummary(null)}
        title="สรุปผลการนับอุปกรณ์"
        footer={<Button onClick={() => setSummary(null)}>ปิด</Button>}
      >
        {summary && (
          <div className="flex flex-col gap-3 text-sm">
            <p>✓ ปรับยอดตามที่นับ <span className="font-semibold">{summary.adjusted}</span> ช่อง</p>
            <p>✓ นับแล้วตรงกับระบบอยู่แล้ว <span className="font-semibold">{summary.matched}</span> ช่อง</p>
            {summary.uncounted.length === 0 ? (
              <p className="rounded-xl bg-[var(--color-success-container)] px-3 py-2 font-medium text-[var(--color-success)]">ทุกช่องที่มีสต็อกถูกนับครบในรอบนี้</p>
            ) : (
              <div className="rounded-xl bg-[var(--color-warning-container)] px-3 py-2">
                <p className="font-semibold text-[var(--color-warning)]">⚠ มี {summary.uncounted.length} ช่องที่ไม่ได้นับแต่ยังมีสต็อกในระบบ (ยังเป็นยอดเดิม)</p>
                <ul className="mt-2 max-h-48 list-inside list-disc overflow-y-auto text-xs">
                  {summary.uncounted.map((u) => (
                    <li key={u.label}>{u.label} — ระบบ {u.qty}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Dialog>

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="ยืนยันการปรับสต็อกอุปกรณ์"
        description={`${groups.length} รายการ — คลัง ${state.warehouses[warehouseId]?.name ?? ""}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>ยกเลิก</Button>
            <Button onClick={handleSave} loading={guard.locked}>ยืนยันบันทึก</Button>
          </>
        }
      >
        <p className="mb-3 text-sm text-[var(--color-on-surface-variant)]">
          ระบบจะตั้งสต็อกของแต่ละช่องที่นับ <span className="font-semibold text-[var(--color-on-surface)]">ให้เท่ากับจำนวนที่นับได้ รวมของที่เข้า/ออกหลังนับ</span> และบันทึกประวัติทุกช่องที่นับ ช่องที่ไม่ได้นับไม่ถูกแตะ
        </p>
        <p className="mb-3 text-sm">ปรับยอด <span className="font-semibold">{diffRows.length}</span> ช่อง · ตรงกับระบบ <span className="font-semibold">{touchedRows.length - diffRows.length}</span> ช่อง</p>
        <Table>
          <Thead>
            <Tr><Th>รายการ</Th><Th>ในระบบ</Th><Th>นับได้</Th><Th>หลังนับเข้า/ออก</Th><Th>ยอดหลังปรับ</Th><Th>ผลต่าง</Th></Tr>
          </Thead>
          <Tbody>
            {diffRows.map((r) => (
              <Tr key={r.item.id}>
                <Td>{equipmentLabel(r.item)}</Td>
                <Td>{r.system}</Td>
                <Td className="font-semibold">{r.counted}</Td>
                <Td>{r.during !== 0 ? diffLabel(r.during) : "-"}</Td>
                <Td className="font-semibold">{r.final}</Td>
                <Td className={r.diff > 0 ? "text-[var(--color-success)]" : "text-[var(--color-danger)]"}>{diffLabel(r.diff)}</Td>
              </Tr>
            ))}
          </Tbody>
        </Table>
      </Dialog>
    </div>
  );
}

export default function EquipmentStockCountPage() {
  return (
    <>
      <Header
        title="นับสต็อกอุปกรณ์"
        description="เลือกอุปกรณ์ที่จะนับ กรอกจำนวนที่นับได้จริงเป็นตาราง สี × ไซซ์ แล้วระบบเทียบกับสต็อกและปรับยอดให้ตรง"
        actions={
          <BackLink href="/equipment/stock-overview" className="flex items-center gap-1.5 text-sm text-[var(--color-on-surface-variant)] hover:text-[var(--color-on-surface)]">
            <ArrowLeft className="h-4 w-4" /> กลับ
          </BackLink>
        }
      />
      <PageContainer className="max-w-5xl">
        <RequireAccess perm="stock.adjust">
          <EquipmentCountForm />
        </RequireAccess>
      </PageContainer>
    </>
  );
}
