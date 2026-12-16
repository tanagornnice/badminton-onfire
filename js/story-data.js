// เกมของรอบที่ปิดแล้ว สำหรับเรื่องเล่าในหน้าคิวสด
// หน้าคิวสดเปิดบ่อยกว่าหน้าสถิติมาก → จำไว้ในเครื่อง 6 ชั่วโมงต่อก๊วน แทนการอ่านทุกรอบใหม่ทุกครั้งที่เปิดแอป
import { db, collection, getDocs } from './firebase.js';
import { inGroup } from './groups.js';
import { hasGames, roundTally } from './tally.js';

const KEEP_MS = 6 * 60 * 60 * 1000;
const FILL_MAX = 5;   // รอบที่ไม่มีรายการเกมย่อ: อ่านเกมแทนได้ไม่เกินกี่รอบ
const keyOf = (gid) => `pastGames:${gid}`;

function saved(gid) {
  try {
    const hit = JSON.parse(localStorage.getItem(keyOf(gid)));
    const age = Date.now() - hit.at;
    return age >= 0 && age < KEEP_MS && Array.isArray(hit.rounds) ? hit.rounds : null;
  } catch { return null; }
}

/** อ่านจาก server เท่านั้น — ออฟไลน์ได้ข้อมูลไม่ครบ ทำให้เรื่องเล่าผิด (เช่น "คู่กันครั้งแรก") */
async function fetchDocs(...path) {
  const snap = await getDocs(collection(db, ...path));
  if (snap.metadata.fromCache) throw new Error('ออฟไลน์ อ่านเกมรอบก่อนไม่ครบ');
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** @returns {Promise<Array|null>} รอบที่ปิดแล้ว (มี tally.games); null = รอบเก่ายังไม่ได้เตรียมข้อมูล */
export async function pastGames(gid) {
  const hit = saved(gid);
  if (hit) return hit;
  const closed = (await fetchDocs('sessions')).filter(inGroup(gid))
    .filter((s) => s.status === 'closed' && /^\d{4}-\d{2}-\d{2}$/.test(s.date || ''));
  if (closed.filter((s) => !hasGames(s)).length > FILL_MAX) return null;
  const rounds = await Promise.all(closed.map(async (s) => {
    const { v, games } = hasGames(s) ? s.tally : roundTally([], await fetchDocs('sessions', s.id, 'games'));
    return { id: s.id, date: s.date, startTime: s.startTime ?? '', status: 'closed', tally: { v, games } };
  }));
  try { localStorage.setItem(keyOf(gid), JSON.stringify({ at: Date.now(), rounds })); } catch { /* เต็ม/โหมดส่วนตัว = อ่านใหม่คราวหน้า */ }
  return rounds;
}
