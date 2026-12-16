// ผลงานเดือนนี้ + เหรียญของสมาชิก (หน้าโปรไฟล์)
// อ่านแบบครั้งเดียวแล้วจำไว้ 5 นาทีต่อก๊วน (เปิดโปรไฟล์หลายคนติดกัน = อ่านครั้งเดียว)
import { db, collection, getDocs } from './firebase.js';
import { inGroup } from './groups.js';
import { playerStats, statsRows, sessionsInRange } from './stats.js';
import { partnerStats, partnersOf } from './partners.js';
import { roundTally, hasTally, tallyGames } from './tally.js';
import { achievementsOf } from './achievements.js';

const KEEP_MS = 5 * 60 * 1000;
const FILL_MAX = 5;   // รอบที่ยังไม่มีผลย่อ: อ่านเกมแทนได้ไม่เกินกี่รอบ (มากกว่านี้เปลืองโควตาอ่าน → รอแอดมินเตรียมข้อมูล)
const cache = new Map();
const docsOf = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

function keep(key, load) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at <= KEEP_MS) return hit.data;
  const data = load();
  cache.set(key, { at: Date.now(), data });
  data.catch(() => cache.delete(key));
  return data;
}
const read = (...path) => keep(path.join('/'), async () => docsOf(await getDocs(collection(db, ...path))));
const groupSessions = async (gid) => (await read('sessions')).filter(inGroup(gid));
const memberNames = async () => new Map((await read('members')).map((m) => [m.id, m.name]));

/**
 * นับแบบเดียวกับหน้าสถิติแท็บ "เดือนนี้"
 * @param {string|null} from วันเริ่มซีซันปัจจุบัน (เดือนที่เริ่มซีซันใหม่นับตั้งแต่วันนั้น)
 * @returns {Promise<{row:object|null, rank:number, total:number, partners:object}>} row null = เดือนนี้ยังไม่มีเกม
 */
export async function monthStatsOf(gid, mid, today, from = null) {
  const { rows, pairs, names } = await keep(`month|${gid}|${today}|${from}`, async () => {
    const [sessions, names] = await Promise.all([groupSessions(gid), memberNames()]);
    const games = (await Promise.all(sessionsInRange(sessions, 'month', today, from).map((s) => tallyGames(s) ?? read('sessions', s.id, 'games')))).flat();
    return { rows: statsRows(playerStats(games, { excludeGuests: true }), names), pairs: partnerStats(games), names };
  });
  const i = rows.findIndex((r) => r.id === mid);
  return { row: rows[i] ?? null, rank: i + 1, total: rows.length, partners: partnersOf(pairs, mid, names) };
}

/**
 * ผลย่อของทุกรอบที่ปิดแล้วของก๊วน
 * @param {() => Promise<Array>} [load] รายการรอบของก๊วนที่หน้าจออ่านมาแล้ว (ไม่ต้องอ่านซ้ำ)
 * @returns {Promise<{rounds:Array, waiting:number}>} waiting > 0 = รอบเก่ายังไม่ได้เตรียมข้อมูล คิดเหรียญไม่ได้
 */
export const closedRounds = (gid, load = () => groupSessions(gid)) => keep(`rounds|${gid}`, async () => {
  const closed = (await load()).filter((s) => s.status === 'closed' && /^\d{4}-\d{2}-\d{2}$/.test(s.date || ''));
  const missing = closed.filter((s) => !hasTally(s));
  if (missing.length > FILL_MAX) return { rounds: [], waiting: missing.length };
  const rounds = await Promise.all(closed.map(async ({ id, date, startTime, tally }) => ({
    id, date, startTime,
    tally: hasTally({ tally }) ? tally : roundTally(...await Promise.all([read('sessions', id, 'entries'), read('sessions', id, 'games')])),
  })));
  return { rounds, waiting: 0 };
});

/** เหรียญของคนหนึ่ง — ข้อมูลสำหรับ badgesView */
export async function badgesOf(gid, mid, today, seasons) {
  const [{ rounds, waiting }, names] = await Promise.all([closedRounds(gid), memberNames()]);
  return { badges: achievementsOf(mid, rounds, { seasons, today }), names, waiting };
}
