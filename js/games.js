// สร้าง / จบ / ยกเลิกเกม (Firestore) — ใช้ร่วมกันระหว่างหน้า admin และหน้าคิวสด
// กันจัดซ้ำ (Q1-A): สร้างเกมใน transaction → อ่านล็อกคอร์ท + entries ของ 4 คนก่อนเขียน
//   ถ้า admin 2 คนกดพร้อมกัน Firestore จะ retry transaction ของคนช้ากว่า แล้วเจอว่าคอร์ท/คนไม่ว่าง → ยกเลิก
// ออฟไลน์: transaction ใช้ไม่ได้ → ตรวจจากข้อมูลในเครื่องแล้วเขียนเป็น batch (กันได้เฉพาะในเครื่องนี้ — ให้เครื่องเดียวจัดคิว)
import {
  db, doc, collection, runTransaction, writeBatch, serverTimestamp, updateDoc,
  Timestamp, getDocFromCache, getDocsFromCache,
} from './firebase.js';
import { outbox } from './outbox.js';
import { roundTally, withScore } from './tally.js';
import { gameProblem } from './queue-state.js';

const TX_WAIT_MS = 5000;   // เกินนี้ถือว่าไม่มีเน็ต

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

  const data = (startedAt) => ({
    court, teamA, teamB, status: 'playing',
    startedAt, endedAt: null, endedBy: null,
    // โหมดทีมคงที่: เก็บ id ทีมไว้คำนวณสถานะคอร์ท/คิวทีม
    ...(teamAId ? { teamAId } : {}), ...(teamBId ? { teamBId } : {}),
  });
  const writeTo = (w, startedAt) => {
    w.set(newGame, data(startedAt));
    w.set(lockRef(sid, court), { gameId: newGame.id });
    for (const id of players) w.update(entryRef(sid, id), { currentGame: newGame.id });
  };
  const check = (p) => { const why = gameProblem({ ...p, court }); if (why) throw new GameConflict(why); };

  /** ใช้ id เกมเดิม: ถ้า transaction ไปถึง server แล้วแต่คำตอบหาย การเขียนซ้ำก็ได้เกมเดียว */
  async function startLocally() {
    const [session, games, ...entries] = await Promise.all([
      getDocFromCache(doc(db, 'sessions', sid)), getDocsFromCache(collection(db, 'sessions', sid, 'games')),
      ...players.map((id) => getDocFromCache(entryRef(sid, id))),
    ]);
    check({
      session: session.data(), players: entries.map((s) => s.data()),
      courtBusy: games.docs.some((g) => g.id !== newGame.id && g.data().status === 'playing' && g.data().court === court),
    });
    const b = writeBatch(db);
    writeTo(b, Timestamp.now());
    outbox.later(b.commit());
    return newGame.id;
  }
  if (outbox.offline()) return startLocally();

  let abandoned = false;
  const tx = runTransaction(db, async (tx) => {
    // อ่านทั้งหมดก่อนเขียน (ข้อบังคับของ transaction)
    const sessionSnap = await tx.get(doc(db, 'sessions', sid));
    const lockSnap = await tx.get(lockRef(sid, court));
    const entrySnaps = await Promise.all(players.map((id) => tx.get(entryRef(sid, id))));

    if (abandoned) throw new GameConflict('เริ่มเกมจากเครื่องไปแล้ว');
    check({
      session: sessionSnap.data(), players: entrySnaps.map((s) => s.data()),
      courtBusy: Boolean(lockSnap.exists() && lockSnap.data().gameId),
    });
    writeTo(tx, serverTimestamp());
  }).then(() => 'ok');
  tx.catch(() => {});   // จบทีหลังตอนเลิกรอแล้ว → ไม่ต้องแจ้ง
  let timer;
  const slow = new Promise((resolve) => { timer = setTimeout(resolve, TX_WAIT_MS, 'slow'); });
  try {
    if (await Promise.race([tx, slow]) === 'ok') return newGame.id;
  } catch (err) {
    if (err instanceof GameConflict || (!outbox.offline() && err?.code !== 'unavailable' && err?.code !== 'deadline-exceeded')) throw err;
  } finally { clearTimeout(timer); }
  abandoned = true;
  return startLocally();
}

/** ครบทั้ง 4 ช่องเสมอ — เซ็ตที่ไม่มี = null (ลบของเดิมทิ้ง) */
const scoreFields = (score) => ({
  scoreA: score?.scoreA ?? null, scoreB: score?.scoreB ?? null,
  scoreA2: score?.scoreA2 ?? null, scoreB2: score?.scoreB2 ?? null,
});

/**
 * จบเกม (คนในเกมหรือ admin — rules ตรวจจากเครื่องของ 4 คน และบังคับให้ทำครบใน batch เดียว)
 * game done + ปลดล็อกคอร์ท + 4 คน: ล้าง currentGame, waitSince = ตอนนี้ (กลับเข้าคิว)
 * @param {{score: {scoreA:number, scoreB:number, scoreA2?:number, scoreB2?:number}|null, winner: 'A'|'B'|'draw'|null}|null} [result]
 * @param [at]  เวลาจบ — admin ตอนออฟไลน์ส่งเวลาเครื่องได้ (stamp() ใน offline.js); สมาชิกต้องเป็นเวลา server
 *   score null = ไม่กรอกสกอร์; เซ็ต 2 เขียนเมื่อมี; winner เขียนลงเกมเมื่อไม่เป็น null (โหมดทีม / เลือกฝั่งที่ชนะโดยไม่ใส่สกอร์ / 'draw' = 2 เซ็ตเสมอ)
 */
export function endGame(sid, game, uid, result = null, at = serverTimestamp()) {
  const score = result?.score ?? null;
  const winner = result?.winner ?? null;
  const b = writeBatch(db);
  b.update(gameRef(sid, game.id), {
    status: 'done', endedAt: at, endedBy: uid,
    // มีสกอร์ที่บันทึกไว้ระหว่างเกม → เขียนทับให้ตรงกับที่เห็นในกล่อง (ลบเซ็ตออกก่อนจบได้)
    ...(score || game.scoreA != null ? scoreFields(score) : {}),
    ...(winner ? { winner } : {}),
  });
  b.update(lockRef(sid, game.court), { gameId: null });
  for (const id of [...game.teamA, ...game.teamB]) {
    b.update(entryRef(sid, id), { currentGame: null, waitSince: at });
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
 * แก้/เติม/ลบสกอร์ (score null = ลบ) — เกมที่กำลังเล่น: คนในเกมก็ได้, เกมที่จบแล้ว: admin (คนในเกมเติมได้ครั้งเดียวถ้ายังไม่มี)
 * เซ็ต 2: เขียนค่า หรือ null เมื่อ score ไม่มีเซ็ต 2 (ลบเซ็ต 2 ทิ้งได้)
 * winner: undefined = ไม่แตะ field winner; 'A'|'B'|'draw'|null = เขียนพร้อมสกอร์ในการอัปเดตเดียวกัน
 */
export function setScore(sid, gameId, score, winner = undefined) {
  return updateDoc(gameRef(sid, gameId), {
    ...scoreFields(score),
    ...(winner !== undefined ? { winner } : {}),
  });
}

/** admin แก้สกอร์ของรอบที่ปิดแล้ว: เขียนสกอร์ + ผลย่อของรอบพร้อมกัน (เหรียญไม่เพี้ยนจากสกอร์จริง) */
export function setClosedScore(sid, gameId, score, winner, { entries, games }) {
  const b = writeBatch(db);
  b.update(gameRef(sid, gameId), { ...scoreFields(score), winner });
  b.update(doc(db, 'sessions', sid), { tally: roundTally(entries, withScore(games, gameId, score, winner)) });
  return b.commit();
}

/** ข้อความ error สำหรับ toast */
export function gameErrorMessage(err) {
  if (err instanceof GameConflict) return err.message;
  if (err?.code === 'permission-denied') return 'ไม่มีสิทธิ์ทำรายการนี้';
  return err?.message || String(err);
}
