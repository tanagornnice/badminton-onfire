// เขียนตัวนับลูกขนไก่ (ตัดชื่อเป็นตัวอักษร ไม่ตัดอีโมจิกลางตัว) (sessions/{sid}.shuttlesUsed) — กติกาฝั่ง rules: ทีละ ±1, รอบเปิด, ≥ 0
import { db, doc, updateDoc, increment, serverTimestamp } from './firebase.js';

/**
 * @param {string} sid
 * @param {1|-1} delta
 * @param {{uid:string, name:string}} who
 */
export function bumpShuttle(sid, delta, { uid, name }) {
  return updateDoc(doc(db, 'sessions', sid), {
    shuttlesUsed: increment(delta),
    shuttleLast: { by: uid, name: [...String(name || 'ใครสักคน')].slice(0, 30).join(''), delta, at: serverTimestamp() },
  });
}
