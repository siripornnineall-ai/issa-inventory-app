// Edge Function: cut-alert-line
// แจ้งเตือน "ต้องตัดเพิ่ม" เข้า LINE (LINE Official Account / Messaging API)
//   1) ตั้งเวลาทุกเช้า (pg_cron + pg_net ส่ง POST พร้อมหัว x-cron-key) : เรียก cut_alerts() แล้ว push ข้อความเดียวเข้า LINE_TO ไม่มีรายการ = ไม่ส่ง
//   2) Webhook ของ LINE (หัว x-line-signature): ใครพิมพ์ "id" ในแชท/กลุ่มที่เชิญบัญชี OA ไว้ ระบบตอบ ID ของกลุ่ม/ผู้ใช้นั้น เอาไปตั้งเป็น LINE_TO
// ค่า LINE (token / channel secret / ID ปลายทาง) ผู้ดูแลกรอกในหน้าตั้งค่าของแอป เก็บใน Vault (migration 0059) หรือจะตั้งเป็น secret ของฟังก์ชัน LINE_CHANNEL_ACCESS_TOKEN / LINE_CHANNEL_SECRET / LINE_TO ก็ได้ (ใช้ตัวนี้ก่อน) กุญแจเรียกจากตั้งเวลาอยู่ใน Vault ไม่ต้องตั้งเอง
// deploy ด้วย verify_jwt = false และต้องส่งไฟล์ index.ts กับ format.ts พร้อมกัน
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildFlex, buildMessage, type CutAlert } from "./format.ts";

const APP_URL = "https://issa-inventory-app.vercel.app/cut-more";
const LINE_API = "https://api.line.me/v2/bot/message";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function validSignature(body: string, signature: string, secret: string): Promise<boolean> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
  const expected = btoa(String.fromCharCode(...mac));
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}

async function linePost(path: string, token: string, payload: unknown): Promise<{ ok: boolean; status: number; text: string }> {
  const res = await fetch(`${LINE_API}/${path}`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
  return { ok: res.ok, status: res.status, text: res.ok ? "" : await res.text() };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  // ค่า LINE: ผู้ดูแลกรอกในหน้าตั้งค่าของแอป (เก็บใน Vault, get_line_settings) ถ้ามีตั้งเป็น secret ของฟังก์ชันไว้ด้วยใช้ตัวนั้นก่อน
  const stored = ((await supabase.rpc("get_line_settings")).data?.[0] ?? {}) as { token?: string | null; secret?: string | null; line_to?: string | null };
  const token = Deno.env.get("LINE_CHANNEL_ACCESS_TOKEN") || stored.token || undefined;
  const channelSecret = Deno.env.get("LINE_CHANNEL_SECRET") || stored.secret || undefined;
  const to = Deno.env.get("LINE_TO") || stored.line_to || undefined;
  const raw = await req.text();

  // --- Webhook จาก LINE: ตอบ ID เมื่อมีคนพิมพ์ "id" ---
  const signature = req.headers.get("x-line-signature");
  if (signature) {
    const secret = channelSecret;
    if (!secret || !token) return json({ error: "ยังไม่ได้ตั้งค่า LINE" }, 503);
    if (!(await validSignature(raw, signature, secret))) return json({ error: "bad signature" }, 401);
    const events = (JSON.parse(raw)?.events ?? []) as { type: string; replyToken?: string; message?: { type: string; text?: string }; source?: { type: string; groupId?: string; roomId?: string; userId?: string } }[];
    for (const e of events) {
      if (e.type !== "message" || e.message?.type !== "text" || e.message.text?.trim().toLowerCase() !== "id" || !e.replyToken) continue;
      const s = e.source;
      const id = s?.groupId ?? s?.roomId ?? s?.userId;
      if (id) await linePost("reply", token, { replyToken: e.replyToken, messages: [{ type: "text", text: `ID นี้: ${id}` }] });
    }
    return json({ ok: true });
  }

  // --- ตั้งเวลาทุกเช้า ---
  // กุญแจอยู่ใน Vault ของฐานข้อมูล (migration 0058) ตรวจผ่าน cut_alert_key_ok()
  const ok = await supabase.rpc("cut_alert_key_ok", { k: req.headers.get("x-cron-key") });
  if (ok.error || ok.data !== true) return json({ error: "unauthorized" }, 401);
  if (!token || !to) return json({ sent: false, skipped: "ยังไม่ได้ตั้งค่า LINE (token / ID ปลายทาง)" });

  const { data, error } = await supabase.rpc("cut_alerts");
  if (error) return json({ sent: false, error: error.message }, 500);
  const flex = buildFlex((data ?? []) as CutAlert[], new Date(), APP_URL);
  if (!flex) return json({ sent: false, skipped: "ไม่มีรายการที่ต้องตัดเพิ่ม", count: 0 });
  let res = await linePost("push", token, { to, messages: [{ type: "flex", altText: flex.altText, contents: flex.contents }] });
  // ถ้า LINE ปฏิเสธการ์ด ถอยไปส่งเป็นข้อความธรรมดาแทน (กันวันที่ไม่มีแจ้งเตือน)
  if (!res.ok) {
    const text = buildMessage((data ?? []) as CutAlert[], new Date(), APP_URL);
    if (text) res = await linePost("push", token, { to, messages: [{ type: "text", text }] });
  }
  if (!res.ok) return json({ sent: false, error: `LINE ${res.status}: ${res.text}` }, 502);
  return json({ sent: true, count: (data ?? []).length });
});
