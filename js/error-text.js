// error → ข้อความที่คนอ่านรู้เรื่อง (pure) — ข้อความไทยที่แอปโยนเองใช้ตามเดิม, ที่เหลือไม่โชว์ภาษาระบบ
const NET = ['unavailable', 'deadline-exceeded', 'auth/network-request-failed'];

export function errorText(err) {
  if (err?.code === 'permission-denied') return 'ไม่มีสิทธิ์ทำรายการนี้';
  if (NET.includes(err?.code) || /failed to fetch|network/i.test(err?.message || '')) return 'เน็ตมีปัญหา ลองใหม่อีกครั้ง';
  return /[ก-๙]/.test(err?.message || '') ? err.message : 'ระบบขัดข้อง ลองใหม่อีกครั้ง';
}
