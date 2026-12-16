// รอบไหนคือ "รอบปัจจุบัน" ของก๊วน (pure — ทดสอบใน Node ได้)
const NIGHT_MS = 4 * 3600000;   // ถึงตี 4 ยังนับเป็นคืนเดิม (รอบที่เล่นข้ามเที่ยงคืน)
const part = (ms, options) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', ...options }).format(new Date(ms));

/** วันเล่นตามเวลาไทย (YYYY-MM-DD) */
export const playDay = (now = Date.now()) => part(now - NIGHT_MS, {});

/** เวลาของคืนนั้น 'HH:MM' — หลังเที่ยงคืนนับต่อเป็น 24:xx */
function playTime(now) {
  const [hr, min] = part(now, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).split(':');
  return `${String(Number(hr) + (Number(hr) < 4 ? 24 : 0)).padStart(2, '0')}:${min}`;
}

/**
 * รอบปัจจุบันจากรอบที่เปิดอยู่: รอบวันนี้ (ที่เริ่มแล้วล่าสุด ไม่งั้นรอบแรกของวัน) → รอบถัดไป → รอบเก่าที่ยังไม่ปิด
 * @returns {{id:string, date:string, today:boolean}|null}
 */
export function pickLive(open, now = Date.now()) {
  const list = [...open].sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
  const day = playDay(now);
  const todays = list.filter((s) => s.date === day);
  const s = todays.filter((x) => x.startTime <= playTime(now)).at(-1) ?? todays[0]
    ?? list.find((x) => x.date > day) ?? list.at(-1);
  return s ? { id: s.id, date: s.date, today: s.date === day } : null;
}

/** 'วันนี้' / 'พรุ่งนี้' / 'อีก 7 วัน' / 'ผ่านมาแล้ว' */
export function dayTag(date, now = Date.now()) {
  const days = Math.round((Date.parse(date) - Date.parse(playDay(now))) / 86400000);
  return days === 0 ? 'วันนี้' : days === 1 ? 'พรุ่งนี้' : days > 1 ? `อีก ${days} วัน` : 'ผ่านมาแล้ว';
}
