-- ค่าตั้งค่า LINE (Channel access token / Channel secret / ID ปลายทาง) ให้ผู้ดูแลระบบกรอกเองในหน้าตั้งค่าของแอป
-- เก็บใน Vault (เข้ารหัส) อ่านกลับผ่านหน้าเว็บไม่ได้ ฟังก์ชัน get_line_settings() ให้ Edge Function (service role) อ่านเท่านั้น
-- ช่องว่าง = ไม่เปลี่ยนค่าเดิม เขียน/ดูสถานะ/ล้างต้องมีสิทธิ์ settings.write
create or replace function public.set_line_settings(p_token text, p_secret text, p_to text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  pair record;
begin
  if not (select public.has_perm('settings.write')) then
    raise exception 'ไม่มีสิทธิ์ตั้งค่า LINE' using errcode = '42501';
  end if;
  for pair in select * from (values ('line_channel_access_token', p_token), ('line_channel_secret', p_secret), ('line_to', p_to)) as v(name, val) loop
    if pair.val is null or btrim(pair.val) = '' then
      continue;
    end if;
    if exists (select 1 from vault.secrets where name = pair.name) then
      perform vault.update_secret((select id from vault.secrets where name = pair.name), btrim(pair.val));
    else
      perform vault.create_secret(btrim(pair.val), pair.name);
    end if;
  end loop;
end;
$$;

create or replace function public.line_settings_status()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select public.has_perm('settings.write')) then
    raise exception 'ไม่มีสิทธิ์ดูการตั้งค่า LINE' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'token', exists (select 1 from vault.secrets where name = 'line_channel_access_token'),
    'secret', exists (select 1 from vault.secrets where name = 'line_channel_secret'),
    'to', exists (select 1 from vault.secrets where name = 'line_to')
  );
end;
$$;

create or replace function public.clear_line_settings()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select public.has_perm('settings.write')) then
    raise exception 'ไม่มีสิทธิ์ล้างการตั้งค่า LINE' using errcode = '42501';
  end if;
  delete from vault.secrets where name in ('line_channel_access_token', 'line_channel_secret', 'line_to');
end;
$$;

create or replace function public.get_line_settings()
returns table (token text, secret text, line_to text)
language sql
security definer
set search_path = ''
as $$
  select
    (select decrypted_secret from vault.decrypted_secrets where name = 'line_channel_access_token'),
    (select decrypted_secret from vault.decrypted_secrets where name = 'line_channel_secret'),
    (select decrypted_secret from vault.decrypted_secrets where name = 'line_to');
$$;

revoke all on function public.set_line_settings(text, text, text) from public, anon;
revoke all on function public.line_settings_status() from public, anon;
revoke all on function public.clear_line_settings() from public, anon;
revoke all on function public.get_line_settings() from public, anon, authenticated;
grant execute on function public.set_line_settings(text, text, text) to authenticated;
grant execute on function public.line_settings_status() to authenticated;
grant execute on function public.clear_line_settings() to authenticated;
grant execute on function public.get_line_settings() to service_role;
