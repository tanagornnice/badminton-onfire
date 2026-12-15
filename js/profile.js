// ตรรกะโปรไฟล์สมาชิก (pure — ไม่มี Firebase import, ทดสอบใน Node ได้)
// ขนาด/ค่าที่ยอมรับต้องตรงกับ profileOk() และ memberPhotos ใน firestore.rules

export const BIO_MAX = 80;
/** รูปเล็กอยู่ใน members/{id}.profile.photo, รูปใหญ่อยู่ใน memberPhotos/{id} — max = ความยาว data URL */
export const THUMB = { size: 80, max: 6000 };
export const LARGE = { size: 320, max: 60000 };
export const HANDS = { right: 'ถนัดขวา', left: 'ถนัดซ้าย' };
export const SPOTS = { front: 'ชอบเล่นหน้าเน็ต', back: 'ชอบเล่นท้ายคอร์ท', both: 'เล่นได้ทั้งหน้าและท้าย' };

/** ตัวอักษรแทนรูป — ข้ามสระนำหน้า ("เอ" → "อ") */
export function initialOf(name) {
  const chars = Array.from(String(name ?? '').trim());
  return (chars.find((c) => !'เแโใไ'.includes(c)) ?? chars[0] ?? '?').toUpperCase();
}

/** "ถนัดขวา · ชอบเล่นหน้าเน็ต" (เฉพาะที่กรอก) */
export function profileLine(profile) {
  return [HANDS[profile?.hand], SPOTS[profile?.spot]].filter(Boolean).join(' · ');
}

/** คืนข้อความ error หรือ null ถ้าผ่าน */
export function validateProfile({ bio, hand, spot }) {
  if (String(bio ?? '').length > BIO_MAX) return `แนะนำตัวยาวเกิน ${BIO_MAX} ตัวอักษร`;
  if (hand && !Object.hasOwn(HANDS, hand)) return 'มือที่ถนัดไม่ถูกต้อง';
  if (spot && !Object.hasOwn(SPOTS, spot)) return 'ตำแหน่งที่ชอบไม่ถูกต้อง';
  return null;
}

/** กรอบสี่เหลี่ยมจัตุรัสตรงกลางรูป */
export function cropSquare(w, h) {
  const side = Math.min(w, h);
  return { sx: (w - side) / 2, sy: (h - side) / 2, side };
}

/** แสดงปุ่มแก้ไหม — เฉพาะชื่อของเครื่องนี้ที่ผูก LINE แล้ว (ก่อนเปิดฟอร์มยังเช็คบัญชี LINE อีกชั้น) */
export function canEditProfile({ usesLine, myId, member }) {
  return Boolean(usesLine && member && member.active && member.lineKey && myId === member.id);
}
