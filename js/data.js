// listener ของรอบ / entries (ใช้ร่วมกันระหว่างหน้าสมาชิกและหน้า admin)
import { db, doc, collection, query, where, onSnapshot } from './firebase.js';
import { inGroup } from './groups.js';
import { rememberRound } from './header.js';

/** ฟังสมาชิกทุกก๊วน: cb(members[]) */
export const watchAllMembers = (cb, onError) => onSnapshot(
  collection(db, 'members'), (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);

/** ฟังสมาชิกของก๊วน gid: cb(members[]) — กรองฝั่ง client (สมาชิกเดิมไม่มี groupId) */
export const watchMembers = (gid, cb, onError) => watchAllMembers((list) => cb(list.filter(inGroup(gid))), onError);

// serverTimestamps: 'estimate' → signedAt ที่ยังรอ server ได้ค่าประมาณจากเครื่อง (ไม่เป็น null)
// ทำให้คนที่เพิ่งกดลงชื่อ ไปอยู่ท้ายรายชื่อทันที ไม่กระโดดไปมา
const SNAP = { serverTimestamps: 'estimate' };

/** ฟัง doc ของรอบ: cb(session | null) */
export function watchSession(sid, cb, onError) {
  return onSnapshot(
    doc(db, 'sessions', sid),
    (snap) => {
      const session = snap.exists() ? { id: snap.id, ...snap.data(SNAP) } : null;
      rememberRound(session);   // หัวจอโชว์วันเวลาของรอบที่เปิดดู
      cb(session);
    },
    onError,
  );
}

/** ฟัง entries ทั้งหมดของรอบ: cb(entries[]) */
export function watchEntries(sid, cb, onError) {
  return onSnapshot(
    collection(db, 'sessions', sid, 'entries'),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data(SNAP) }))),
    onError,
  );
}

/**
 * ฟังรอบที่เปิดอยู่ของก๊วน gid เรียงตามวันที่+เวลา
 * กรองก๊วน + เรียงฝั่ง client: รอบเดิมไม่มี groupId (= ก๊วนแรก) จึง query ด้วย groupId ไม่ได้
 * cb(sessions[])
 */
export function watchOpenSessions(gid, cb, onError) {
  return onSnapshot(
    query(collection(db, 'sessions'), where('status', '==', 'open')),
    (snap) => cb(snap.docs
      .map((d) => ({ id: d.id, ...d.data(SNAP) }))
      .filter(inGroup(gid))
      .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`))),
    onError,
  );
}

/** ฟังคำทายของรอบ: cb(guesses[]) — โหลดไม่ได้ก็แค่ไม่มีช่องทาย ไม่รบกวนหน้าหลัก */
export function watchGuesses(sid, cb) {
  return onSnapshot(
    collection(db, 'sessions', sid, 'guesses'),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data(SNAP) }))),
    (err) => console.warn('โหลดคำทายไม่สำเร็จ:', err),
  );
}

/** ฟัง games ทั้งหมดของรอบ: cb(games[]) */
export function watchGames(sid, cb, onError) {
  return onSnapshot(
    collection(db, 'sessions', sid, 'games'),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data(SNAP) }))),
    onError,
  );
}
