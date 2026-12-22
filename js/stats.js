// สกอร์ + สถิติรายคน (phase 2 ข้อ 2) — pure, ไม่มี Firebase import, ทดสอบใน Node ได้
// กติกา (ผู้ใช้อนุมัติ 2026-12-13):
//   Q1 เซ็ต 1 เก็บ scoreA / scoreB (จำนวนเต็ม 0..SCORE_MAX) ห้ามแต้มเท่ากัน → ผู้ชนะคิดจากแต้ม
//      (2026-12-14) เซ็ต 2 (ไม่บังคับ) เก็บ scoreA2 / scoreB2 กฎเดียวกัน — 2 เซ็ต: 2–0 ชนะ, 1–1 = เสมอ ('draw')
//      ผลต่างสกอร์ +/− รวมทุกเซ็ต
//      (2026-12-16) อันดับใช้แต้ม: ชนะ 3 / เสมอ 1 / แพ้ 0 ต่อเกม แทน %ชนะ
//   Q2 ไม่บังคับกรอก — เกมที่ไม่มีสกอร์และไม่มี winner นับเป็นเกมที่เล่น แต่ไม่นับชนะ/แพ้ (เลือกฝั่งที่ชนะตอนจบเกมโดยไม่ใส่สกอร์ได้)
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

/**
 * แปลงช่องกรอกสกอร์ 1–2 เซ็ต (เซ็ตละกฎเดียวกับ parseScore)
 * @param {[any, any]} set1
 * @param {[any, any] | null} set2 ว่างทั้งคู่/null = ไม่มีเซ็ต 2
 * @returns {{ok:true, score:{scoreA:number, scoreB:number, scoreA2?:number, scoreB2?:number}|null} | {ok:false, error:string}}
 */
export function parseSets(set1, set2) {
  const noSet2 = !set2 || (blank(set2[0]) && blank(set2[1]));
  const r1 = parseScore(set1[0], set1[1]);
  if (!r1.ok) return r1;
  if (noSet2) return r1;
  if (!r1.score) return { ok: false, error: 'กรอกเซ็ตที่ 1 ก่อน' };
  const r2 = parseScore(set2[0], set2[1]);
  if (!r2.ok) return { ok: false, error: `เซ็ตที่ 2: ${r2.error}` };
  return { ok: true, score: { ...r1.score, scoreA2: r2.score.scoreA, scoreB2: r2.score.scoreB } };
}

/** มีเซ็ต 2 ที่ใช้ได้ไหม (ต้องมีเซ็ต 1 ที่ใช้ได้ด้วย) */
export function hasSet2(game) {
  return isValidScore(game) && isScore(game?.scoreA2) && isScore(game?.scoreB2) && game.scoreA2 !== game.scoreB2;
}

/**
 * ผลเกม: 2 เซ็ต → นับเซ็ต (1–1 = 'draw'); เซ็ตเดียว → ตามแต้ม; ไม่มีสกอร์ → game.winner ('A'|'B') หรือ null
 * @returns {'A'|'B'|'draw'|null}
 */
export function gameResult(game) {
  if (hasSet2(game)) {
    const a = (game.scoreA > game.scoreB ? 1 : 0) + (game.scoreA2 > game.scoreB2 ? 1 : 0);
    return a === 2 ? 'A' : a === 0 ? 'B' : 'draw';
  }
  const byScore = gameWinner(game);
  if (byScore) return byScore;
  return game?.winner === 'A' || game?.winner === 'B' ? game.winner : null;
}

/** 'A' | 'B' | null (ไม่มีสกอร์) — ดูเฉพาะเซ็ต 1 */
export function gameWinner(game) {
  if (!isValidScore(game)) return null;
  return game.scoreA > game.scoreB ? 'A' : 'B';
}

/**
 * ผู้ชนะของเกม 'A'|'B'|null — เสมอ = null (โหมดทีม: ไม่มีผู้ครองคอร์ท → ออกทั้งคู่)
 */
export function resultWinner(game) {
  const r = gameResult(game);
  return r === 'A' || r === 'B' ? r : null;
}

const isGuest = (id) => String(id).startsWith('guest_');

/**
 * รวมสถิติรายคน
 * @param {Array} games games (จากรอบเดียวหรือหลายรอบรวมกัน)
 * @param {{excludeGuests?: boolean}} [opts]
 * @returns {Map<string, {games:number, scored:number, wins:number, losses:number, draws:number, pointsFor:number, pointsAgainst:number}>}
 */
export function playerStats(games, { excludeGuests = false } = {}) {
  const m = new Map();
  const get = (id) => {
    if (!m.has(id)) m.set(id, { games: 0, scored: 0, wins: 0, losses: 0, draws: 0, pointsFor: 0, pointsAgainst: 0 });
    return m.get(id);
  };
  for (const g of games) {
    if (g.status !== 'done') continue;
    const result = gameResult(g);
    const hasScore = isValidScore(g); // แต้มบวกเฉพาะเมื่อมีสกอร์จริง
    const two = hasSet2(g);
    const ptsA = hasScore ? g.scoreA + (two ? g.scoreA2 : 0) : 0;
    const ptsB = hasScore ? g.scoreB + (two ? g.scoreB2 : 0) : 0;
    const sides = [['A', g.teamA || [], ptsA, ptsB], ['B', g.teamB || [], ptsB, ptsA]];
    for (const [side, team, mine, theirs] of sides) {
      for (const id of team) {
        if (excludeGuests && isGuest(id)) continue;
        const s = get(id);
        s.games += 1;
        if (!result) continue;
        s.scored += 1;
        if (result === 'draw') s.draws += 1;
        else if (result === side) s.wins += 1;
        else s.losses += 1;
        if (hasScore) {
          s.pointsFor += mine;
          s.pointsAgainst += theirs;
        }
      }
    }
  }
  return m;
}

export const WIN_POINTS = 3;
export const DRAW_POINTS = 1;

/** ผลต่างสกอร์ "+19" / "−2" / "0" */
export const fmtDiff = (d) => (d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '0');

/** "ชนะ 6 · เสมอ 1 · แพ้ 1" (ไม่มีเสมอ = ไม่พูดถึง) */
export const recordText = (r) => [`ชนะ ${r.wins}`, r.draws ? `เสมอ ${r.draws}` : null, `แพ้ ${r.losses}`].filter(Boolean).join(' · ');

/**
 * แถวสำหรับตารางสถิติ เรียง: แต้ม → ผลต่างสกอร์ → ชนะมากสุด → เกมมากสุด → ชื่อ (ผู้ใช้เลือก 2026-12-16)
 * @param {Map} stats ผลจาก playerStats
 * @param {Map<string,string>} names entryId/memberId → ชื่อ
 */
export function statsRows(stats, names) {
  const rows = [...stats].map(([id, s]) => ({
    id,
    name: names.get(id) || id,
    ...s,
    points: s.scored ? s.wins * WIN_POINTS + s.draws * DRAW_POINTS : null,   // null = ยังไม่มีเกมที่มีผล
    winRate: s.scored ? Math.round((s.wins / s.scored) * 100) : null,
    diff: s.pointsFor - s.pointsAgainst,
  }));
  const pts = (r) => r.points ?? -1;
  return rows.sort((x, y) => pts(y) - pts(x)
    || y.diff - x.diff
    || y.wins - x.wins
    || y.games - x.games
    || x.name.localeCompare(y.name, 'th'));
}

/**
 * อันดับของฉันบนหัวหน้าสถิติ (rows เรียงแล้วจาก statsRows)
 * @returns {{big:number|null, title:string, sub:string|null}|null} null = ไม่รู้ว่าฉันคือใคร
 */
export function rankLead(rows, myId) {
  const say = (title, sub = null, big = null) => ({ big, title, sub });
  if (!rows.length) return say('ยังไม่มีเกมที่จบในช่วงนี้');
  if (!myId) return null;
  const i = rows.findIndex((r) => r.id === myId);
  if (i < 0) return say('คุณยังไม่มีเกมในช่วงนี้');
  const r = rows[i];
  if (r.points == null) return say(`${r.name} เล่นแล้ว ${r.games} เกม`, 'ยังไม่มีเกมที่บันทึกผลแพ้ชนะ');
  return say(`${r.name} อยู่อันดับ ${i + 1} จาก ${rows.length} คน`,
    `${recordText(r)} · ผลต่าง ${fmtDiff(r.diff)}`, r.points);
}

/** วันเริ่มนับสถิติของก๊วน (ปุ่มรีเซ็ตเดิม — ตอนนี้ใช้ผ่าน seasons.js) 'YYYY-MM-DD' หรือ null = นับทั้งหมด */
export const statsFromOf = (config) => (/^\d{4}-\d{2}-\d{2}$/.test(config?.statsFrom || '') ? config.statsFrom : null);

/**
 * เลือกรอบตามช่วงของหน้าสถิติ (เรียงใหม่ → เก่า)
 * @param {Array<{id:string, date?:string, startTime?:string}>} sessions
 * @param {'month'|'all'} range  month = เดือนเดียวกับ today
 * @param {string} today YYYY-MM-DD (เวลาไทย)
 * @param {string|null} [from] วันเริ่มนับ (รวมวันนั้น)
 * @param {string|null} [to] วันเริ่มของซีซันถัดไป (ไม่รวมวันนั้น)
 */
export function sessionsInRange(sessions, range, today, from = null, to = null) {
  const month = String(today).slice(0, 7);
  return sessions
    .filter((s) => typeof s.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.date))
    .filter((s) => range === 'all' || s.date.slice(0, 7) === month)
    .filter((s) => (!from || s.date >= from) && (!to || s.date < to))
    .sort((a, b) => `${b.date} ${b.startTime || ''}`.localeCompare(`${a.date} ${a.startTime || ''}`));
}

/**
 * บรรทัดสรุปผลเล่นของรอบ (ต่อท้ายข้อความเก็บเงินที่ส่ง LINE)
 * "เล่น N เกม · ชนะเยอะสุด: ชื่อ, ชื่อ (W)" — ไม่มีเกมจบ → null; ไม่มีใครชนะ → แค่จำนวนเกม
 * @param {Array} games  games ของรอบ
 * @param {Map<string,string>} names  id → ชื่อ
 */
export function sessionResultLine(games, names) {
  const done = games.filter((g) => g.status === 'done').length;
  if (!done) return null;
  const head = `เล่น ${done} เกม`;
  const rows = [...playerStats(games)].map(([id, s]) => ({ name: names.get(id) || id, wins: s.wins }));
  const top = Math.max(0, ...rows.map((r) => r.wins));
  if (!top) return head;
  const best = rows.filter((r) => r.wins === top).map((r) => r.name).sort((a, b) => a.localeCompare(b, 'th'));
  const shown = best.length > 3 ? `${best.slice(0, 3).join(', ')} และอีก ${best.length - 3} คน` : best.join(', ');
  return `${head} · ชนะเยอะสุด: ${shown} (${top})`;
}

/**
 * บรรทัดยอดลูกขนไก่ของช่วงเวลา (หน้าสถิติ เดือนนี้/ทั้งหมด)
 * นับเฉพาะรอบที่ปิดแล้วและมีจำนวนลูก (จำนวนเต็ม ≥ 0) — ไม่มีเลย → null
 * @param {Array<{status?:string, shuttleCount?:number}>} sessions
 * @returns {string|null} "ใช้ลูก N ลูก (จาก M รอบที่ปิดแล้ว) · เฉลี่ย X ลูก/รอบ"
 */
export function shuttleUsageLine(sessions) {
  const counts = sessions
    .filter((s) => s.status === 'closed' && Number.isInteger(s.shuttleCount) && s.shuttleCount >= 0)
    .map((s) => s.shuttleCount);
  if (counts.length === 0) return null;
  const total = counts.reduce((a, b) => a + b, 0);
  const avg = Math.round((total / counts.length) * 10) / 10;
  const fmt = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });
  return `ใช้ลูก ${fmt(total)} ลูก (จาก ${counts.length} รอบที่ปิดแล้ว) · เฉลี่ย ${fmt(avg)} ลูก/รอบ`;
}
