// ไฮไลต์ของคืน สำหรับการ์ดรูป (pure — ไม่มี Firebase import, ทดสอบใน Node ได้)
// ไม่มีอันดับท้ายและไม่มีค่าใช้จ่าย เพราะรูปถูกส่งต่อออกนอกกลุ่มได้ง่าย
import { playerStats, statsRows, gameResult, isValidScore, hasSet2 } from './stats.js';
import { payersOf } from './cost.js';
import { resultOf } from './board.js';
import { toMillis } from './roster.js';

const PAIR_MIN = 2;   // คู่มาแรง: ชนะด้วยกันอย่างน้อยกี่เกม
const sum = (list) => list.reduce((t, n) => t + n, 0);

function bestPairOf(games, name) {
  const pairs = new Map();
  for (const g of games) {
    const result = gameResult(g);
    if (!result) continue;
    for (const [side, team] of [['A', g.teamA], ['B', g.teamB]]) {
      if (team?.length !== 2) continue;
      const key = [...team].sort().join('|');
      const p = pairs.get(key) ?? { names: team.map(name).sort((x, y) => x.localeCompare(y, 'th')), wins: 0, losses: 0, games: 0 };
      p.games += 1;
      if (result === side) p.wins += 1; else if (result !== 'draw') p.losses += 1;
      pairs.set(key, p);
    }
  }
  const rows = [...pairs.values()].filter((p) => p.wins >= PAIR_MIN)
    .sort((x, y) => y.wins - x.wins || x.losses - y.losses || x.names.join().localeCompare(y.names.join(), 'th'));
  if (!rows.length) return null;
  const top = rows.filter((p) => p.wins === rows[0].wins && p.losses === rows[0].losses);
  return { pairs: top.map((p) => p.names), wins: top[0].wins, games: top[0].games };
}

/** ห่างเฉลี่ยต่อเซ็ต ไม่ใช่ยอดรวมหักกัน — 21–5, 5–21 รวมแล้วเท่ากันแต่ไม่สูสี */
function closestOf(games, name) {
  const rows = games.filter(isValidScore).map((g) => {
    const sets = [[g.scoreA, g.scoreB], ...(hasSet2(g) ? [[g.scoreA2, g.scoreB2]] : [])];
    return { g, gap: sum(sets.map(([a, b]) => Math.abs(a - b))) / sets.length, total: sum(sets.flat()) };
  });
  const best = rows.sort((x, y) => x.gap - y.gap || y.total - x.total || toMillis(y.g.endedAt) - toMillis(x.g.endedAt))[0]?.g;
  if (!best) return null;
  const { title, score } = resultOf(best);
  const teams = [best.teamA, best.teamB].map((t) => (t || []).map(name));
  return { title, teams: gameResult(best) === 'B' ? teams.reverse() : teams, sets: score.split(', ') };
}

/**
 * @param {Map<string,string[]>} [revenged] จาก createStories: id เกม → คนที่ล้างตาสำเร็จ
 * @returns {{groupName, date, games:number, people:number, star, pair, close, revenged}|null} null = ไม่มีเกมที่มีผล; ช่องที่ไม่มีข้อมูล = null
 */
export function nightFacts({ groupName, session, entries, games, revenged = new Map() }) {
  const done = games.filter((g) => g.status === 'done');
  if (!done.some(gameResult)) return null;
  const names = new Map(entries.map((e) => [e.id, e.name]));
  const name = (id) => names.get(id) || '(?)';
  const rows = statsRows(playerStats(done), names);
  const [first] = rows;
  const stars = rows.filter((r) => ['points', 'diff', 'wins', 'games'].every((k) => r[k] === first[k]));
  const back = [...new Set([...revenged.values()].flat())].map(name);
  return {
    groupName, date: session.date, games: done.length, people: payersOf(entries).length,
    star: { ids: stars.map((r) => r.id), names: stars.map((r) => name(r.id)), wins: first.wins, draws: first.draws, losses: first.losses },
    pair: bestPairOf(done, name),
    close: closestOf(done, name),
    revenged: back.length ? back : null,
  };
}
