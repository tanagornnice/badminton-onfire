// อัลกอริทึมจัดคู่ (spec ข้อ 6) — pure, ไม่มี Firebase import
// ลำดับความสำคัญ: ① เล่นน้อยสุด ② รอนานสุด ③ บาลานซ์ผลรวมระดับมือ ④ เลี่ยงคู่/คู่แข่งซ้ำ
//
// input "available" = รายการจาก buildQueue().available (เรียง effectiveGames ↑, waitSince ↑ แล้ว)
//   แต่ละคนต้องมี { id, level, effectiveGames }
import { compareQueue, pairHistory } from './queue-state.js';

// น้ำหนักคะแนน (ค่าเริ่มต้นตาม spec — ปรับได้)
export const WEIGHTS = Object.freeze({ levelDiff: 10, repeatPart: 3, repeatOpp: 1 });
export const MAX_WINDOW = 8;

const key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const lv = (p) => (Number.isFinite(p.level) ? p.level : 0);

/**
 * เลือก candidates: คนที่ effectiveGames ต่ำกว่าคนที่ 4 = "ต้องได้เล่น" (mandatory)
 * + คนที่เสมอกับคนที่ 4 (เรียงตามรอนาน) รวมไม่เกิน MAX_WINDOW คน
 */
export function pickWindow(sorted) {
  if (sorted.length < 4) return { mandatory: [], candidates: [] };
  const cut = sorted[3].effectiveGames;
  const mandatory = sorted.filter((p) => p.effectiveGames < cut);
  const tied = sorted.filter((p) => p.effectiveGames === cut);
  // mandatory มีได้ไม่เกิน 3 คน (คนที่ 4 คือเส้นเสมอ) → room ≥ 5 เสมอ
  return { mandatory, candidates: [...mandatory, ...tied.slice(0, MAX_WINDOW - mandatory.length)] };
}

/** คะแนนของการแบ่งทีมแบบหนึ่ง (ยิ่งต่ำยิ่งดี) */
export function scoreSplit(teamA, teamB, history, weights = WEIGHTS) {
  const { partners, opponents } = history;
  const levelDiff = Math.abs(lv(teamA[0]) + lv(teamA[1]) - lv(teamB[0]) - lv(teamB[1]));
  const repeatPart = (partners.get(key(teamA[0].id, teamA[1].id)) || 0)
    + (partners.get(key(teamB[0].id, teamB[1].id)) || 0);
  let repeatOpp = 0;
  for (const a of teamA) for (const b of teamB) repeatOpp += opponents.get(key(a.id, b.id)) || 0;
  const score = levelDiff * weights.levelDiff + repeatPart * weights.repeatPart + repeatOpp * weights.repeatOpp;
  return { score, levelDiff, repeatPart, repeatOpp };
}

/** การแบ่ง 4 คนเป็น 2 ทีม ทั้ง 3 แบบ */
const splitsOf = ([a, b, c, d]) => [[[a, b], [c, d]], [[a, c], [b, d]], [[a, d], [b, c]]];

/** แบ่ง 4 คนเป็น 2 ทีมแบบที่ดีที่สุด (3 แบบ) */
export function bestSplit(four, history, weights = WEIGHTS) {
  let best = null;
  for (const [teamA, teamB] of splitsOf(four)) {
    const s = scoreSplit(teamA, teamB, history, weights);
    if (!best || s.score < best.score) best = { teamA, teamB, ...s };
  }
  return best;
}

function* combos4(arr) {
  const n = arr.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      for (let k = j + 1; k < n; k++)
        for (let l = k + 1; l < n; l++) yield [i, j, k, l];
}

/**
 * จัดอันดับทุกชุด 4 คน × 3 แบบแบ่งทีม — อันดับ 0 = ที่ระบบเสนอ
 * "เสนอใหม่" ใน UI = เลื่อนไปอันดับถัดไป
 * @param {Array} available  เรียงตามคิวแล้ว (ถ้าไม่แน่ใจจะเรียงใหม่ให้)
 * @param {Array} games      games ของรอบ (ใช้หาประวัติคู่)
 * @returns {Array<{teamA, teamB, score, levelDiff, repeatPart, repeatOpp, reason}>}
 */
export function rankGames(available, games = [], weights = WEIGHTS) {
  const sorted = [...available].sort(compareQueue);
  const { mandatory, candidates } = pickWindow(sorted);
  if (candidates.length < 4) return [];
  const history = pairHistory(games);
  const mustIdx = new Set(mandatory.map((_, i) => i)); // mandatory อยู่ต้นแถว candidates เสมอ
  const results = [];
  for (const idx of combos4(candidates)) {
    if ([...mustIdx].some((m) => !idx.includes(m))) continue;
    // เก็บทั้ง 3 แบบแบ่งทีม — "เสนอใหม่" จึงได้ทั้งชุดคนอื่น และการแบ่งทีมอื่นของคนชุดเดิม
    for (const [teamA, teamB] of splitsOf(idx.map((i) => candidates[i]))) {
      results.push({ teamA, teamB, ...scoreSplit(teamA, teamB, history, weights), rank: idx });
    }
  }
  // คะแนนต่ำก่อน; เสมอ → ชุดที่มีคนรอนานกว่า (index ในคิวน้อยกว่า) ได้ก่อน
  results.sort((x, y) => (x.score - y.score) || cmpIdx(x.rank, y.rank));
  return results.map(({ rank, ...r }) => ({ ...r, reason: reasonOf(r) }));
}

function cmpIdx(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

function reasonOf(r) {
  const parts = [r.levelDiff === 0 ? 'ระดับมือเท่ากัน' : `ระดับมือต่าง ${r.levelDiff}`];
  if (r.repeatPart) parts.push(`คู่ซ้ำ ${r.repeatPart}`);
  if (r.repeatOpp) parts.push(`เจอกันซ้ำ ${r.repeatOpp}`);
  return parts.join(' · ');
}

/** เสนอเกมถัดไป: < 4 คน → null ("รอคนเพิ่ม") */
export function suggestNextGame(available, games = [], weights = WEIGHTS) {
  return rankGames(available, games, weights)[0] || null;
}
