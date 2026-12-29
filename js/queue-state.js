// สถานะคิวหน้างาน (pure — ไม่มี Firebase import, ทดสอบใน Node ได้)
// กติกา (spec ข้อ 4 Derived):
//   gamesPlayed    = จำนวน games ที่ status=='done' และมี entryId อยู่
//   effectiveGames = gameOffset + gamesPlayed
//   busy           = อยู่ใน game ที่ status=='playing'
//   available      = status=='arrived' และไม่ busy
// มาสาย (Decisions + Q4): gameOffset ตอน check-in = ค่าต่ำสุดของ effectiveGames
//   ของคนที่ "มาแล้ว" หรือ "พัก" (ไม่นับ "กลับแล้ว") — ไม่มีใครเลย = 0
import { toMillis } from './roster.js';
import { byThaiName } from './names.js';
import { courtLabel } from './courts.js';

const ON_SITE = new Set(['arrived', 'resting']);

const playersOf = (g) => [...(g.teamA || []), ...(g.teamB || [])];

/** Map entryId → จำนวนเกมที่เล่นจบแล้ว */
export function gamesPlayedMap(games) {
  const m = new Map();
  for (const g of games) {
    if (g.status !== 'done') continue;
    for (const id of playersOf(g)) m.set(id, (m.get(id) || 0) + 1);
  }
  return m;
}

/** Map entryId → id ของเกมที่กำลังเล่นอยู่ */
export function playingMap(games) {
  const m = new Map();
  for (const g of games) {
    if (g.status !== 'playing') continue;
    for (const id of playersOf(g)) m.set(id, g.id);
  }
  return m;
}

/**
 * สร้างสถานะคิวทั้งหมดของรอบ
 * @param {Array} entries  entries ของรอบ (มี id)
 * @param {Array} games    games ของรอบ (มี id)
 * @returns {{
 *   people: Map<string, object>,   // entryId → ข้อมูลคิวของคนนั้น
 *   available: Array,              // พร้อมเล่น เรียง effectiveGames ↑, waitSince ↑ (รอนานก่อน)
 *   playing: Array,                // games ที่ status=='playing' เรียงตามคอร์ท
 *   resting: Array, left: Array, notArrived: Array,
 * }}
 */
export function buildQueue(entries, games) {
  const played = gamesPlayedMap(games);
  const playing = playingMap(games);
  const people = new Map();
  for (const e of entries) {
    const gamesPlayed = played.get(e.id) || 0;
    // busy: อยู่ในเกมที่กำลังเล่น (จาก games) หรือ currentGame ยังไม่ถูกล้าง (กันข้อมูลยังมาไม่ครบ)
    const gameId = playing.get(e.id) || e.currentGame || null;
    people.set(e.id, {
      ...e,
      gamesPlayed,
      effectiveGames: (Number.isInteger(e.gameOffset) ? e.gameOffset : 0) + gamesPlayed,
      busy: gameId != null,
      gameId,
      waitMs: toMillis(e.waitSince),
    });
  }
  const list = [...people.values()];
  const available = list
    .filter((p) => p.status === 'arrived' && !p.busy)
    .sort(compareQueue);
  return {
    people,
    available,
    playing: games.filter((g) => g.status === 'playing').sort((a, b) => a.court - b.court),
    resting: list.filter((p) => p.status === 'resting'),
    left: list.filter((p) => p.status === 'left'),
    notArrived: list.filter((p) => p.status === 'signed'),
  };
}

/** ลำดับคิว: เล่นน้อยก่อน → รอนานก่อน → id (ให้ผลคงที่) */
export function compareQueue(a, b) {
  return (a.effectiveGames - b.effectiveGames)
    || (a.waitMs - b.waitMs)
    || String(a.id).localeCompare(String(b.id));
}

/**
 * gameOffset สำหรับคนที่กำลัง check-in ครั้งแรก
 * = ค่าต่ำสุดของ effectiveGames ของคนอื่นที่ "มาแล้ว"/"พัก" (ไม่นับตัวเอง), ไม่มีใคร = 0
 */
export function checkInOffset(entries, games, selfId) {
  const played = gamesPlayedMap(games);
  let min = Infinity;
  for (const e of entries) {
    if (e.id === selfId || !ON_SITE.has(e.status)) continue;
    const eff = (Number.isInteger(e.gameOffset) ? e.gameOffset : 0) + (played.get(e.id) || 0);
    if (eff < min) min = eff;
  }
  return min === Infinity ? 0 : min;
}

/** สมาชิกที่ admin เพิ่มหน้างานได้: ใช้งานอยู่ และยังไม่ได้ลงชื่อ (หรือยกเลิกไปแล้ว) เรียงตามชื่อ */
export function addableMembers(members, entries) {
  const joined = new Set(entries.filter((e) => e.status !== 'cancelled').map((e) => e.id));
  return members.filter((m) => m.active && !joined.has(m.id)).sort(byThaiName);
}

/**
 * เหตุผลที่เริ่มเกมไม่ได้; null = เริ่มได้ (ใช้ทั้งใน transaction และตอนออฟไลน์)
 * @param {{session:object|undefined, court:number, courtBusy:boolean, players:Array<object|undefined>}} p  players = entries ของ 4 คน
 */
export function gameProblem({ session, court, courtBusy, players }) {
  if (!session || session.status !== 'open') return 'รอบนี้ปิดแล้ว';
  if (!(session.courts || []).find((x) => x.id === court)?.active) return `${courtLabel(session, court)} ปิดอยู่`;
  if (courtBusy) return `${courtLabel(session, court)} มีเกมอยู่แล้ว`;
  for (const e of players) {
    if (!e) return 'ไม่พบผู้เล่นบางคน';
    if (e.status !== 'arrived') return `${e.name} ไม่ได้อยู่ในคิว (${e.status})`;
    if (e.currentGame) return `${e.name} กำลังเล่นอยู่อีกคอร์ท`;
  }
  return null;
}

/** คอร์ทที่เปิดอยู่ (active) และไม่มีเกมกำลังเล่น — เรียงตาม id */
export function freeCourts(session, games) {
  const busyCourts = new Set(games.filter((g) => g.status === 'playing').map((g) => g.court));
  return (session?.courts || [])
    .filter((c) => c.active && !busyCourts.has(c.id))
    .map((c) => c.id)
    .sort((a, b) => a - b);
}

/**
 * ประวัติคู่/คู่แข่งในรอบนี้ (ใช้ใน pairing ④)
 * key = 'idA|idB' (เรียงตัวอักษร) → จำนวนครั้ง; นับทั้งเกมที่จบแล้วและกำลังเล่น
 */
export function pairHistory(games) {
  const partners = new Map();
  const opponents = new Map();
  const bump = (m, a, b) => {
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    m.set(k, (m.get(k) || 0) + 1);
  };
  for (const g of games) {
    const A = g.teamA || [];
    const B = g.teamB || [];
    if (A.length === 2) bump(partners, A[0], A[1]);
    if (B.length === 2) bump(partners, B[0], B[1]);
    for (const a of A) for (const b of B) bump(opponents, a, b);
  }
  return { partners, opponents };
}

/** คนนี้ check-in เองได้ไหม (Q3): ต้องเป็น confirmed และยังไม่ได้มา */
export function canSelfCheckIn(entry, confirmedIds) {
  return entry?.status === 'signed' && confirmedIds.has(entry.id);
}
