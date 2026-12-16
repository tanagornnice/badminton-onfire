// ผลย่อของรอบ (pure — ไม่มี Firebase import, ทดสอบใน Node ได้) — ใช้คิดเหรียญโดยไม่ต้องอ่านทุกเกม
// เก็บที่ sessions/{sid}.tally เขียนตอนปิดรอบ / แก้ยอด / แก้สกอร์ของรอบที่ปิดแล้ว; ใช้เฉพาะรอบที่ปิดแล้ว
import { gameResult, playerStats } from './stats.js';
import { payersOf } from './cost.js';
import { toMillis } from './roster.js';

const VERSION = 1;   // เปลี่ยนรูปแบบข้อมูล → เพิ่มเลข แล้วเตรียมข้อมูลรอบเก่าใหม่
const isGuest = (id) => String(id).startsWith('guest_');

export const hasTally = (session) => session?.tally?.v === VERSION;

/** เวลาจบ → id (เวลาเท่ากันต้องได้ลำดับเดิมทุกครั้ง) */
const byEnd = (x, y) => toMillis(x.endedAt) - toMillis(y.endedAt) || String(x.id).localeCompare(String(y.id));

/**
 * @param {Array} entries คนในรอบ  @param {Array} games เกมของรอบ
 * @returns {{v:number, people:Object<string,{r:string,d:number}>, pairs:Object<string,number>}}
 *   people: r = ผลเรียงตามเวลา W/D/L/- (- = ไม่มีผล, '' = มาแต่ไม่ได้เล่น), d = ผลต่างสกอร์
 *   pairs: 'idน้อย|idมาก' → จำนวนเกมที่ชนะด้วยกัน
 */
export function roundTally(entries, games) {
  const people = {};
  const pairs = {};
  for (const e of payersOf(entries)) if (!isGuest(e.id)) people[e.id] = { r: '', d: 0 };
  const done = games.filter((g) => g.status === 'done').sort(byEnd);
  for (const g of done) {
    const result = gameResult(g);
    for (const [side, team] of [['A', g.teamA || []], ['B', g.teamB || []]]) {
      const ids = team.filter((id) => !isGuest(id));
      const mark = !result ? '-' : result === 'draw' ? 'D' : result === side ? 'W' : 'L';
      for (const id of ids) (people[id] ??= { r: '', d: 0 }).r += mark;
      if (mark === 'W' && ids.length === 2) {
        const key = [...ids].sort().join('|');
        pairs[key] = (pairs[key] || 0) + 1;
      }
    }
  }
  for (const [id, s] of playerStats(done, { excludeGuests: true })) people[id].d = s.pointsFor - s.pointsAgainst;
  return { v: VERSION, people, pairs };
}

/** เกมของรอบหลังแก้สกอร์ 1 เกม (score null = ลบสกอร์) */
export const withScore = (games, gameId, score, winner) => games.map((g) => (g.id !== gameId ? g : {
  ...g, scoreA: null, scoreB: null, scoreA2: null, scoreB2: null, ...score, winner,
}));
