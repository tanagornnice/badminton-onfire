// หลายก๊วน (phase 2 ข้อ 4) — ส่วนที่ไม่แตะ Firebase (ทดสอบใน Node ได้)
// - members / sessions มี groupId; doc เดิมที่ไม่มี groupId = ก๊วนแรก MAIN (ไม่ต้องย้ายข้อมูล)
// - ตั้งค่าก๊วนแรกอยู่ที่ config/app (เดิม), ก๊วนอื่นอยู่ที่ groups/{gid}
// - owner ดูแลทุกก๊วน; co-admin ดูแลเฉพาะ admins/{uid}.groups (ไม่มี field = ['main'])
// ต้องตรงกับ firestore.rules (groupOfData / isGroupAdmin)

export const MAIN = 'main';

/** ก๊วนของ doc (member / session) */
export const groupIdOf = (d) => (d && typeof d.groupId === 'string' && d.groupId) || MAIN;

/** ตัวกรอง: doc อยู่ในก๊วน gid ไหม */
export const inGroup = (gid) => (d) => groupIdOf(d) === gid;

/** ก๊วนที่ admin คนนี้ดูแล: null = ทุกก๊วน (owner) */
export function adminGroupsOf(adminDoc) {
  if (!adminDoc) return [];
  if (adminDoc.role === 'owner') return null;
  return Array.isArray(adminDoc.groups) ? adminDoc.groups : [MAIN];
}

/** state ปัจจุบันเป็น admin ของก๊วน gid ไหม */
export function canAdminGroup(s, gid) {
  if (!s?.isAdmin) return false;
  return s.adminGroups == null || s.adminGroups.includes(gid);
}

/** แอดมินก๊วนที่ดูแลก๊วนเดียว → id ก๊วนนั้น (ไม่ต้องผ่านหน้ารวมก๊วน), นอกนั้น null — แอดมินหลักใช้หน้ารวมสร้างก๊วน/ตั้งแอดมิน */
export function soleGroup(s) {
  if (!s?.isAdmin || s.adminGroups == null || !s.groups) return null;
  const mine = s.groups.filter((g) => canAdminGroup(s, g.id));
  return mine.length === 1 ? mine[0].id : null;
}

/** รวมรายชื่อก๊วน: ก๊วนแรก (config/app) ก่อน แล้วก๊วนอื่นเรียงตามชื่อ */
export function mergeGroups(mainConfig, others) {
  const rest = [...others]
    .filter((g) => g.id !== MAIN)
    .sort((a, b) => (a.groupName || '').localeCompare(b.groupName || '', 'th'));
  return [{ ...(mainConfig || {}), id: MAIN }, ...rest];
}

/** ชื่อแสดงของก๊วน */
export const groupTitle = (g) => (g?.groupName ? `ก๊วน ${g.groupName}` : 'ตบกัน');

/** key ใน localStorage ของ "ฉันคือใคร" — ก๊วนแรกใช้ key เดิม (เครื่องที่เลือกชื่อไว้แล้วไม่ต้องเลือกใหม่) */
export const memberKey = (gid) => (gid === MAIN ? 'badminton.memberId' : `badminton.memberId.${gid}`);

/**
 * ลบก๊วน gid แล้ว co-admin คนไหนต้องเอาก๊วนนี้ออกจาก groups
 * @returns {{id: string, groups: string[]}[]} (groups อาจว่าง = ไม่ได้ดูแลก๊วนไหนแล้ว)
 */
export function adminsAfterGroupDelete(admins, gid) {
  return admins
    .filter((a) => a.role !== 'owner' && Array.isArray(a.groups) && a.groups.includes(gid))
    .map((a) => ({ id: a.id, groups: a.groups.filter((x) => x !== gid) }));
}

/** คำเรียกสิทธิ์บนหน้าจอ (ค่าในฐานข้อมูลยังเป็น 'owner' / 'coadmin') */
export const roleName = (role) => (role === 'owner' ? 'แอดมินหลัก' : 'แอดมินก๊วน');
