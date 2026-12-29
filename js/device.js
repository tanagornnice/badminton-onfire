// ผูกเครื่องกับชื่อ — ส่วนที่ไม่แตะ Firebase (ทดสอบใน Node ได้)
// ทำไม: ตัวตน LINE เช็คได้แค่ในแอป (ไม่มี server) → ให้ฐานข้อมูลเช็ค "เครื่อง" แทน: ชื่อหนึ่งใช้ได้เฉพาะเครื่องใน members.uids
// ต้องตรงกับ firestore.rules (ผูกเครื่องกับชื่อ): สูงสุด 10 เครื่อง, เพิ่มทีละเครื่อง
export const MAX_DEVICES = 10;
export const REQUEST_MS = 10 * 60_000;

/** Firebase uid (ใช้ตรวจค่าที่มากับลิงก์) */
export const isUid = (s) => typeof s === 'string' && /^[A-Za-z0-9]{10,64}$/.test(s);

/** รหัส 4 หลักของเครื่อง — ให้คนกดอนุญาตเทียบกับจอของเครื่องใหม่ (กันกดอนุญาตคำขอของคนอื่น) */
export function deviceCode(uid) {
  let x = 0x811c9dc5;
  for (const ch of String(uid)) x = Math.imul(x ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  return String(x % 10000).padStart(4, '0');
}

/**
 * เครื่องนี้ใช้ชื่อที่ผูกกับ LINE นี้ได้ไหม
 *  - ok    = เครื่องนี้อยู่ในรายการแล้ว
 *  - claim = ชื่อผูก LINE แล้วแต่ยังไม่จำเครื่องไหนเลย → จำเครื่องนี้ได้เลย
 *  - ask   = มีเครื่องอื่นอยู่แล้ว → ต้องขออนุญาตจากเครื่องเดิม (หรือให้แอดมินล้างเครื่อง)
 */
export function deviceStep(member, uid) {
  const uids = member?.uids ?? [];
  if (uid && uids.includes(uid)) return 'ok';
  return uids.length === 0 && member?.lineKey ? 'claim' : 'ask';
}

/** รู้แน่ว่าเครื่องนี้ใช้ชื่อนี้ไม่ได้ — ยังไม่รู้จักชื่อ (รายชื่อยังไม่มา) = ยังไม่ห้าม ให้ฐานข้อมูลตัดสิน */
export const wrongDevice = (member, uid) => Boolean(member) && !(member.uids ?? []).includes(uid);
export const WRONG_DEVICE = 'เครื่องนี้ยังไม่ได้ผูกกับชื่อคุณ เปิดหน้าลงชื่อเพื่อผูกก่อน';

/** คำขอยังไม่หมดอายุ (at = มิลลิวินาที, null = เพิ่งส่ง ยังไม่ได้เวลา server) */
export const requestFresh = (atMs, now) => atMs == null || (now >= atMs - 60_000 && now - atMs < REQUEST_MS);

/** ชื่อของ LINE นี้ที่เครื่องนี้ใช้ได้ — ต้องคอยดูคำขอเครื่องใหม่ของชื่อพวกนี้ */
export const myMemberIds = (members, lineKey, uid) => (lineKey && uid
  ? members.filter((m) => m.lineKey === lineKey && (m.uids ?? []).includes(uid)).map((m) => m.id).sort()
  : []);

/** อนุญาตคำขอ → เพิ่มเครื่องใหม่ให้ทุกชื่อของ LINE เดียวกันที่เครื่องนี้ใช้ได้ (คนเดียวอยู่หลายก๊วน) */
export function membersToApprove(members, mid, newUid, myUid) {
  const target = members.find((m) => m.id === mid);
  if (!target?.lineKey) return [];
  return members.filter((m) => m.lineKey === target.lineKey && (m.uids ?? []).includes(myUid)
    && !(m.uids ?? []).includes(newUid) && (m.uids ?? []).length < MAX_DEVICES).map((m) => m.id);
}
