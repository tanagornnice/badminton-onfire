// อัลกอริทึมจัดคู่ (spec ข้อ 6) — pure, ไม่มี Firebase import
// ลำดับความสำคัญ: ① เล่นน้อยสุด ② รอนานสุด ③ บาลานซ์ผลรวมระดับมือ ④ เลี่ยงคู่/คู่แข่งซ้ำ
//
// input "available" = รายการจาก buildQueue().available (เรียง effectiveGames ↑, waitSince ↑ แล้ว)
//   แต่ละคนต้องมี { id, level, effectiveGames }
// input "pairing" = pairingOf(session): { style, locks } — ทุกจอต้องส่งค่าเดียวกัน ไม่งั้นบอกคู่ถัดไปไม่ตรงกัน
import { compareQueue, pairHistory } from './queue-state.js';

// วิธีจัดคู่: น้ำหนักคะแนน (spread = ระดับสูงสุด − ต่ำสุดใน 4 คน)
export const STYLES = Object.freeze({
  even: Object.freeze({ name: 'สูสี', levelDiff: 10, repeatPart: 3, repeatOpp: 1, spread: 0 }),
  near: Object.freeze({ name: 'มือใกล้กัน', levelDiff: 10, repeatPart: 6, repeatOpp: 2, spread: 8 }),
});
export const MAX_WINDOW = 8;

const key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const lv = (p) => (Number.isFinite(p.level) ? p.level : 0);
const size = (units) => units.reduce((n, u) => n + u.length, 0);

/** วิธีจัดคู่ + คู่ที่ล็อกของรอบ (โหมดทีมคงที่ไม่ใช้) */
export function pairingOf(session) {
  if (session?.queueMode === 'teams') return { style: 'even', locks: [] };
  return { style: session?.pairStyle === 'near' ? 'near' : 'even', locks: session?.pairLocks ?? [] };
}

/** 2 คนนี้เป็นคู่ล็อกไหม — @param {string[]} ids */
export const isLocked = (locks, ids) => locks.some(({ a, b }) => ids.includes(a) && ids.includes(b));

/** เฉพาะคู่ที่ยังอยู่ในรอบทั้งสองคน — @param {Map} people  จาก buildQueue (ไม่รวมคนที่ยกเลิก) */
export const liveLocks = (locks, people) => locks.filter(({ a, b }) => people.has(a) && people.has(b));

/** คู่ล็อกของคนนี้ → id หรือ null */
export function mateOf(locks, id) {
  const lock = locks.find(({ a, b }) => a === id || b === id);
  return lock ? (lock.a === id ? lock.b : lock.a) : null;
}

/**
 * คิว → หน่วย: [คน] หรือ [คน, คน] (คู่ล็อกที่ว่างทั้งสองคน)
 * ลำดับของคู่ = คนที่อยู่หลังกว่าในคิว จึงไม่แซงใคร; คนท้ายของหน่วยบอกจำนวนเกมของหน่วย
 */
function unitsOf(sorted, locks) {
  const here = new Map(sorted.map((p) => [p.id, p]));
  const mate = new Map();
  for (const { a, b } of locks) if (here.has(a) && here.has(b)) { mate.set(a, b); mate.set(b, a); }
  const seen = new Set();
  return sorted.flatMap((p) => {
    seen.add(p.id);
    if (!mate.has(p.id)) return [[p]];
    return seen.has(mate.get(p.id)) ? [[here.get(mate.get(p.id)), p]] : [];
  });
}
const gamesOf = (unit) => unit.at(-1).effectiveGames;

/**
 * เลือก candidates: หน่วยที่เล่นน้อยกว่าคนที่ 4 = "ต้องได้เล่น" (mandatory)
 * + หน่วยที่เสมอกับคนที่ 4 (เรียงตามรอนาน) รวมไม่เกิน MAX_WINDOW คน
 */
export function pickWindow(units) {
  if (size(units) < 4) return { mandatory: [], candidates: [] };
  const cut = units.flatMap((u) => u.map(() => gamesOf(u)))[3];
  const mandatory = units.filter((u) => gamesOf(u) < cut);
  // mandatory มีได้ไม่เกิน 3 คน (คนที่ 4 คือเส้นเสมอ) → เหลือที่ ≥ 5 เสมอ
  const candidates = [...mandatory];
  for (const u of units) {
    if (gamesOf(u) === cut && size(candidates) + u.length <= MAX_WINDOW) candidates.push(u);
  }
  return { mandatory, candidates };
}

/** คะแนนของการแบ่งทีมแบบหนึ่ง (ยิ่งต่ำยิ่งดี) — คู่ล็อกไม่นับเป็นคู่ซ้ำ */
export function scoreSplit(teamA, teamB, history, { style = 'even', locks = [] } = {}) {
  const { partners, opponents } = history;
  const weights = STYLES[style];
  const levelDiff = Math.abs(lv(teamA[0]) + lv(teamA[1]) - lv(teamB[0]) - lv(teamB[1]));
  let repeatPart = 0;
  for (const [x, y] of [teamA, teamB]) if (!isLocked(locks, [x.id, y.id])) repeatPart += partners.get(key(x.id, y.id)) || 0;
  let repeatOpp = 0;
  for (const a of teamA) for (const b of teamB) repeatOpp += opponents.get(key(a.id, b.id)) || 0;
  const levels = [...teamA, ...teamB].map(lv);
  const spread = Math.max(...levels) - Math.min(...levels);
  const score = levelDiff * weights.levelDiff + repeatPart * weights.repeatPart + repeatOpp * weights.repeatOpp + spread * weights.spread;
  return { score, levelDiff, repeatPart, repeatOpp };
}

/** การแบ่ง 4 คนเป็น 2 ทีม ทั้ง 3 แบบ */
const splitsOf = ([a, b, c, d]) => [[[a, b], [c, d]], [[a, c], [b, d]], [[a, d], [b, c]]];

/** แบ่ง 4 คนเป็น 2 ทีมแบบที่ดีที่สุด (3 แบบ) */
export function bestSplit(four, history, pairing) {
  let best = null;
  for (const [teamA, teamB] of splitsOf(four)) {
    const s = scoreSplit(teamA, teamB, history, pairing);
    if (!best || s.score < best.score) best = { teamA, teamB, ...s };
  }
  return best;
}

/** ลำดับของหน่วยที่รวมกันได้ 4 คนพอดี */
function* combos4(units, from = 0, picked = [], room = 4) {
  if (!room) { yield picked; return; }
  for (let i = from; i < units.length; i++) {
    if (units[i].length <= room) yield* combos4(units, i + 1, [...picked, i], room - units[i].length);
  }
}

/**
 * จัดอันดับทุกชุด 4 คน × แบบแบ่งทีมที่คู่ล็อกอยู่ฝั่งเดียวกัน — อันดับ 0 = ที่ระบบเสนอ
 * "เสนอใหม่" ใน UI = เลื่อนไปอันดับถัดไป
 * @param {Array} available  เรียงตามคิวแล้ว (ถ้าไม่แน่ใจจะเรียงใหม่ให้)
 * @param {Array} games      games ของรอบ (ใช้หาประวัติคู่)
 * @param {{style?:'even'|'near', locks?:Array<{a:string,b:string}>}} pairing  จาก pairingOf
 * @returns {Array<{teamA, teamB, score, levelDiff, repeatPart, repeatOpp, reason, released?}>}
 *   released = คู่ล็อกที่ไม่ได้ใช้เกมนี้ เพราะจะทำให้คนที่เล่นน้อยกว่าโดนข้าม { a, b, more: [คนที่เล่นมากกว่า] }
 */
export function rankGames(available, games = [], { style = 'even', locks = [] } = {}) {
  const units = unitsOf([...available].sort(compareQueue), locks);
  const { mandatory, candidates } = pickWindow(units);
  if (!candidates.length) return [];
  const history = pairHistory(games);
  const results = [];
  for (const idx of combos4(candidates)) {
    if (mandatory.some((_, i) => !idx.includes(i))) continue;   // mandatory อยู่ต้นแถว candidates เสมอ
    const picked = idx.map((i) => candidates[i]);
    const pairs = picked.filter((u) => u.length === 2);
    // เก็บทุกแบบแบ่งทีม — "เสนอใหม่" จึงได้ทั้งชุดคนอื่น และการแบ่งทีมอื่นของคนชุดเดิม
    for (const [teamA, teamB] of splitsOf(picked.flat())) {
      if (pairs.some(([x, y]) => teamA.includes(x) !== teamA.includes(y))) continue;
      results.push({ teamA, teamB, ...scoreSplit(teamA, teamB, history, { style, locks }), rank: idx });
    }
  }
  // ที่ว่างเหลือเป็นเลขคี่แต่คนที่เสมอกันมีแต่คู่ล็อก → แยกคู่ที่อยู่ท้ายคิว 1 คู่เฉพาะเกมนี้
  if (!results.length) {
    const [x, y] = candidates.findLast((u) => u.length === 2);
    const out = locks.find((l) => isLocked([l], [x.id, y.id]));
    const more = x.effectiveGames === y.effectiveGames ? [x.id, y.id] : [y.id];
    return rankGames(available, games, { style, locks: locks.filter((l) => l !== out) })
      .map((r) => ({ released: { ...out, more }, ...r }));
  }
  // คะแนนต่ำก่อน; เสมอ → ชุดที่มีคนรอนานกว่า (index ในคิวน้อยกว่า) ได้ก่อน
  results.sort((x, y) => (x.score - y.score) || cmpIdx(x.rank, y.rank));
  return results.map(({ rank, ...r }) => ({ ...r, reason: reasonOf(r) }));
}

function cmpIdx(a, b) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

function reasonOf(r) {
  const parts = [r.levelDiff === 0 ? 'ระดับมือเท่ากัน' : `ระดับมือต่าง ${r.levelDiff}`];
  if (r.repeatPart) parts.push(`คู่ซ้ำ ${r.repeatPart}`);
  if (r.repeatOpp) parts.push(`เจอกันซ้ำ ${r.repeatOpp}`);
  return parts.join(' · ');
}

/** เสนอเกมถัดไป: < 4 คน → null ("รอคนเพิ่ม") */
export function suggestNextGame(available, games = [], pairing = {}) {
  return rankGames(available, games, pairing)[0] || null;
}
