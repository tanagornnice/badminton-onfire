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
 * ตัวเลขใหญ่ + ข้อความบนหน้าลงชื่อ
 * @param {{status:string, capacity:number}} session
 * @param {Array|null} entries null = รายชื่อยังไม่โหลด (ไม่โชว์ 0 ผิด ๆ)
 * @returns {{big:string, text:string}}
 */
export function rosterLead(session, entries) {
  if (!entries) return { big: `–/${session.capacity}`, text: 'กำลังโหลดรายชื่อ…' };
  const { confirmed, waitlist, free, full } = splitRoster(entries, session.capacity);
  const text = session.status !== 'open' ? 'รอบนี้ปิดแล้ว'
    : !full ? `ลงชื่อแล้ว ว่างอีก ${free} ที่`
    : waitlist.length ? `เต็มแล้ว มีสำรอง ${waitlist.length} คน` : 'เต็มแล้ว ลงชื่อเป็นสำรองได้';
  return { big: `${confirmed.length}/${session.capacity}`, text };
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
