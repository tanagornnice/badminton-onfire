// เรื่องเล่าของเกม เช่น "ขอแก้มือ" (pure — ไม่มี Firebase import, ทดสอบใน Node ได้)
// คิดสดจากรายการเกมย่อของรอบก่อน ๆ + เกมที่จบแล้วของรอบนี้ ไม่เก็บยอดสะสม → แก้สกอร์แล้วเรื่องตรงเสมอ
import { gameResult } from './stats.js';
import { tallyGames } from './tally.js';
import { byDate, STREAK_GOALS } from './achievements.js';
import { toMillis } from './roster.js';

const REVENGE_MIN = 3;   // แพ้คนเดิมติดกันกี่เกม
const HOT_MIN = 3;       // ชนะด้วยกันติดกันกี่เกม
const NEW_PAIR_MIN = 10; // คู่ใหม่: ต้องเล่นกับก๊วนมาแล้วคนละกี่เกม (สมาชิกใหม่คู่กันครั้งแรกเป็นเรื่องปกติ)

const isGuest = (id) => String(id).startsWith('guest_');
const pairKey = (x, y) => [x, y].sort().join('|');
const add = (map, key, n = 1) => map.set(key, (map.get(key) || 0) + n);

/**
 * @param {Array} past รอบที่ปิดแล้วของก๊วน (มี tally.games)  @param {{id, date, startTime}} session รอบที่เปิดดู
 * @param {Array} games เกมของรอบที่เปิดดู
 * @returns {{storyOf: (teamA:string[], teamB:string[], nameOf:(id)=>string) => {kind:string, parts:string[]}|null, revenged: Map<string,string[]>}}
 *   parts: วลีที่ไม่ควรตัดกลางบรรทัด ต่อกันด้วยช่องว่าง = ข้อความเต็ม
 *   revenged: id เกมของรอบนี้ → คนที่ล้างตาสำเร็จในเกมนั้น
 */
export function createStories(past, session, games) {
  const played = new Map();   // id → จำนวนเกม
  const run = new Map();      // id → ชนะติดกันตอนนี้
  const best = new Map();     // id → ชนะติดกันสูงสุด
  const lostTo = new Map();   // 'ฉัน>คู่แข่ง' → แพ้ติดกันตอนนี้
  const mates = new Map();    // 'a|b' → ชนะด้วยกันติดกันตอนนี้ (มี key = เคยคู่กัน)

  /** คนในทีมที่แพ้ใครในอีกทีมมาติดกันครบเกณฑ์ */
  const grudges = (team, foes) => team.flatMap((id) => foes
    .map((foe) => ({ id, foe, n: lostTo.get(`${id}>${foe}`) || 0 })).filter((x) => x.n >= REVENGE_MIN));
  const members = (team) => (team || []).filter((id) => !isGuest(id));

  function count(g) {
    const result = gameResult(g);
    const A = members(g.teamA), B = members(g.teamB);
    for (const [side, team, foes] of [['A', A, B], ['B', B, A]]) {
      const key = team.length === 2 ? pairKey(...team) : null;
      if (key && !mates.has(key)) mates.set(key, 0);
      for (const id of team) add(played, id);
      if (!result) continue;
      const won = result === side;
      const lost = !won && result !== 'draw';
      if (key) mates.set(key, won ? mates.get(key) + 1 : 0);
      for (const id of team) {
        run.set(id, won ? (run.get(id) || 0) + 1 : 0);
        best.set(id, Math.max(best.get(id) || 0, run.get(id)));
        for (const foe of foes) lostTo.set(`${id}>${foe}`, lost ? (lostTo.get(`${id}>${foe}`) || 0) + 1 : 0);
      }
    }
  }

  for (const r of past.filter((x) => x.id !== session.id && byDate(x, session) < 0).sort(byDate)) (tallyGames(r) ?? []).forEach(count);
  const revenged = new Map();
  const done = games.filter((g) => g.status === 'done')
    .sort((x, y) => toMillis(x.endedAt) - toMillis(y.endedAt) || String(x.id).localeCompare(String(y.id)));
  for (const g of done) {
    const result = gameResult(g);
    if (result === 'A' || result === 'B') {
      const [won, lost] = result === 'A' ? [g.teamA, g.teamB] : [g.teamB, g.teamA];
      const ids = [...new Set(grudges(members(won), members(lost)).map((x) => x.id))];
      if (ids.length) revenged.set(g.id, ids);
    }
    count(g);
  }

  function storyOf(teamA, teamB, nameOf) {
    const A = members(teamA), B = members(teamB);
    const longest = (list) => list.sort((x, y) => y.n - x.n)[0];
    const revenge = longest([...grudges(A, B), ...grudges(B, A)]);
    if (revenge) return { kind: 'revenge', parts: [`${nameOf(revenge.id)} ขอแก้มือ`, nameOf(revenge.foe), `หลังแพ้มา ${revenge.n} เกมติด`] };

    const pairs = [A, B].filter((t) => t.length === 2).map((t) => ({ who: t.map(nameOf).join(' + '), ids: t, n: mates.get(pairKey(...t)) }));
    const hot = longest(pairs.filter((p) => p.n >= HOT_MIN));
    if (hot) return { kind: 'hot', parts: [hot.who, `ชนะมา ${hot.n} เกมติด`] };

    const near = longest([...A, ...B].map((id) => ({ id, n: (run.get(id) || 0) + 1 }))
      .filter(({ id, n }) => STREAK_GOALS.includes(n) && (best.get(id) || 0) < n));
    if (near) return { kind: 'badge', parts: [nameOf(near.id), 'ชนะอีกเกมเดียว', `ได้เหรียญเครื่องร้อน${near.n === STREAK_GOALS[0] ? '' : ` ${near.n} เกม`}`] };

    const fresh = pairs.find((p) => p.n === undefined && p.ids.every((id) => (played.get(id) || 0) >= NEW_PAIR_MIN));
    return fresh ? { kind: 'new', parts: [fresh.who, 'คู่กันครั้งแรก'] } : null;
  }
  return { storyOf, revenged };
}
