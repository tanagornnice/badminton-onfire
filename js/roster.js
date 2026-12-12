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
