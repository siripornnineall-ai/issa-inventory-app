-- เปลี่ยนจากลิงก์หน้าร้านเราเอง (0055) เป็น "ลิงก์ที่สั่งซื้อมา" ของสินค้ารับมาขาย: รายการ {title, url} ได้หลายลิงก์ต่อรุ่น
alter table public.resale_products drop column if exists product_links;
alter table public.resale_products add column if not exists purchase_links jsonb not null default '[]'::jsonb;
