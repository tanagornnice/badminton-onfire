// ลบรอบ (Week 4, admin เท่านั้น — rules: sessions + subcollection เขียนได้เฉพาะ admin)
// Firestore ไม่ลบ subcollection ให้เอง → ลบ entries / games / courtLocks ก่อน แล้วลบตัวรอบใน batch สุดท้าย
// รอบปกติ (≤ ~60 docs) จบใน batch เดียว = ลบพร้อมกันทั้งหมดหรือไม่ลบเลย
import { db, doc, collection, getDocs, writeBatch } from './firebase.js';

const SUBCOLLECTIONS = ['entries', 'games', 'courtLocks', 'guesses'];
const BATCH_LIMIT = 450; // Firestore จำกัด 500 ต่อ batch — เผื่อไว้

export class DeleteBlocked extends Error {}

/**
 * @returns {Promise<{deleted: number}>} จำนวน doc ที่ลบ (รวมตัวรอบ)
 * @throws {DeleteBlocked} ถ้ายังมีเกมกำลังเล่น (เช็คกับ server ตอนกด)
 */
export async function deleteSession(sid) {
  const snaps = await Promise.all(SUBCOLLECTIONS.map((c) => getDocs(collection(db, 'sessions', sid, c))));
  const [, games] = snaps;
  const playing = games.docs.filter((d) => d.data().status === 'playing').length;
  if (playing) throw new DeleteBlocked(`ยังมี ${playing} เกมกำลังเล่น — จบหรือยกเลิกเกมก่อนลบรอบ`);

  const refs = snaps.flatMap((s) => s.docs.map((d) => d.ref));
  refs.push(doc(db, 'sessions', sid)); // ตัวรอบต้องอยู่ batch สุดท้าย (ถ้าพังกลางทาง รอบยังอยู่ ลบซ้ำได้)
  for (let i = 0; i < refs.length; i += BATCH_LIMIT) {
    const b = writeBatch(db);
    refs.slice(i, i + BATCH_LIMIT).forEach((r) => b.delete(r));
    await b.commit();
  }
  return { deleted: refs.length };
}
