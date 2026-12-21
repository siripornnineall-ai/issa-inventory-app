-- สินค้ารับมาขาย (ซื้อมาขายต่อ ไม่ใช่สินค้าที่ผลิตเอง): รายการ ราคาซื้อ และราคาขายแยกแบรนด์
-- เป็นตารางแยกจาก products ไม่แตะสต็อก/stock_movements ราคาเก็บเป็นช่วง (ต่ำสุด-สูงสุด) เพราะซื้อหลายรอบราคาไม่เท่ากัน
create table if not exists public.resale_products (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  buy_min numeric(12,2),
  buy_max numeric(12,2),
  buy_unit text,
  sell_activewear_min numeric(12,2),
  sell_activewear_max numeric(12,2),
  sell_apparel_min numeric(12,2),
  sell_apparel_max numeric(12,2),
  sell_fasonaf_min numeric(12,2),
  sell_fasonaf_max numeric(12,2),
  purchased_title text,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by_name text
);

alter table public.resale_products enable row level security;

-- นโยบายเรียกฟังก์ชันสิทธิ์ต้องห่อ (select ...) เสมอ (ดู 0047/0048)
drop policy if exists resale_products_select on public.resale_products;
create policy resale_products_select on public.resale_products for select
  using ((select public.has_any_perm(array['view.products', 'product.write'])));

drop policy if exists resale_products_write on public.resale_products;
create policy resale_products_write on public.resale_products for all
  using ((select public.has_perm('product.write')))
  with check ((select public.has_perm('product.write')));
