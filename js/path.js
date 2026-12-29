/** ส่วนของ path → ข้อความ; ลิงก์ถูกตัดกลางตัวอักษร (เช่น %E0%B8) = null */
export function decodePart(part) {
  try { return decodeURIComponent(part); } catch { return null; }
}
