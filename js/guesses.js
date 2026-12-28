// ทายผลข้างสนาม (pure — ไม่มี Firebase import, ทดสอบใน Node ได้)
// guess = { id: memberId, picks: { gameId: 'A'|'B' } } — นับแต้มสนุก ๆ ไม่มีเรื่องเงิน
import { gameResult } from './stats.js';
import { toMillis } from './roster.js';

export const GUESS_MS = 5 * 60_000;   // ต้องตรงกับ guesses ใน firestore.rules

/** เหลือเวลาทายอีกกี่ ms (0 = ปิดทายแล้ว) */
export function guessLeft(game, now) {
  if (game.status !== 'playing' || game.scoreA != null || game.startedAt == null) return 0;
  return Math.max(0, Math.min(GUESS_MS, toMillis(game.startedAt) + GUESS_MS - now));
}

/** คนนี้ทายเกมนี้ได้ไหม (ไม่รวมเรื่องเวลา) */
export const canGuess = (entry, game) => Boolean(entry) && !entry.isGuest
  && ['arrived', 'resting'].includes(entry.status) && ![...game.teamA, ...game.teamB].includes(entry.id);

/** จำนวนคนที่ทายแต่ละฝั่ง */
export function splitOf(guesses, gameId) {
  const n = { A: 0, B: 0 };
  for (const g of guesses) if (g.picks?.[gameId] in n) n[g.picks[gameId]] += 1;
  return n;
}

/** "บน 5 · ล่าง 3" ตามฝั่งที่เห็นในสนาม (flip = ทีม A อยู่ล่าง) — ไม่มีคนทาย = null */
export const splitText = ({ A, B }, flip = false) => (A + B ? `บน ${flip ? B : A} · ล่าง ${flip ? A : B}` : null);

/**
 * อันดับนักทาย: ถูกมากสุด → ผิดน้อยกว่า → ชื่อ; เกมที่เสมอ/ไม่มีผลไม่นับ
 * @param {Map<string,string>} names id → ชื่อ (คนที่ถูกลบออกจากรอบไม่ขึ้น)
 * @returns {Array<{id, name, right:number, total:number}>}
 */
export function guessRows(guesses, games, names) {
  const results = new Map(games.filter((g) => g.status === 'done').map((g) => [g.id, gameResult(g)]));
  return guesses.filter((g) => names.has(g.id)).map(({ id, picks }) => {
    const counted = Object.entries(picks || {}).filter(([gid]) => ['A', 'B'].includes(results.get(gid)));
    return { id, name: names.get(id), right: counted.filter(([gid, side]) => results.get(gid) === side).length, total: counted.length };
  }).filter((r) => r.total)
    .sort((x, y) => y.right - x.right || x.total - y.total || x.name.localeCompare(y.name, 'th'));
}

/** บรรทัดในสรุป LINE — ไม่มีใครทายถูก = null */
export function bestGuessLine(guesses, games, names) {
  const [first, ...rest] = guessRows(guesses, games, names);
  if (!first?.right) return null;
  const best = [first, ...rest.filter((r) => r.right === first.right && r.total === first.total)].map((r) => r.name);
  const shown = best.length > 3 ? `${best.slice(0, 3).join(', ')} และอีก ${best.length - 3} คน` : best.join(', ');
  return `ทายแม่นสุด: ${shown} (ถูก ${first.right} จาก ${first.total})`;
}
