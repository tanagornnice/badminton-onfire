// listener ของรอบ / entries (ใช้ร่วมกันระหว่างหน้าสมาชิกและหน้า admin)
import { db, doc, collection, query, where, onSnapshot } from './firebase.js';

// serverTimestamps: 'estimate' → signedAt ที่ยังรอ server ได้ค่าประมาณจากเครื่อง (ไม่เป็น null)
// ทำให้คนที่เพิ่งกดลงชื่อ ไปอยู่ท้ายรายชื่อทันที ไม่กระโดดไปมา
const SNAP = { serverTimestamps: 'estimate' };

/** ฟัง doc ของรอบ: cb(session | null) */
export function watchSession(sid, cb, onError) {
  return onSnapshot(
    doc(db, 'sessions', sid),
    (snap) => cb(snap.exists() ? { id: snap.id, ...snap.data(SNAP) } : null),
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
 * ฟังรอบที่เปิดอยู่ทั้งหมด เรียงตามวันที่+เวลา (เรียงฝั่ง client เพื่อไม่ต้องสร้าง composite index)
 * cb(sessions[])
 */
export function watchOpenSessions(cb, onError) {
  return onSnapshot(
    query(collection(db, 'sessions'), where('status', '==', 'open')),
    (snap) => cb(snap.docs
      .map((d) => ({ id: d.id, ...d.data(SNAP) }))
      .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`))),
    onError,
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
