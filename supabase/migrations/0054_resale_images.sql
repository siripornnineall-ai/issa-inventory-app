-- รูปสินค้ารับมาขาย: รูปบริษัท และรูปที่ซื้อจาก Shopee (ไฟล์เก็บใน bucket product-images ที่มีอยู่แล้ว เก็บแค่ URL)
alter table public.resale_products add column if not exists image_url text;
alter table public.resale_products add column if not exists shopee_image_url text;
