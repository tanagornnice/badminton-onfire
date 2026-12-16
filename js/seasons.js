// ซีซันของก๊วน (pure — ไม่มี Firebase import, ทดสอบใน Node ได้)
// เก็บแค่ seasons: [{ name, from }] ที่ตั้งค่าก๊วน — ซีซันจบเองในวันก่อนซีซันถัดไปเริ่ม, อันดับคิดสดจากเกมจริง
// statsFrom = ฟิลด์ของ "รีเซ็ตสถิติ" เดิม (SW v38–v39): ยังเขียนควบไปด้วยให้แอปเวอร์ชันเก่านับตรงกัน
import { statsFromOf } from './stats.js';
import { thaiDateYear } from './line-text.js';

export const SEASON_NAME_MAX = 30;
const isDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
const byFrom = (x, y) => x.from.localeCompare(y.from);

/** ซีซันทั้งหมดของก๊วน เก่า → ใหม่ */
export function seasonsOf(config) {
  if (Array.isArray(config?.seasons)) {
    return config.seasons.filter((s) => s && s.name && isDate(s.from)).map(({ name, from }) => ({ name, from })).sort(byFrom);
  }
  const from = statsFromOf(config);
  return from ? [{ name: 'ซีซัน 1', from }] : [];
}

/** ซีซันที่กำลังแข่งอยู่ {name, from} หรือ null */
export const currentSeason = (seasons, today) => seasons.filter((s) => s.from <= today).at(-1) ?? null;

/** ตัวเลือกของหน้าสถิติ ใหม่ → เก่า; to = ไม่รวมวันนั้น; ว่าง = ยังไม่มีซีซันที่เริ่มแล้ว */
export function seasonPeriods(seasons, today) {
  const started = seasons.map((s, i) => ({ key: s.from, name: s.name, from: s.from, to: seasons[i + 1]?.from ?? null }))
    .filter((s) => s.from <= today);
  if (!started.length) return [];
  return [
    ...started.reverse(),
    { key: 'before', name: 'ก่อนเริ่มซีซัน', from: null, to: seasons[0].from },
    { key: 'all', name: 'ทุกซีซัน', from: null, to: null },
  ];
}

const dayBefore = (ymd) => new Date(Date.parse(`${ymd}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

export function periodText({ from, to }) {
  if (from && to) return `${thaiDateYear(from)} – ${thaiDateYear(dayBefore(to))}`;
  if (from) return `ตั้งแต่ ${thaiDateYear(from)}`;
  return to ? `ถึง ${thaiDateYear(dayBefore(to))}` : 'ทุกรอบ';
}

export function nextSeasonName(seasons) {
  let n = seasons.length + 1;
  while (seasons.some((s) => s.name === `ซีซัน ${n}`)) n += 1;
  return `ซีซัน ${n}`;
}

export function validateSeasonName(name) {
  const n = String(name ?? '').trim();
  if (!n) return 'ใส่ชื่อซีซันก่อน';
  return n.length > SEASON_NAME_MAX ? `ชื่อซีซันยาวได้ไม่เกิน ${SEASON_NAME_MAX} ตัวอักษร` : null;
}

export function validateSeason(seasons, name, from) {
  const error = validateSeasonName(name);
  if (error) return error;
  if (!isDate(from)) return 'เลือกวันที่เริ่มก่อน';
  const same = seasons.find((s) => s.from === from);
  return same ? `"${same.name}" เริ่มวันนี้อยู่แล้ว` : null;
}

export const addSeason = (seasons, name, from) => [...seasons, { name: name.trim(), from }].sort(byFrom);
export const renameSeason = (seasons, from, name) => seasons.map((s) => (s.from === from ? { name: name.trim(), from } : s));
export const removeSeason = (seasons, from) => seasons.filter((s) => s.from !== from);

/** ฟิลด์ที่บันทึกลงตั้งค่าก๊วน */
export const seasonFields = (seasons, today) => ({ seasons, statsFrom: currentSeason(seasons, today)?.from ?? null });
