// เหรียญของแต่ละคน (pure — ไม่มี Firebase import, ทดสอบใน Node ได้)
// คิดจากผลย่อของรอบที่ปิดแล้ว (js/tally.js) ทุกครั้งที่เปิดดู ไม่เก็บยอดสะสม → แก้สกอร์/ลบรอบแล้วเหรียญตรงเสมอ
import { WIN_POINTS, DRAW_POINTS } from './stats.js';

const PERFECT_MIN = 3;   // คืนไร้พ่าย: อย่างน้อยกี่เกม

const TIERED = {
  rounds: { name: 'ขาประจำ', goals: [10, 50, 100], unit: 'รอบ' },
  wins: { name: 'นักล่าชัย', goals: [10, 50, 100], unit: 'เกม' },
  streak: { name: 'เครื่องร้อน', goals: [5, 10], unit: 'เกม' },
  pair: { name: 'คู่ซี้', goals: [10, 25], unit: 'เกม' },
};

export const STREAK_GOALS = TIERED.streak.goals;

/** รอบเก่า → ใหม่ */
export const byDate = (x, y) => `${x.date} ${x.startTime || ''}`.localeCompare(`${y.date} ${y.startTime || ''}`)
  || String(x.id ?? '').localeCompare(String(y.id ?? ''));
const count = (r, mark) => r.split(mark).length - 1;
const dayBefore = (ymd) => new Date(Date.parse(`${ymd}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

/**
 * แชมป์ของซีซันที่จบแล้ว — อันดับแบบหน้าสถิติ (แต้ม → ผลต่างสกอร์ → ชนะ → จำนวนเกม), เท่ากันทุกข้อ = แชมป์ร่วม
 * @param {Array<{name:string, from:string}>} seasons เก่า → ใหม่
 * @returns {Array<{name:string, date:string, ids:string[]}>} date = วันสุดท้ายของซีซัน
 */
export function seasonChampions(rounds, seasons, today) {
  return seasons.flatMap(({ name, from }, i) => {
    const to = seasons[i + 1]?.from;
    if (!to || to > today) return [];
    const total = new Map();
    for (const { date, tally } of rounds) {
      if (date < from || date >= to) continue;
      for (const [id, { r, d }] of Object.entries(tally.people)) {
        const t = total.get(id) ?? [0, 0, 0, 0];
        const wins = count(r, 'W');
        [wins * WIN_POINTS + count(r, 'D') * DRAW_POINTS, d, wins, r.length].forEach((n, k) => { t[k] += n; });
        total.set(id, t);
      }
    }
    const order = (x, y) => y[0] - x[0] || y[1] - x[1] || y[2] - x[2] || y[3] - x[3];
    const rows = [...total].sort((x, y) => order(x[1], y[1]) || x[0].localeCompare(y[0]));
    if (!rows.length || rows[0][1][0] <= 0) return [];
    return [{ name, date: dayBefore(to), ids: rows.filter((x) => order(x[1], rows[0][1]) === 0).map(([id]) => id) }];
  });
}

/**
 * เหรียญทั้ง 6 แบบของคนหนึ่ง
 * @param {Array<{date:string, startTime?:string, tally:object}>} rounds รอบที่ปิดแล้วของก๊วน (ลำดับใดก็ได้)
 * @returns {Array<{key, name, unit?, level:number, levels?:number, goal:number|null, now:number, next:number|null, date:string|null, mate?:string|null, seasons?:string[]}>}
 *   level 0 = ยังไม่ได้; levels = มีกี่ระดับ (ไม่มีระดับ = ไม่มี field); goal = ระดับที่ได้แล้ว; next = ระดับถัดไป (null = สุดแล้ว/ไม่มีระดับ); date = วันที่ได้ระดับนั้น (ไม่มีระดับ = ครั้งล่าสุด)
 */
export function achievementsOf(mid, rounds, { seasons = [], today }) {
  const best = { rounds: 0, wins: 0, streak: 0, pair: 0 };
  const dates = { rounds: [], wins: [], streak: [], pair: [] };
  /** ค่าใหม่ของเหรียญ → จำวันที่ถึงแต่ละระดับครั้งแรก */
  const reach = (key, value, date) => {
    if (value <= best[key]) return;
    best[key] = value;
    TIERED[key].goals.forEach((goal, i) => { if (value >= goal) dates[key][i] ??= date; });
  };
  const mates = new Map();
  let run = 0, perfect = 0, perfectDate = null;

  for (const { date, tally } of [...rounds].sort(byDate)) {
    const r = tally.people[mid]?.r;
    if (r == null) continue;
    reach('rounds', best.rounds + 1, date);
    reach('wins', best.wins + count(r, 'W'), date);
    for (const mark of r) {
      if (mark === 'W') reach('streak', ++run, date);
      else if (mark !== '-') run = 0;
    }
    for (const [pair, wins] of Object.entries(tally.pairs)) {
      const ids = pair.split('|');
      if (!ids.includes(mid)) continue;
      const mate = ids[0] === mid ? ids[1] : ids[0];
      mates.set(mate, (mates.get(mate) || 0) + wins);
      reach('pair', mates.get(mate), date);
    }
    if (r.length >= PERFECT_MIN && count(r, 'W') === r.length) { perfect += 1; perfectDate = date; }
  }

  const mine = seasonChampions(rounds, seasons, today).filter((c) => c.ids.includes(mid));
  const tiered = Object.entries(TIERED).map(([key, { goals, ...info }]) => {
    const level = dates[key].length;
    return { key, ...info, level, levels: goals.length, goal: goals[level - 1] ?? null, now: best[key], next: goals[level] ?? null, date: dates[key][level - 1] ?? null };
  });
  tiered.find((b) => b.key === 'pair').mate = [...mates].find(([, wins]) => wins === best.pair)?.[0] ?? null;
  return [
    ...tiered,
    { key: 'perfect', name: 'คืนไร้พ่าย', level: perfect ? 1 : 0, goal: null, now: perfect, next: null, date: perfectDate },
    { key: 'champion', name: 'แชมป์ซีซัน', level: mine.length ? 1 : 0, goal: null, now: mine.length, next: null, date: mine.at(-1)?.date ?? null, seasons: mine.map((c) => c.name) },
  ];
}

/**
 * บรรทัด "เหรียญใหม่" ของรอบหนึ่ง — เทียบก่อนกับหลังรอบนั้น ไม่สนรอบที่เล่นหลังจากนั้น (เปิดดูย้อนหลังได้ข้อความเดิม)
 * คืนไร้พ่ายขึ้นทุกครั้งที่ทำได้; แชมป์ซีซันไม่อยู่ในนี้ เพราะได้ตอนเริ่มซีซันใหม่ ไม่ใช่ตอนปิดรอบ
 * @param {Array} rounds รอบที่ปิดแล้ว (มีรอบนี้ด้วยหรือไม่ก็ได้)  @param {{id, date, startTime, tally}} round
 * @param {Map<string,string>} names id → ชื่อ
 * @returns {string|null}
 */
export function newBadgeLine(rounds, round, names) {
  const before = rounds.filter((r) => r.id !== round.id && byDate(r, round) < 0);
  const opts = { today: round.date };
  const people = Object.keys(round.tally.people).filter((id) => names.get(id))
    .sort((x, y) => names.get(x).localeCompare(names.get(y), 'th'));
  const groups = new Map();   // 'ขาประจำ 10 รอบ' → ชื่อคนที่ได้เหมือนกัน
  for (const id of people) {
    const old = achievementsOf(id, before, opts);
    const got = achievementsOf(id, [...before, round], opts)
      .filter((b, i) => (b.key === 'perfect' ? b.now > old[i].now : b.level > old[i].level))
      .map((b) => (b.goal ? `${b.name} ${b.goal} ${b.unit}` : b.name)).join(', ');
    if (got) groups.set(got, [...(groups.get(got) ?? []), names.get(id)]);
  }
  if (!groups.size) return null;
  return `เหรียญใหม่: ${[...groups].map(([got, who]) => `${who.join(', ')} (${got})`).join(' · ')}`;
}

const RARE = ['pair', 'streak', 'wins', 'rounds'];   // ได้ยาก → ง่าย

/**
 * เหรียญเด่น 1 อันของคนหนึ่ง: แชมป์ซีซัน → ครบทุกระดับ → คืนไร้พ่าย → ระดับสูงสุดที่ได้ (เท่ากัน = อันที่ได้ยากกว่า)
 * @param {Array} badges จาก achievementsOf  @returns {object|null}
 */
export function featuredBadge(badges) {
  const score = (b) => (b.key === 'champion' ? 1000 : b.levels && b.level === b.levels ? 500 : b.key === 'perfect' ? 100 : b.level * 10)
    - RARE.indexOf(b.key);
  return badges.filter((b) => b.level).sort((x, y) => score(y) - score(x))[0] ?? null;
}
