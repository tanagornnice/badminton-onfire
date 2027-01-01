// ลบก๊วน (owner เท่านั้น, ลบก๊วนแรกไม่ได้ — rules: groups/{g} delete)
// ลบทั้งหมดของก๊วน: ทุกรอบ (พร้อมรายชื่อ/เกม/คอร์ท) → สมาชิก → เอาก๊วนออกจาก co-admin → ตัวก๊วนเป็นอย่างสุดท้าย
// ถ้าพังกลางทาง ตัวก๊วนยังอยู่ กดลบซ้ำได้
import { db, doc, collection, getDocs, query, where, writeBatch } from './firebase.js';
import { MAIN, inGroup, adminsAfterGroupDelete } from './groups.js';
import { deleteSession, DeleteBlocked } from './session-delete.js';
import { formatThaiDate } from './line-text.js';

const BATCH_LIMIT = 450;
const PHOTO_BATCH = 5;   // rules อ่าน doc สมาชิกต่อรูป — batch หนึ่งอ่านได้รวมไม่เกิน 20 ครั้ง

/** นับของในก๊วน (ไว้บอกในกล่องยืนยัน) */
export async function countGroupData(gid) {
  const [sessions, members] = await Promise.all([
    getDocs(collection(db, 'sessions')), getDocs(collection(db, 'members')),
  ]);
  return {
    sessions: sessions.docs.filter((d) => inGroup(gid)(d.data())).length,
    members: members.docs.filter((d) => inGroup(gid)(d.data())).length,
  };
}

/**
 * @throws {DeleteBlocked} ก๊วนแรก / มีเกมกำลังเล่นอยู่ในรอบไหน
 */
export async function deleteGroup(gid) {
  if (!gid || gid === MAIN) throw new DeleteBlocked('ลบก๊วนแรกไม่ได้');
  const [sessions, members, admins, locks] = await Promise.all([
    getDocs(collection(db, 'sessions')), getDocs(collection(db, 'members')), getDocs(collection(db, 'admins')),
    getDocs(query(collection(db, 'joinLocks'), where('gid', '==', gid))),
  ]);
  const mySessions = sessions.docs.filter((d) => inGroup(gid)(d.data()));
  // เช็คก่อนลบอะไรเลย: รอบที่มีเกมกำลังเล่น
  for (const s of mySessions) {
    const playing = (await getDocs(collection(db, 'sessions', s.id, 'games'))).docs
      .filter((g) => g.data().status === 'playing').length;
    if (playing) throw new DeleteBlocked(`รอบ ${formatThaiDate(s.data().date)} ยังมี ${playing} เกมกำลังเล่น — จบหรือยกเลิกเกมก่อนลบก๊วน`);
  }
  for (const s of mySessions) await deleteSession(s.id);

  const myMembers = members.docs.filter((d) => inGroup(gid)(d.data()));
  // รูปโปรไฟล์ต้องลบก่อนตัวสมาชิก (rules เช็คสิทธิ์จาก doc สมาชิก)
  const photos = myMembers.map((d) => doc(db, 'memberPhotos', d.id));
  for (let i = 0; i < photos.length; i += PHOTO_BATCH) {
    const b = writeBatch(db);
    photos.slice(i, i + PHOTO_BATCH).forEach((r) => b.delete(r));
    await b.commit();
  }
  const refs = myMembers.map((d) => d.ref);
  const adminUpdates = adminsAfterGroupDelete(admins.docs.map((d) => ({ id: d.id, ...d.data() })), gid);
  const ops = [
    ...refs.map((r) => (b) => b.delete(r)),
    ...adminUpdates.map((a) => (b) => b.update(doc(db, 'admins', a.id), { groups: a.groups })),
    ...locks.docs.map((d) => (b) => b.delete(d.ref)),
    (b) => b.delete(doc(db, 'joinCodes', gid)),
    (b) => b.delete(doc(db, 'groups', gid)),   // ต้องอยู่ batch สุดท้าย
  ];
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const b = writeBatch(db);
    ops.slice(i, i + BATCH_LIMIT).forEach((op) => op(b));
    await b.commit();
  }
  return { sessions: mySessions.length, members: refs.length, admins: adminUpdates.length };
}
