import type { Brand, Equipment } from "@/lib/types";

// อุปกรณ์ไม่มีช่องแบรนด์ในฐานข้อมูล จึงเดาแบรนด์จากชื่อ/ชื่อประเภท เช่น "เลเบิ้ล Fasonaf", "ถุงแบรนด์ ISSA Activewear", "ถุงซิป Active"
// ลำดับ: ชื่อแบรนด์เต็มที่อยู่ในข้อความ → คำว่า active (= ISSA Activewear) → คำว่า issa (= ISSA Apparel) ไม่เข้าข้อไหนคืน undefined (ใช้สีกลาง)
export function brandForEquipment(item: Pick<Equipment, "name">, typeLabel: string, brands: Brand[]): Brand | undefined {
  const text = `${item.name} ${typeLabel}`.toLowerCase();
  const list = brands.filter((b) => b.active !== false);
  const byName = [...list].sort((a, b) => b.name.length - a.name.length).find((b) => text.includes(b.name.toLowerCase()));
  if (byName) return byName;
  if (/\bactive\b/.test(text)) return list.find((b) => b.name.toLowerCase().includes("activewear"));
  if (text.includes("issa")) return list.find((b) => b.name.toLowerCase().includes("apparel"));
  return undefined;
}
