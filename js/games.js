// สร้าง / จบ / ยกเลิกเกม (Firestore) — ใช้ร่วมกันระหว่างหน้า admin และหน้าคิวสด
// กันจัดซ้ำ (Q1-A): สร้างเกมใน transaction → อ่านล็อกคอร์ท + entries ของ 4 คนก่อนเขียน
//   ถ้า admin 2 คนกดพร้อมกัน Firestore จะ retry transaction ของคนช้ากว่า แล้วเจอว่าคอร์ท/คนไม่ว่าง → ยกเลิก
import {
  db, doc, collection, runTransaction, writeBatch, serverTimestamp, updateDoc,
} from './firebase.js';

const entryRef = (sid, id) => doc(db, 'sessions', sid, 'entries', id);
const lockRef = (sid, court) => doc(db, 'sessions', sid, 'courtLocks', String(court));
const gameRef = (sid, gid) => doc(db, 'sessions', sid, 'games', gid);

/** ข้อผิดพลาดที่ตั้งใจแสดงให้ admin อ่าน */
export class GameConflict extends Error {}

/**
 * สร้างเกมใหม่ (admin เท่านั้น)
 * @returns {Promise<string>} id ของเกม
 */
export async function createGame(sid, court, teamA, teamB, { teamAId = null, teamBId = null } = {}) {
  const players = [...teamA, ...teamB];
  if (players.length !== 4 || new Set(players).size !== 4) throw new GameConflict('ต้องเลือก 4 คนที่ไม่ซ้ำกัน');
  const newGame = doc(collection(db, 'sessions', sid, 'games'));

  await runTransaction(db, async (tx) => {
    // อ่านทั้งหมดก่อนเขียน (ข้อบังคับของ transaction)
    const sessionSnap = await tx.get(doc(db, 'sessions', sid));
    const lockSnap = await tx.get(lockRef(sid, court));
    const entrySnaps = await Promise.all(players.map((id) => tx.get(entryRef(sid, id))));

    const session = sessionSnap.data();
    if (!session || session.status !== 'open') throw new GameConflict('รอบนี้ปิดแล้ว');
    const c = (session.courts || []).find((x) => x.id === court);
    if (!c?.active) throw new GameConflict(`คอร์ท ${court} ปิดอยู่`);
    if (lockSnap.exists() && lockSnap.data().gameId) throw new GameConflict(`คอร์ท ${court} มีเกมอยู่แล้ว`);
    for (const snap of entrySnaps) {
      const e = snap.data();
      if (!e) throw new GameConflict('ไม่พบผู้เล่นบางคน');
      if (e.status !== 'arrived') throw new GameConflict(`${e.name} ไม่ได้อยู่ในคิว (${e.status})`);
      if (e.currentGame) throw new GameConflict(`${e.name} กำลังเล่นอยู่อีกคอร์ท`);
    }

    tx.set(newGame, {
      court, teamA, teamB, status: 'playing',
      startedAt: serverTimestamp(), endedAt: null, endedBy: null,
      // โหมดทีมคงที่: เก็บ id ทีมไว้คำนวณสถานะคอร์ท/คิวทีม
      ...(teamAId ? { teamAId } : {}), ...(teamBId ? { teamBId } : {}),
    });
    tx.set(lockRef(sid, court), { gameId: newGame.id });
    for (const id of players) tx.update(entryRef(sid, id), { currentGame: newGame.id });
  });
  return newGame.id;
}

/**
 * จบเกม (ใครก็กดได้ — rules บังคับให้ทำครบใน batch เดียว)
 * game done + ปลดล็อกคอร์ท + 4 คน: ล้าง currentGame, waitSince = ตอนนี้ (กลับเข้าคิว)
 * @param {{score: {scoreA:number, scoreB:number, scoreA2?:number, scoreB2?:number}|null, winner: 'A'|'B'|'draw'|null}|null} [result]
 *   score null = ไม่กรอกสกอร์; เซ็ต 2 เขียนเมื่อมี; winner เขียนลงเกมเมื่อไม่เป็น null (โหมดทีม / 'draw' = 2 เซ็ตเสมอ)
 */
export function endGame(sid, game, uid, result = null) {
  const score = result?.score ?? null;
  const winner = result?.winner ?? null;
  const b = writeBatch(db);
  b.update(gameRef(sid, game.id), {
    status: 'done', endedAt: serverTimestamp(), endedBy: uid,
    ...(score ? { scoreA: score.scoreA, scoreB: score.scoreB } : {}),
    ...(score?.scoreA2 != null ? { scoreA2: score.scoreA2, scoreB2: score.scoreB2 } : {}),
    ...(winner ? { winner } : {}),
  });
  b.update(lockRef(sid, game.court), { gameId: null });
  for (const id of [...game.teamA, ...game.teamB]) {
    b.update(entryRef(sid, id), { currentGame: null, waitSince: serverTimestamp() });
  }
  return b.commit();
}

/**
 * ยกเลิกเกม (admin — กดผิด/จัดผิด): ลบเกม ไม่นับเป็นเกมที่เล่น
 * 4 คนกลับเข้าคิว โดยคง waitSince เดิม (ไม่เสียลำดับ)
 */
export function cancelGame(sid, game) {
  const b = writeBatch(db);
  b.delete(gameRef(sid, game.id));
  b.set(lockRef(sid, game.court), { gameId: null });
  for (const id of [...game.teamA, ...game.teamB]) b.update(entryRef(sid, id), { currentGame: null });
  return b.commit();
}

/**
 * admin แก้/เติม/ลบสกอร์ของเกมที่จบแล้ว (score null = ลบสกอร์)
 * เซ็ต 2: เขียนค่า หรือ null เมื่อ score ไม่มีเซ็ต 2 (ลบเซ็ต 2 ทิ้งได้)
 * winner: undefined = ไม่แตะ field winner; 'A'|'B'|'draw'|null = เขียนพร้อมสกอร์ในการอัปเดตเดียวกัน
 */
export function setScore(sid, gameId, score, winner = undefined) {
  return updateDoc(gameRef(sid, gameId), {
    ...(score ? { scoreA: score.scoreA, scoreB: score.scoreB } : { scoreA: null, scoreB: null }),
    ...(score?.scoreA2 != null ? { scoreA2: score.scoreA2, scoreB2: score.scoreB2 } : { scoreA2: null, scoreB2: null }),
    ...(winner !== undefined ? { winner } : {}),
  });
}

/** ข้อความ error สำหรับ toast */
export function gameErrorMessage(err) {
  if (err instanceof GameConflict) return err.message;
  if (err?.code === 'permission-denied') return 'ไม่มีสิทธิ์ทำรายการนี้';
  return err?.message || String(err);
}
