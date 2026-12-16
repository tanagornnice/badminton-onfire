// ผลงานเดือนนี้ของสมาชิก (หน้าโปรไฟล์) — นับแบบเดียวกับหน้าสถิติแท็บ "เดือนนี้"
// อ่านเฉพาะรอบของเดือนนี้ แล้วจำไว้ 5 นาทีต่อก๊วน (เปิดโปรไฟล์หลายคนติดกัน = อ่านครั้งเดียว)
import { db, collection, getDocs, query, where } from './firebase.js';
import { inGroup } from './groups.js';
import { playerStats, statsRows, sessionsInRange } from './stats.js';
import { partnerStats, partnersOf } from './partners.js';

const KEEP_MS = 5 * 60 * 1000;
const cache = new Map();

async function read(gid, today, from) {
  const [sessSnap, memSnap] = await Promise.all([
    getDocs(query(collection(db, 'sessions'), where('date', '>=', `${today.slice(0, 7)}-01`))),
    getDocs(collection(db, 'members')),
  ]);
  const all = sessSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter(inGroup(gid));
  const snaps = await Promise.all(sessionsInRange(all, 'month', today, from)
    .map((s) => getDocs(collection(db, 'sessions', s.id, 'games'))));
  const games = snaps.flatMap((snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  const names = new Map(memSnap.docs.map((d) => [d.id, d.data().name]));
  return { rows: statsRows(playerStats(games, { excludeGuests: true }), names), pairs: partnerStats(games), names };
}

/**
 * @param {string|null} from วันเริ่มซีซันปัจจุบัน (เดือนที่เริ่มซีซันใหม่นับตั้งแต่วันนั้น)
 * @returns {Promise<{row:object|null, rank:number, total:number, partners:object}>} row null = เดือนนี้ยังไม่มีเกม
 */
export async function monthStatsOf(gid, mid, today, from = null) {
  const key = `${gid}|${today}|${from}`;
  let hit = cache.get(key);
  if (!hit || Date.now() - hit.at > KEEP_MS) {
    hit = { at: Date.now(), data: read(gid, today, from) };
    cache.set(key, hit);
    hit.data.catch(() => cache.delete(key));
  }
  const { rows, pairs, names } = await hit.data;
  const i = rows.findIndex((r) => r.id === mid);
  return { row: rows[i] ?? null, rank: i + 1, total: rows.length, partners: partnersOf(pairs, mid, names) };
}
