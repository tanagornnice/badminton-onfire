// สกอร์ + สถิติรายคน (phase 2 ข้อ 2) — pure, ไม่มี Firebase import, ทดสอบใน Node ได้
// กติกา (ผู้ใช้อนุมัติ 2026-12-13):
//   Q1 เกมละ 1 เซ็ต เก็บ scoreA / scoreB (จำนวนเต็ม 0..SCORE_MAX) ห้ามเสมอ → ผู้ชนะคิดจากแต้ม
//   Q2 ไม่บังคับกรอก — เกมที่ไม่มีสกอร์และไม่มี winner นับเป็นเกมที่เล่น แต่ไม่นับชนะ/แพ้ (โหมดทีมเลือก winner ได้)
//   Q5 สถิติรวมไม่รวมแขก (id ขึ้นต้น 'guest_') — แขกเห็นเฉพาะสถิติในรอบนั้น
//   นับเฉพาะเกมที่ status == 'done'

/** เพดานแต้ม (กันพิมพ์ผิด) — ต้องตรงกับ firestore.rules */
export const SCORE_MAX = 99;

const isScore = (n) => Number.isInteger(n) && n >= 0 && n <= SCORE_MAX;
const blank = (v) => v == null || String(v).trim() === '';

/**
 * แปลงค่าจากช่องกรอกสกอร์
 * @returns {{ok:true, score:{scoreA:number, scoreB:number}|null} | {ok:false, error:string}}
 *   score null = ข้ามสกอร์ (ว่างทั้ง 2 ช่อง)
 */
export function parseScore(a, b) {
  if (blank(a) && blank(b)) return { ok: true, score: null };
  if (blank(a) || blank(b)) return { ok: false, error: 'กรอกแต้มให้ครบทั้ง 2 ทีม หรือเว้นว่างทั้งคู่' };
  const toInt = (v) => (/^\d+$/.test(String(v).trim()) ? Number(String(v).trim()) : NaN);
  const scoreA = toInt(a);
  const scoreB = toInt(b);
  if (!isScore(scoreA) || !isScore(scoreB)) return { ok: false, error: `แต้มต้องเป็นจำนวนเต็ม 0–${SCORE_MAX}` };
  if (scoreA === scoreB) return { ok: false, error: 'แต้มเสมอกันไม่ได้' };
  return { ok: true, score: { scoreA, scoreB } };
}

/** เกมนี้มีสกอร์ที่ใช้ได้ไหม */
export function isValidScore(game) {
  return isScore(game?.scoreA) && isScore(game?.scoreB) && game.scoreA !== game.scoreB;
}

/** 'A' | 'B' | null (ไม่มีสกอร์) */
export function gameWinner(game) {
  if (!isValidScore(game)) return null;
  return game.scoreA > game.scoreB ? 'A' : 'B';
}

/**
 * ผู้ชนะของเกม: สกอร์ถูกต้อง → จากสกอร์, ไม่งั้นใช้ game.winner ('A'|'B'), ไม่งั้น null
 * (gameWinner เดิมยังคิดจากสกอร์อย่างเดียว — scoreText ใช้)
 */
export function resultWinner(game) {
  const byScore = gameWinner(game);
  if (byScore) return byScore;
  return game?.winner === 'A' || game?.winner === 'B' ? game.winner : null;
}

const isGuest = (id) => String(id).startsWith('guest_');

/**
 * รวมสถิติรายคน
 * @param {Array} games games (จากรอบเดียวหรือหลายรอบรวมกัน)
 * @param {{excludeGuests?: boolean}} [opts]
 * @returns {Map<string, {games:number, scored:number, wins:number, losses:number, pointsFor:number, pointsAgainst:number}>}
 */
export function playerStats(games, { excludeGuests = false } = {}) {
  const m = new Map();
  const get = (id) => {
    if (!m.has(id)) m.set(id, { games: 0, scored: 0, wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0 });
    return m.get(id);
  };
  for (const g of games) {
    if (g.status !== 'done') continue;
    const winner = resultWinner(g);
    const hasScore = isValidScore(g); // แต้มบวกเฉพาะเมื่อมีสกอร์จริง
    const sides = [['A', g.teamA || [], g.scoreA, g.scoreB], ['B', g.teamB || [], g.scoreB, g.scoreA]];
    for (const [side, team, mine, theirs] of sides) {
      for (const id of team) {
        if (excludeGuests && isGuest(id)) continue;
        const s = get(id);
        s.games += 1;
        if (!winner) continue;
        s.scored += 1;
        if (winner === side) s.wins += 1; else s.losses += 1;
        if (hasScore) {
          s.pointsFor += mine;
          s.pointsAgainst += theirs;
        }
      }
    }
  }
  return m;
}

/**
 * แถวสำหรับตารางสถิติ เรียง: ชนะมากสุด → %ชนะ → เกมมากสุด → ชื่อ
 * @param {Map} stats ผลจาก playerStats
 * @param {Map<string,string>} names entryId/memberId → ชื่อ
 */
export function statsRows(stats, names) {
  const rows = [...stats].map(([id, s]) => ({
    id,
    name: names.get(id) || id,
    ...s,
    winRate: s.scored ? Math.round((s.wins / s.scored) * 100) : null,
    diff: s.pointsFor - s.pointsAgainst,
  }));
  const rate = (r) => (r.winRate == null ? -1 : r.winRate);
  return rows.sort((x, y) => y.wins - x.wins
    || rate(y) - rate(x)
    || y.games - x.games
    || x.name.localeCompare(y.name, 'th'));
}

/**
 * เลือกรอบตามช่วงของหน้าสถิติ (เรียงใหม่ → เก่า)
 * @param {Array<{id:string, date?:string, startTime?:string}>} sessions
 * @param {'month'|'all'} range  month = เดือนเดียวกับ today
 * @param {string} today YYYY-MM-DD (เวลาไทย)
 */
export function sessionsInRange(sessions, range, today) {
  const month = String(today).slice(0, 7);
  return sessions
    .filter((s) => typeof s.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.date))
    .filter((s) => range === 'all' || s.date.slice(0, 7) === month)
    .sort((a, b) => `${b.date} ${b.startTime || ''}`.localeCompare(`${a.date} ${a.startTime || ''}`));
}
