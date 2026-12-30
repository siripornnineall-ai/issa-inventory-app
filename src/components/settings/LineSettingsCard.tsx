"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input, FormField } from "@/components/ui/Field";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { createClient } from "@/lib/supabase/client";
import { toastError, toastSuccess } from "@/lib/toast";

interface LineStatus {
  token: boolean;
  secret: boolean;
  to: boolean;
}

const WEBHOOK_URL = `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}/functions/v1/cut-alert-line`;

// ตั้งค่าแจ้งเตือน "ต้องตัดเพิ่ม" เข้า LINE: ค่าที่กรอกเก็บใน Vault ของฐานข้อมูล อ่านกลับมาดูไม่ได้ (เห็นแค่ตั้งแล้ว/ยังไม่ตั้ง)
// ช่องว่าง = ไม่เปลี่ยนค่าเดิม เฉพาะผู้ดูแลระบบ (สิทธิ์ settings.write ตรวจที่ฐานข้อมูลด้วย)
export function LineSettingsCard() {
  const [status, setStatus] = useState<LineStatus | null | undefined>(undefined);
  const [token, setToken] = useState("");
  const [secret, setSecret] = useState("");
  const [to, setTo] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await createClient().rpc("line_settings_status");
    return error ? null : (data as LineStatus);
  }, []);

  useEffect(() => {
    let off = false;
    load().then((s) => {
      if (!off) setStatus(s);
    });
    return () => {
      off = true;
    };
  }, [load]);

  const save = async () => {
    if (!token.trim() && !secret.trim() && !to.trim()) return toastError("ยังไม่ได้กรอกค่าใหม่");
    setSaving(true);
    const { error } = await createClient().rpc("set_line_settings", { p_token: token, p_secret: secret, p_to: to });
    setSaving(false);
    if (error) return toastError(`บันทึกไม่สำเร็จ: ${error.message}`);
    setToken("");
    setSecret("");
    setTo("");
    setStatus(await load());
    toastSuccess("บันทึกค่า LINE แล้ว");
  };

  const clear = async () => {
    setConfirmClear(false);
    const { error } = await createClient().rpc("clear_line_settings");
    if (error) return toastError(`ล้างไม่สำเร็จ: ${error.message}`);
    setStatus(await load());
    toastSuccess("ล้างค่า LINE แล้ว ระบบจะไม่ส่งแจ้งเตือนจนกว่าจะตั้งค่าใหม่");
  };

  const badge = (ok: boolean | undefined) => (ok === undefined ? null : <Badge tone={ok ? "success" : "neutral"}>{ok ? "ตั้งค่าแล้ว" : "ยังไม่ตั้ง"}</Badge>);

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>แจ้งเตือน LINE</CardTitle>
          <p className="mt-1 text-sm text-[var(--color-on-surface-variant)]">ส่งสรุป &quot;ต้องตัดเพิ่ม&quot; เข้า LINE ทุกเช้า 08:00 น. (ไม่มีรายการจะไม่ส่ง) ค่าที่กรอกเก็บแบบเข้ารหัส อ่านกลับมาดูไม่ได้</p>
        </CardHeader>
        <CardContent className="space-y-4">
          {status === null && <p className="text-sm text-[var(--color-danger)]">อ่านสถานะไม่ได้ (ไม่มีสิทธิ์หรือยังไม่ได้เปิดใช้ฟังก์ชันฝั่งฐานข้อมูล)</p>}
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField label="Channel access token" hint="จาก LINE Developers > Messaging API (long-lived)">
              <div className="mb-1">{badge(status?.token)}</div>
              <Input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} aria-label="Channel access token" placeholder="ว่าง = ไม่เปลี่ยน" />
            </FormField>
            <FormField label="Channel secret" hint="จาก LINE Developers > Basic settings">
              <div className="mb-1">{badge(status?.secret)}</div>
              <Input type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} aria-label="Channel secret" placeholder="ว่าง = ไม่เปลี่ยน" />
            </FormField>
            <FormField label="ID กลุ่ม/ผู้ใช้ที่รับข้อความ" hint='ดูวิธีหา ID ด้านล่าง'>
              <div className="mb-1">{badge(status?.to)}</div>
              <Input autoComplete="off" value={to} onChange={(e) => setTo(e.target.value)} aria-label="ID ปลายทาง" placeholder="ว่าง = ไม่เปลี่ยน" />
            </FormField>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={save} disabled={saving}>
              {saving ? "กำลังบันทึก..." : "บันทึก"}
            </Button>
            <Button variant="secondary" onClick={() => setConfirmClear(true)} disabled={!status || (!status.token && !status.secret && !status.to)}>
              ล้างค่าทั้งหมด
            </Button>
          </div>
          <div className="rounded-xl bg-[var(--color-surface-container)] p-3 text-xs leading-relaxed text-[var(--color-on-surface-variant)]">
            <p className="font-medium text-[var(--color-on-surface)]">วิธีหา ID กลุ่ม</p>
            <ol className="ml-4 list-decimal">
              <li>ใน LINE Developers ตั้ง Webhook URL เป็น <code className="break-all">{WEBHOOK_URL}</code> แล้วเปิด Use webhook</li>
              <li>กรอก Channel access token กับ Channel secret ด้านบน แล้วกดบันทึกก่อน</li>
              <li>เชิญบัญชี LINE OA เข้ากลุ่ม แล้วพิมพ์ <b>id</b> ในกลุ่ม บัญชีจะตอบ ID กลับมา นำมากรอกในช่อง ID ด้านบน</li>
            </ol>
          </div>
        </CardContent>
      </Card>
      <ConfirmDialog open={confirmClear} title="ล้างค่า LINE ทั้งหมด?" description="ระบบจะหยุดส่งแจ้งเตือนเข้า LINE จนกว่าจะกรอกค่าใหม่" confirmLabel="ล้างค่า" onConfirm={clear} onClose={() => setConfirmClear(false)} />
    </>
  );
}
