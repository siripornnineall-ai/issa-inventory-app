-- เลเบิ้ลแยกสี (9 ธ.ค. 2026): ใช้ชื่ออุปกรณ์บอกสี เช่น "เลเบิ้ล Issa เขียว" เพราะระบบรวมกลุ่มอุปกรณ์ตามชื่อ + ไซซ์อยู่แล้ว
-- 1) สต็อกเดิม Issa = สีเขียว, Fasonaf = สีดำ: เปลี่ยนชื่ออย่างเดียว (id เดิม ประวัติและสต็อกไม่เปลี่ยน)
-- 2) เพิ่มสีขาวของทั้งสองแบรนด์ ครบทุกไซซ์ที่มี สต็อก 0 (ไม่มีแถวสต็อกหรือรายการเคลื่อนไหว แถวสต็อกเกิดตอนรับเข้าครั้งแรก)
update equipment set name = 'เลเบิ้ล Issa เขียว', updated_at = now() where name = 'เลเบิ้ล Issa';
update equipment set name = 'เลเบิ้ล Fasonaf ดำ', updated_at = now() where name = 'เลเบิ้ล Fasonaf';

insert into equipment (name, code, type, size, unit, supplier_id, purchase_price_per_unit, reorder_point, reorder_qty, status)
select src.name, 'EQ-' || lpad((31 + row_number() over (order by src.name, src.code))::text, 4, '0'),
       src.type, src.size, src.unit, src.supplier_id, src.purchase_price_per_unit, src.reorder_point, src.reorder_qty, 'active'
from (
  select e.*, case e.name when 'เลเบิ้ล Issa เขียว' then 'เลเบิ้ล Issa ขาว' else 'เลเบิ้ล Fasonaf ขาว' end as name_white
  from equipment e where e.name in ('เลเบิ้ล Issa เขียว', 'เลเบิ้ล Fasonaf ดำ')
) base
cross join lateral (select base.name_white as name, base.code, base.type, base.size, base.unit, base.supplier_id,
                           base.purchase_price_per_unit, base.reorder_point, base.reorder_qty) src
where not exists (select 1 from equipment x where x.name = base.name_white and x.size is not distinct from base.size);
