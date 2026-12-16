// สถิติคู่หู (pure — ไม่มี Firebase import, ทดสอบใน Node ได้)
// นับเกมที่จบแล้ว ไม่รวมแขก; %ชนะและแพ้นับเฉพาะเกมที่มีผล (สกอร์หรือเลือกทีมที่ชนะ)
import { gameResult } from './stats.js';

export const MIN_PAIR_GAMES = 3;    // คู่ที่เข้าขา: คู่กันอย่างน้อยกี่เกมที่มีผล
export const MIN_RIVAL_LOSSES = 2;  // คู่ปรับ: แพ้ให้อย่างน้อยกี่เกม

const isGuest = (id) => String(id).startsWith('guest_');
const inc = (map, id, other, won, lost, scored) => {
  if (!map.has(id)) map.set(id, new Map());
  const row = map.get(id);
  const s = row.get(other) || { games: 0, scored: 0, wins: 0, losses: 0 };
  s.games += 1; s.scored += scored; s.wins += won; s.losses += lost;
  row.set(other, s);
};

/** @returns {{mates: Map, foes: Map}} id → (id อีกคน → {games, scored, wins, losses} มุมมองของ id) */
export function partnerStats(games) {
  const mates = new Map();
  const foes = new Map();
  for (const g of games) {
    if (g.status !== 'done') continue;
    const result = gameResult(g);
    const A = (g.teamA || []).filter((id) => !isGuest(id));
    const B = (g.teamB || []).filter((id) => !isGuest(id));
    for (const [side, team, others] of [['A', A, B], ['B', B, A]]) {
      const scored = result ? 1 : 0;
      const won = result === side ? 1 : 0;
      const lost = result && result !== 'draw' && !won ? 1 : 0;
      for (const id of team) {
        for (const mate of team) if (mate !== id) inc(mates, id, mate, won, lost, scored);
        for (const foe of others) inc(foes, id, foe, won, lost, scored);
      }
    }
  }
  return { mates, foes };
}

const nameOf = (names, id) => names.get(id) || id;
/** %ชนะ → จำนวนชนะ → จำนวนเกม */
const byWinRate = (x, y) => y.wins / y.scored - x.wins / x.scored || y.wins - x.wins || y.games - x.games;
const goodPair = (s) => s.scored >= MIN_PAIR_GAMES && s.wins * 2 >= s.scored;   // ชนะอย่างน้อยครึ่งหนึ่ง

/** คู่หูของคนหนึ่ง — ไม่ถึงเกณฑ์ = null */
export function partnersOf({ mates, foes }, id, names) {
  const list = (map) => [...(map.get(id) || [])].map(([other, s]) => ({ id: other, name: nameOf(names, other), ...s }));
  const byName = (x, y) => x.name.localeCompare(y.name, 'th');
  const m = list(mates);
  const best = m.filter(goodPair).sort((x, y) => byWinRate(x, y) || byName(x, y))[0];
  const most = m.sort((x, y) => y.games - x.games || y.wins - x.wins || byName(x, y))[0];
  const rival = list(foes).filter((s) => s.losses >= MIN_RIVAL_LOSSES)
    .sort((x, y) => y.losses - x.losses || y.losses / y.scored - x.losses / x.scored || byName(x, y))[0];
  return {
    best: best ? { id: best.id, name: best.name, wins: best.wins, scored: best.scored, games: best.games } : null,
    most: most ? { id: most.id, name: most.name, games: most.games } : null,
    rival: rival ? { id: rival.id, name: rival.name, losses: rival.losses, scored: rival.scored } : null,
  };
}

/** คู่เข้าขาของก๊วน (คู่ละ 1 แถว) */
export function bestPairs({ mates }, names, limit = 3) {
  const pairs = [];
  for (const [id, row] of mates) {
    for (const [other, s] of row) {
      if (id < other && goodPair(s)) {
        const ids = [id, other].sort((x, y) => nameOf(names, x).localeCompare(nameOf(names, y), 'th'));
        pairs.push({ ids, names: ids.map((x) => nameOf(names, x)), ...s });
      }
    }
  }
  return pairs.sort((x, y) => byWinRate(x, y) || x.names.join().localeCompare(y.names.join(), 'th'))
    .slice(0, limit).map(({ ids, names: n, wins, scored }) => ({ ids, names: n, wins, scored }));
}
