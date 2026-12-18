// ผูกเครื่องกับชื่อ (ดู js/device.js) — อ่าน/เขียน members.uids และ deviceRequests/{uid}
import {
  db, doc, collection, query, where, setDoc, updateDoc, deleteDoc, onSnapshot, getDocs, writeBatch,
  arrayUnion, deleteField, serverTimestamp,
} from './firebase.js';
import { MAX_DEVICES } from './device.js';

const memberRef = (mid) => doc(db, 'members', mid);
const requestRef = (uid) => doc(db, 'deviceRequests', uid);
const fromSnap = (d) => ({ uid: d.id, mid: d.data().mid, at: d.data().at?.toMillis?.() ?? null });

/** ชื่อผูก LINE แล้วแต่ยังไม่จำเครื่อง → จำเครื่องนี้ */
export const claimDevice = (mid, uid) => updateDoc(memberRef(mid), { uids: [uid] });

/** เครื่องใหม่ขอใช้ชื่อ */
export const askDevice = (uid, mid) => setDoc(requestRef(uid), { mid, at: serverTimestamp() });

/** คำขอของเครื่องนี้ (null = ไม่มี) */
export const watchMyRequest = (uid, cb) => onSnapshot(requestRef(uid),
  (s) => cb(s.exists() ? fromSnap(s) : null), (err) => { console.warn('อ่านคำขอไม่สำเร็จ:', err); cb(null); });

/** คำขอเครื่องใหม่ของชื่อพวกนี้ */
export function watchRequests(mids, cb) {
  if (!mids.length) { cb([]); return () => {}; }
  return onSnapshot(query(collection(db, 'deviceRequests'), where('mid', 'in', mids.slice(0, 30))),
    (snap) => cb(snap.docs.map(fromSnap)), (err) => console.warn('อ่านคำขอเครื่องใหม่ไม่สำเร็จ:', err));
}

/** อนุญาต: เพิ่มเครื่องให้ทุกชื่อใน mids แล้วลบคำขอ (batch เดียว) */
export function approveDevice(mids, newUid) {
  const b = writeBatch(db);
  for (const mid of mids) b.update(memberRef(mid), { uids: arrayUnion(newUid) });
  b.delete(requestRef(newUid));
  return b.commit();
}

/** ไม่อนุญาต / ยกเลิกคำขอ */
export const dropRequest = (uid) => deleteDoc(requestRef(uid));

/** admin ล้างเครื่องทั้งหมดของชื่อนี้ → เครื่องแรกที่เปิดหลังจากนี้ได้ไป */
export const clearDevices = (mid) => updateDoc(memberRef(mid), { uids: deleteField() });

/** เชื่อมแอปหน้าโฮม (ยืนยันจากแอป LINE ที่ใช้ชื่ออยู่แล้ว): เพิ่มแอปหน้าโฮมเป็นอีกเครื่องของทุกชื่อของ LINE นี้ */
export async function addPairedDevice(lineKey, myUid, newUid) {
  const snap = await getDocs(query(collection(db, 'members'), where('lineKey', '==', lineKey)));
  const mids = snap.docs.filter((d) => {
    const uids = d.data().uids ?? [];
    return uids.includes(myUid) && !uids.includes(newUid) && uids.length < MAX_DEVICES;
  }).map((d) => d.id);
  if (!mids.length) return 0;
  const b = writeBatch(db);
  for (const mid of mids) b.update(memberRef(mid), { uids: arrayUnion(newUid) });
  await b.commit();
  return mids.length;
}
