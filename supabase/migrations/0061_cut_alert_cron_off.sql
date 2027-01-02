-- เจ้าของงานสั่งหยุดส่งแจ้งเตือนเข้า LINE ทุกเช้า (2 ม.ค. 2027)
-- เปิดกลับ: รัน cron.schedule ตามไฟล์ 0060
do $$ begin
  if exists (select 1 from cron.job where jobname = 'daily-cut-alert-line') then
    perform cron.unschedule('daily-cut-alert-line');
  end if;
end $$;
