// จอข้างสนาม: แต่ละคอร์ทโชว์อะไร (pure — ไม่มี Firebase import, ทดสอบใน Node ได้)
import { gameResult, isValidScore, hasSet2 } from './stats.js';
import { toMillis } from './roster.js';

export const RESULT_MS = 60_000;   // โชว์ผลหลังจบเกมนานเท่าไร
const CLOCK_SLACK = 120_000;       // นาฬิกาเครื่องช้ากว่า server ได้ไม่เกินเท่านี้

/**
 * @returns {{courts: Array<{id:number, kind:'play'|'result'|'free', game:object|null}>, next:number|null}}
 *   next = อีกกี่ ms ผลของคอร์ทใดคอร์ทหนึ่งจะหมดเวลา (null = ไม่มีผลค้างอยู่)
 */
export function boardCourts(session, games, now) {
  const playing = new Map(games.filter((g) => g.status === 'playing').map((g) => [g.court, g]));
  let next = null;
  const courts = [...(session.courts || [])].sort((x, y) => x.id - y.id)
    .filter((c) => c.active || playing.has(c.id))
    .map(({ id }) => {
      if (playing.has(id)) return { id, kind: 'play', game: playing.get(id) };
      const last = games.filter((g) => g.status === 'done' && g.court === id).sort((x, y) => toMillis(y.endedAt) - toMillis(x.endedAt))[0];
      const age = last ? now - toMillis(last.endedAt) : Infinity;
      if (age >= RESULT_MS || age < -CLOCK_SLACK) return { id, kind: 'free', game: null };
      next = Math.min(next ?? Infinity, RESULT_MS - Math.max(0, age));
      return { id, kind: 'result', game: last };
    });
  return { courts, next };
}

/** ผลของเกมที่จบ — แต้มของผู้ชนะขึ้นก่อน; ids = ทีมที่ต้องขึ้นชื่อ */
export function resultOf(game) {
  const result = gameResult(game);
  const teams = { A: game.teamA || [], B: game.teamB || [] };
  const set = (a, b) => (result === 'B' ? `${b}–${a}` : `${a}–${b}`);
  const score = !isValidScore(game) ? null
    : [set(game.scoreA, game.scoreB), hasSet2(game) ? set(game.scoreA2, game.scoreB2) : null].filter(Boolean).join(', ');
  if (result === 'A' || result === 'B') return { title: 'ชนะ', ids: [teams[result]], score };
  return { title: result === 'draw' ? 'เสมอ' : 'จบเกมแล้ว', ids: [teams.A, teams.B], score };
}

/** คอร์ทเรียงกี่คอลัมน์ (จอแนวนอน) */
export const boardCols = (n) => (n <= 1 ? 1 : n === 2 || n === 4 ? 2 : n <= 6 ? 3 : 4);

/** สกอร์ที่ใส่ไว้แล้ว ทีละเซ็ต [ทีม A, ทีม B]; ยังไม่ใส่ = [] */
export const setsOf = (game) => (!isValidScore(game) ? []
  : [[game.scoreA, game.scoreB], ...(hasSet2(game) ? [[game.scoreA2, game.scoreB2]] : [])]);

/** คอร์ทที่จะตีโต้ให้ดูต่อจาก last (วนตามเลขคอร์ท); playing = คอร์ทที่กำลังเล่น เรียงแล้ว */
export const nextRally = (playing, last) => playing.find((id) => id > last) ?? playing[0] ?? null;
