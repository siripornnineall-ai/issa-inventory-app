-- ส่งแจ้งเตือน "ต้องตัดเพิ่ม" เข้า LINE ทุกเช้า 08:00 เวลาไทย (01:00 UTC) ผ่าน Edge Function cut-alert-line
-- กุญแจที่ใช้เรียกฟังก์ชันสุ่มสร้างในฐานข้อมูลและเก็บใน Vault (ไม่อยู่ในโค้ด/repo) ฟังก์ชันตรวจกุญแจผ่าน cut_alert_key_ok()
-- ถ้ายังไม่ได้ตั้ง LINE_CHANNEL_ACCESS_TOKEN / LINE_TO ฝั่ง Supabase ฟังก์ชันจะตอบ "ข้าม" ไม่ส่งอะไร
create extension if not exists pg_net with schema extensions;

select vault.create_secret(gen_random_uuid()::text || gen_random_uuid()::text, 'cut_alert_cron_key', 'กุญแจเรียก Edge Function cut-alert-line')
where not exists (select 1 from vault.secrets where name = 'cut_alert_cron_key');

create or replace function public.cut_alert_key_ok(k text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select k is not null and exists (select 1 from vault.decrypted_secrets where name = 'cut_alert_cron_key' and decrypted_secret = k);
$$;
revoke all on function public.cut_alert_key_ok(text) from public, anon, authenticated;
grant execute on function public.cut_alert_key_ok(text) to service_role;

select cron.unschedule('daily-cut-alert-line') where exists (select 1 from cron.job where jobname = 'daily-cut-alert-line');
select cron.schedule(
  'daily-cut-alert-line',
  '0 1 * * *',
  $$ select net.http_post(
       url := 'https://wcdprwvcrqpxtajchalr.supabase.co/functions/v1/cut-alert-line',
       headers := jsonb_build_object('content-type', 'application/json', 'x-cron-key', (select decrypted_secret from vault.decrypted_secrets where name = 'cut_alert_cron_key')),
       body := '{}'::jsonb
     ) $$
);
