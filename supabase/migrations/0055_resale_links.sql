-- ลิงก์สินค้า Shopee ของสินค้ารับมาขาย แยกตามร้าน/แบรนด์ เก็บเป็น {"activewear": url, "apparel": url, "fasonaf": url} (ไม่มี = ไม่ใส่คีย์)
alter table public.resale_products add column if not exists product_links jsonb not null default '{}'::jsonb;
