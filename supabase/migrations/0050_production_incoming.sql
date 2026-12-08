-- ของที่สั่งผลิตไปแล้วแต่ยังไม่เข้าคลัง (กรอกเองในหน้าวางแผนผลิต ใช้หักจาก "ที่ต้องผลิตเพิ่ม" ของล็อตถัดไป)
-- ไม่ใช่สต็อก ไม่แตะ stock_movements: คนกรอกตัวเลขเองและแก้/ลบเองเมื่อของเข้าแล้ว (ไม่ลดเองตามการรับเข้า)
-- หนึ่งแถวต่อตัวเลือกสินค้า (สี/ไซซ์) ยอดรวมก้อนเดียว ไม่แยกล็อต ยอดเป็น 0 = ลบแถวทิ้ง
create table if not exists public.production_incoming (
  variant_id uuid primary key references public.product_variants (id) on delete cascade,
  qty integer not null check (qty > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  updated_by_name text
);

alter table public.production_incoming enable row level security;

-- นโยบายเรียกฟังก์ชันสิทธิ์ต้องห่อ (select ...) เสมอ ไม่งั้นถูกประเมินทุกแถว (ดู 0047/0048)
drop policy if exists production_incoming_select on public.production_incoming;
create policy production_incoming_select on public.production_incoming for select
  using ((select public.has_any_perm(array['view.products', 'product.write'])));

-- เขียน/แก้/ลบ: ผู้มีสิทธิ์ product.write (ผู้จัดการ พนักงานคลัง แอดมิน)
drop policy if exists production_incoming_write on public.production_incoming;
create policy production_incoming_write on public.production_incoming for all
  using ((select public.has_perm('product.write')))
  with check ((select public.has_perm('product.write')));
