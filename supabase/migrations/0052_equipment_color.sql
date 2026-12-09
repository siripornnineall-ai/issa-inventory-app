-- สีของอุปกรณ์ (9 ธ.ค. 2026): คอลัมน์ equipment.color (ไม่บังคับ) ให้การ์ดเลเบิ้ลโชว์เป็นตารางสี × ไซซ์เหมือนสินค้า
-- แทนที่การใส่สีในชื่อของ 0051: ชื่อกลับเป็น "เลเบิ้ล Issa" / "เลเบิ้ล Fasonaf" แล้วเก็บสีในคอลัมน์ id สต็อก ประวัติไม่เปลี่ยน
alter table equipment add column if not exists color text;
update equipment set name = 'เลเบิ้ล Issa', color = replace(name, 'เลเบิ้ล Issa ', ''), updated_at = now() where name like 'เลเบิ้ล Issa %';
update equipment set name = 'เลเบิ้ล Fasonaf', color = replace(name, 'เลเบิ้ล Fasonaf ', ''), updated_at = now() where name like 'เลเบิ้ล Fasonaf %';
