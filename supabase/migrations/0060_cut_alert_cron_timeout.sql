-- ตั้งเวลาแจ้งเตือนใหม่ให้รอฟังก์ชันได้ 30 วินาที (pg_net ตั้งต้น 5 วินาที)
do $$ begin
  if exists (select 1 from cron.job where jobname = 'daily-cut-alert-line') then
    perform cron.unschedule('daily-cut-alert-line');
  end if;
end $$;

select cron.schedule('daily-cut-alert-line', '0 1 * * *', $$
  select net.http_post(
    url := 'https://wcdprwvcrqpxtajchalr.supabase.co/functions/v1/cut-alert-line',
    headers := jsonb_build_object('content-type','application/json','x-cron-key',(select decrypted_secret from vault.decrypted_secrets where name = 'cut_alert_cron_key')),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000)
$$);
