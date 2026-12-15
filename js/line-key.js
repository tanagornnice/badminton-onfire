// ส่วนของ LIFF ที่ไม่แตะ SDK / Firebase (ทดสอบใน Node ได้)
// lineKey = SHA-256 ของ LINE userId (+ คำนำหน้าเฉพาะแอปนี้) เป็น hex 64 ตัว
//  — ต้องตรงกับ firestore.rules: '^[0-9a-f]{64}$'
//  — ไม่เก็บ userId ตรง ๆ ใน Firestore (ใครที่ signed in อ่าน members ได้)

const PREFIX = 'badminton-onfire:line:';

/** LINE userId รูปแบบ U + hex 32 ตัว */
export const isLineUserId = (id) => typeof id === 'string' && /^U[0-9a-f]{32}$/.test(id);

export function toHex(buffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** @returns {Promise<string>} hex 64 ตัว */
export async function lineKeyOf(userId) {
  if (!isLineUserId(userId)) throw new Error('LINE userId ไม่ถูกต้อง');
  const data = new TextEncoder().encode(PREFIX + userId);
  return toHex(await globalThis.crypto.subtle.digest('SHA-256', data));
}

/**
 * ตัวจำลอง LIFF สำหรับทดสอบกับ emulator: ?liffmock=U… ใน URL (จำไว้ใน sessionStorage)
 * หรือ ?liffmock=guest:U… = คนนั้นที่ยังไม่ได้เข้าสู่ระบบ LINE, ?liffmock=off เพื่อเลิกจำลอง
 * @returns {string|null|undefined} userId ที่จำลอง / null = เลิกจำลอง / undefined = ไม่ได้ระบุ
 */
export function mockUserIdFrom(search) {
  const v = new URLSearchParams(search).get('liffmock');
  if (v == null) return undefined;
  if (v === 'off') return null;
  return parseMock(v) ? v : undefined;
}

/** ค่าของ ?liffmock= → คนที่จำลอง + เข้าสู่ระบบอยู่ไหม (null = ไม่ได้จำลอง / ผิดรูปแบบ) */
export function parseMock(value) {
  if (typeof value !== 'string') return null;
  const guest = value.startsWith('guest:');
  const userId = guest ? value.slice('guest:'.length) : value;
  return isLineUserId(userId) ? { userId, loggedIn: !guest } : null;
}

/**
 * รู้สถานะ LINE แล้วทำอะไรต่อ
 *  - login   = ไปต่อได้เลย (เข้าสู่ระบบอยู่แล้ว หรือเครื่องนี้จำชื่อในก๊วนไว้ → ไม่ให้สมาชิกประจำต้องกดเพิ่ม)
 *  - welcome = เปิดครั้งแรก → แสดงการ์ดต้อนรับ รอกดปุ่มก่อน
 */
export function lineStep({ loggedIn, storedId }) {
  return loggedIn || storedId ? 'login' : 'welcome';
}

/**
 * หาว่า "ฉันคือใคร" จากบัญชี LINE (สมาชิกของก๊วนนี้เท่านั้น)
 *  - bound    = มีชื่อที่ผูกกับ LINE นี้แล้ว
 *  - autobind = ยังไม่ผูก แต่เครื่องนี้เคยเลือกชื่อไว้ (ก่อนมี LIFF) และชื่อนั้นยังว่าง → ผูกให้เลย (Q2)
 *               ทำได้ครั้งเดียวต่อเครื่อง (allowAutoBind) — กันผูกกลับเองหลัง admin ยกเลิกการผูก
 *  - pick     = ให้เลือกจากชื่อที่ active และยังไม่มีใครผูก
 */
export function resolveMe(members, lineKey, storedId, allowAutoBind) {
  const bound = members.find((m) => m.lineKey === lineKey);
  if (bound) return { kind: 'bound', member: bound };
  const stored = allowAutoBind && storedId ? members.find((m) => m.id === storedId) : null;
  if (stored && stored.active && !stored.lineKey) return { kind: 'autobind', member: stored };
  return { kind: 'pick', choices: members.filter((m) => m.active && !m.lineKey) };
}
