// แบ่ง entries เป็น confirmed / waitlist (pure — ไม่มี Firebase import, ทดสอบใน Node ได้)
// กติกา (spec ข้อ 4 Derived): เรียง entries ที่ status ≠ 'cancelled' ตาม signedAt
// → capacity คนแรก = confirmed, ที่เหลือ = waitlist

/** แปลง signedAt (Firestore Timestamp / Date / number / null) เป็น ms; null = ยังรอเวลา server → ไว้ท้ายสุด */
export function toMillis(t) {
  if (t == null) return Number.POSITIVE_INFINITY;
  if (typeof t === 'number') return t;
  if (t instanceof Date) return t.getTime();
  if (typeof t.toMillis === 'function') return t.toMillis();
  if (typeof t.seconds === 'number') return t.seconds * 1000 + Math.floor((t.nanoseconds || 0) / 1e6);
  return Number.POSITIVE_INFINITY;
}

/**
 * @param {Array<{id:string, status:string, signedAt:any}>} entries
 * @param {number} capacity
 * @returns {{confirmed: Array, waitlist: Array, free: number, full: boolean}}
 */
export function splitRoster(entries, capacity) {
  const active = entries
    .filter((e) => e.status !== 'cancelled')
    .slice()
    .sort((a, b) => (toMillis(a.signedAt) - toMillis(b.signedAt)) || String(a.id).localeCompare(String(b.id)));
  const confirmed = active.slice(0, capacity);
  const waitlist = active.slice(capacity);
  return {
    confirmed,
    waitlist,
    free: Math.max(0, capacity - confirmed.length),
    full: confirmed.length >= capacity,
  };
}

/**
 * บรรทัดแรกของการ์ดต้อนรับ
 * @param {{status:string, capacity:number}} session
 * @param {Array|null} entries null = รายชื่อยังไม่โหลด → คืน null (ไม่โชว์ "ลงแล้ว 0" ผิด ๆ)
 */
export function welcomeHeadline(session, entries) {
  if (session.status !== 'open') return 'รอบนี้ปิดแล้ว';
  if (!entries) return null;
  const { confirmed, free, full } = splitRoster(entries, session.capacity);
  return full ? 'เต็มแล้ว · ลงชื่อเข้ารายชื่อสำรองได้' : `ว่าง ${free} ที่ · ลงแล้ว ${confirmed.length}/${session.capacity}`;
}

/** เกมที่เล่นนานเกินนี้ถือว่าน่าจะลืมกด "จบเกม" */
export const STALE_GAME_MS = 3 * 60 * 60 * 1000;

/** เวลาที่ผ่านไป (ms) → "12 นาที" / "2 ชม. 5 นาที" / "นานกว่า 1 วัน" */
export function formatElapsed(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '0 นาที';
  const min = Math.floor(ms / 60000);
  if (min < 60) return `${min} นาที`;
  if (min >= 24 * 60) return 'นานกว่า 1 วัน';
  const hr = Math.floor(min / 60);
  const rest = min % 60;
  return rest ? `${hr} ชม. ${rest} นาที` : `${hr} ชม.`;
}

/** เกมนานผิดปกติ (≥ 3 ชม.) — ใช้เตือน "ลืมจบเกม?" */
export function isStaleGame(ms) {
  return Number.isFinite(ms) && ms >= STALE_GAME_MS;
}
