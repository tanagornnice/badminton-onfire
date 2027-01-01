// เข้าร่วมก๊วนเองผ่านลิงก์เชิญ — เขียนชื่อใหม่ + ตัวล็อก joinLocks/{ก๊วน}_{lineKey} (ก๊วนละ 1 ชื่อต่อ LINE; joinByLink ใน firestore.rules)
// ตัดสินว่าเข้าได้ไหมก่อนถามฐานข้อมูล: joinStep ใน js/person.js
import { db, collection, doc, getDocFromServer, runTransaction, serverTimestamp } from './firebase.js';
import { claimDevice } from './device-data.js';
import { groupIdOf } from './groups.js';
import { joinDoc } from './person.js';

const putLock = (w, gid, line, mid) => w.set(doc(db, 'joinLocks', `${gid}_${line}`), { gid, line, mid, at: serverTimestamp() });

/**
 * ใช้ชื่อ mid ของก๊วนอื่นเข้าก๊วน gid — อ่านชื่อเดิมสด ๆ เพราะฐานข้อมูลเทียบว่าตรงกันทุกอย่าง
 * error.why = 'claim' → ติดที่ก๊วนเดิม (ยังจำเครื่องนี้ไม่ได้) ไม่ใช่ก๊วนใหม่
 */
export async function joinGroup(mid, gid, uid) {
  const src = doc(db, 'members', mid), ref = doc(collection(db, 'members'));
  // แอดมินเพิ่งล้างเครื่อง (ที่จำในเครื่องอาจยังเป็นของเก่า) → จำเครื่องนี้กับชื่อเดิมก่อน
  if (!(await getDocFromServer(src)).data()?.uids?.length) {
    await claimDevice(mid, uid).catch((err) => { throw Object.assign(err, { why: 'claim' }); });
  }
  return runTransaction(db, async (tx) => {
    const from = await tx.get(src);
    const data = joinDoc({ ...from.data(), id: mid }, gid);
    tx.set(ref, { ...data, createdAt: serverTimestamp() });
    putLock(tx, gid, data.lineKey, ref.id);
  });
}

/** แอดมินปิดใช้งาน / ลบข้อมูล → LINE นี้เข้าร่วมก๊วนเองซ้ำไม่ได้ (แอดมินเพิ่มให้ใหม่ได้) — ใส่ใน batch เดียวกัน */
export const lockJoin = (batch, m) => { if (m.lineKey) putLock(batch, groupIdOf(m), m.lineKey, ''); };
