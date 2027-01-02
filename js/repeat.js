// เปิดรอบซ้ำสัปดาห์ถัดไป (pure — ไม่มี Firebase import, ทดสอบใน Node ได้)
import { courtNames } from './courts.js';

const DAY_MS = 86400000;
const toDay = (ymd) => Date.parse(`${ymd}T00:00:00Z`) / DAY_MS;
const toYmd = (day) => new Date(day * DAY_MS).toISOString().slice(0, 10);

/** วันเดียวกันของสัปดาห์ถัดไป — เว้นไปหลายสัปดาห์ก็เลื่อนจนไม่ใช่วันที่ผ่านมาแล้ว */
export function nextWeek(date, today) {
  const weeks = Math.max(1, Math.ceil((toDay(today) - toDay(date)) / 7));
  return toYmd(toDay(date) + weeks * 7);
}

const byLatest = (a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`);

/**
 * รอบที่เสนอให้ซ้ำ: รอบล่าสุดของแต่ละวันในสัปดาห์ ภายใน 2 สัปดาห์ก่อนรอบล่าสุด (เล่นพุธ+เสาร์ → 2 ตัวเลือก)
 * รอบที่ยังไม่ถึงวันไม่ใช้เป็นต้นแบบ นอกจากไม่มีรอบอื่นเลย (กันกดซ้ำแล้วเลยไปอีกสัปดาห์)
 */
export function repeatSources(sessions, today) {
  const past = sessions.filter((s) => s.date <= today);
  const list = [...(past.length ? past : sessions)].sort(byLatest);
  if (!list.length) return [];
  const from = toDay(list[0].date) - 13;
  const seen = new Set();
  return list.filter((s) => {
    const weekday = ((toDay(s.date) % 7) + 7) % 7;
    if (toDay(s.date) < from || seen.has(weekday)) return false;
    seen.add(weekday);
    return true;
  });
}

/** ค่าของรอบใหม่จากรอบเดิม — ไม่เอารายชื่อ ทีม คู่ที่ล็อก เกม ลูก และยอดเงินมาด้วย */
export function repeatForm(session, today) {
  return {
    date: nextWeek(session.date, today),
    startTime: session.startTime, endTime: session.endTime, venue: session.venue,
    courts: session.courts?.length || 2, courtNames: courtNames(session), capacity: session.capacity,
    queueMode: session.queueMode === 'teams' ? 'teams' : 'rotate',
    ...(session.pairStyle === 'near' ? { pairStyle: 'near' } : {}),
  };
}

/** รอบที่เปิดอยู่แล้วในวันและเวลาเริ่มเดียวกัน */
export const sameRound = (sessions, form) =>
  sessions.find((s) => s.status === 'open' && s.date === form.date && s.startTime === form.startTime) ?? null;
