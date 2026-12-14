// อ่านยอดค้างจ่ายข้ามรอบ (getDocs ตอนเปิดหน้า — ไม่ฟังสด)
// sessions: orderBy createdAt + limit (ไม่ต้องสร้าง composite index) แล้วกรองก๊วน/ปิดแล้วในเครื่อง
import { db, collection, doc, getDoc, getDocs, query, orderBy, limit } from './firebase.js';
import { recentClosed, owedItem, owedByPerson } from './owed.js';

const SNAP = { serverTimestamps: 'estimate' };

/** รอบที่ปิดแล้ว 10 รอบล่าสุดของก๊วน */
export async function loadRecentClosed(gid) {
  const snap = await getDocs(query(collection(db, 'sessions'), orderBy('createdAt', 'desc'), limit(30)));
  return recentClosed(snap.docs.map((d) => ({ id: d.id, ...d.data(SNAP) })), gid);
}

/** ยอดค้างของฉัน (ไม่นับรอบ exceptSid) — อ่าน entry ตัวเองรอบละ 1 doc */
export async function loadMyOwed(gid, memberId, exceptSid = null) {
  const sessions = (await loadRecentClosed(gid)).filter((s) => s.id !== exceptSid);
  const items = await Promise.all(sessions.map(async (s) => {
    const e = await getDoc(doc(db, 'sessions', s.id, 'entries', memberId));
    return e.exists() ? owedItem(s, { id: e.id, ...e.data(SNAP) }) : null;
  }));
  return items.filter(Boolean);
}

/** ยอดค้างรวมต่อคน (admin) — อ่าน entries ทั้งรอบ */
export async function loadOwedByPerson(gid) {
  const sessions = await loadRecentClosed(gid);
  const list = await Promise.all(sessions.map(async (session) => {
    const snap = await getDocs(collection(db, 'sessions', session.id, 'entries'));
    return { session, entries: snap.docs.map((d) => ({ id: d.id, ...d.data(SNAP) })) };
  }));
  return owedByPerson(list);
}
