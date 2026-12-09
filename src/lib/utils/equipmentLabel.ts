// ชื่ออุปกรณ์พร้อมสีและไซซ์ (ถ้ามี) สำหรับแสดงผล เช่น "เลเบิ้ล Issa เขียว (M)"
export function equipmentLabel(e: { name: string; size?: string; color?: string } | undefined | null): string {
  if (!e) return "";
  const size = e.size?.trim();
  const base = e.color?.trim() ? `${e.name} ${e.color.trim()}` : e.name;
  return size ? `${base} (${size})` : base;
}
