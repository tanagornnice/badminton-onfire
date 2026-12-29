// เขียนตัวนับลูกขนไก่ (ตัดชื่อเป็นตัวอักษร ไม่ตัดอีโมจิกลางตัว) (sessions/{sid}.shuttlesUsed) — กติกาฝั่ง rules: ทีละ ±1, รอบเปิด, ≥ 0
import { db, doc, updateDoc, increment, serverTimestamp } from './firebase.js';

/**
 * @param {string} sid
 * @param {1|-1} delta
 * @param {{uid:string, name:string, mid?:string}} who  จาก shuttleBy() — mid = รหัสสมาชิก (admin ไม่ต้องมี)
 */
export function bumpShuttle(sid, delta, { uid, name, mid }) {
  return updateDoc(doc(db, 'sessions', sid), {
    shuttlesUsed: increment(delta),
    shuttleLast: { by: uid, ...(mid ? { mid } : {}), name: [...String(name || 'ใครสักคน')].slice(0, 30).join(''), delta, at: serverTimestamp() },
  });
}
