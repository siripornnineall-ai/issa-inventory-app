-- ต้องตัดเพิ่ม: รายการที่สต็อกคลังใกล้หมดของ 3 รุ่นหลัก (กฎเดียวกับหน้า /cut-more ใน src/lib/utils/cutAlerts.ts)
-- ด่วนทันที = คลัง <= 10, ด่วน = คลัง <= 20 / ไม่มีชิ้นตัดรอเย็บ / ยอดขายต่อเดือน (ไฟล์ยอดขายอ้างอิงเดือนล่าสุด) > 0
-- อ่านอย่างเดียว ไม่แก้ข้อมูล ใช้โดย Edge Function cut-alert-line (service role) เท่านั้น
create or replace function public.cut_alerts()
returns table (product_name text, shape text, color text, size text, sku text, stock int, demand numeric, suggest_cut int, level text)
language sql
stable
set search_path = public
as $$
  with latest as (select max(month) as m from sales_baseline),
  dem as (
    select b.product_id::text as pid, b.color, b.size, sum(b.qty)::numeric as qty
    from sales_baseline b, latest where b.month = latest.m
    group by 1, 2, 3
  ),
  wip as (
    select vid, sum(q) as bal from (
      select variant_id::text as vid, qty_change::numeric as q from factory_wip_entries
      union all
      select l.item_id::text, -l.qty::numeric
      from stock_in_lines l join stock_in_docs d on d.id = l.doc_id
      where l.from_wip and d.status::text <> 'cancelled' and d.item_type::text = 'product'
    ) x group by vid
  ),
  stk as (select variant_id::text as vid, sum(qty_on_hand) as q from variant_stock group by 1)
  select p.selling_name::text, p.shape::text, coalesce(v.color, '')::text, coalesce(v.size, '')::text, v.sku::text,
         coalesce(s.q, 0)::int,
         d.qty,
         greatest(0, ceil(d.qty) - greatest(0, coalesce(s.q, 0)))::int,
         (case when coalesce(s.q, 0) <= 10 then 'now' else 'urgent' end)::text
  from product_variants v
  join products p on p.id = v.product_id
  join dem d on d.pid = v.product_id::text and d.color = coalesce(v.color, '') and d.size = coalesce(v.size, '')
  left join stk s on s.vid = v.id::text
  left join wip w on w.vid = v.id::text
  where v.active
    and (v.source_variant_id is null or v.source_variant_id = v.id)
    and lower(regexp_replace(p.selling_name, '\s+', '', 'g')) in ('billieslim', 'billiewide', 'wendymid')
    and d.qty > 0
    and coalesce(w.bal, 0) <= 0
    and coalesce(s.q, 0) <= 20
  order by (coalesce(s.q, 0) <= 10) desc, p.selling_name, v.color, v.size;
$$;

revoke all on function public.cut_alerts() from public, anon, authenticated;
grant execute on function public.cut_alerts() to service_role;
