// สรุปประจำเดือนสำหรับส่ง LINE (pure — ไม่มี Firebase import, ทดสอบใน Node ได้)
// นับเฉพาะรอบที่ปิดแล้ว; แขกนับเป็นคนมา แต่ไม่ติดอันดับ
import { payersOf, formatBaht } from './cost.js';
import { playerStats } from './stats.js';
import { TH_MONTH } from './line-text.js';

/** '2026-12-16' → '2026-12'; back = -1 → เดือนก่อน */
export function monthKey(today, back = 0) {
  const [y, m] = today.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + back, 1)).toISOString().slice(0, 7);
}

/** '2026-12' → 'ธ.ค. 2569' */
export const monthLabel = (month) => {
  const [y, m] = month.split('-').map(Number);
  return `${TH_MONTH[m - 1]} ${y + 543}`;
};

const isGuest = (id) => String(id).startsWith('guest_');

/** คนที่ได้ค่ามากสุด → "ชื่อ, ชื่อ และอีก N คน (ค่า หน่วย)" หรือ null */
function topLine(label, counts, names, unit) {
  const top = Math.max(0, ...counts.values());
  if (!top) return null;
  const best = [...counts].filter(([, n]) => n === top).map(([id]) => names.get(id) || id)
    .sort((a, b) => a.localeCompare(b, 'th'));
  const shown = best.length > 3 ? `${best.slice(0, 3).join(', ')} และอีก ${best.length - 3} คน` : best.join(', ');
  return `${label}: ${shown} (${top} ${unit})`;
}

/**
 * @param {{groupName:string, month:string, rounds:Array<{session, entries:Array, games:Array}>, names:Map<string,string>}} opts
 *   rounds = รอบที่ปิดแล้วของเดือนนั้น, names = ชื่อปัจจุบันของสมาชิก (ไม่มี → ใช้ชื่อในรอบ)
 * @returns {string|null} null = ไม่มีรอบ
 */
export function formatMonthSummary({ groupName, month, rounds, names }) {
  if (!rounds.length) return null;
  const n = rounds.length;
  const allNames = new Map();
  const visits = new Map();
  const people = new Set();
  let heads = 0, court = 0, shuttleCost = 0, shuttles = 0;
  for (const { session: s, entries } of rounds) {
    for (const e of payersOf(entries)) {
      heads += 1;
      people.add(e.id);
      allNames.set(e.id, e.name);
      if (!isGuest(e.id)) visits.set(e.id, (visits.get(e.id) || 0) + 1);
    }
    court += Number(s.courtFee) || 0;
    shuttleCost += (Number(s.shuttleCount) || 0) * (Number(s.shuttlePrice) || 0);
    shuttles += Number(s.shuttleCount) || 0;
  }
  for (const [id, name] of names) allNames.set(id, name);

  const games = rounds.flatMap((r) => r.games);
  const done = games.filter((g) => g.status === 'done').length;
  const wins = new Map([...playerStats(games, { excludeGuests: true })].map(([id, s]) => [id, s.wins]));
  const perHead = rounds.map((r) => Number(r.session.perHead)).filter((x) => x > 0);
  const round2 = (x) => Math.round(x * 100) / 100;
  const avg = (x) => Math.round(x * 10) / 10;

  return [
    `📊 สรุปเดือน ${monthLabel(month)} — ก๊วน${groupName ? ` ${groupName}` : ''}`,
    [`เล่น ${n} รอบ`, done ? `${done} เกม` : null].filter(Boolean).join(' · '),
    people.size ? [`มาเล่น ${people.size} คน`, n > 1 ? `เฉลี่ย ${avg(heads / n)} คน/รอบ` : null].filter(Boolean).join(' · ') : null,
    topLine('มาบ่อยสุด', visits, allNames, 'รอบ'),
    topLine('ชนะเยอะสุด', wins, allNames, 'เกม'),
    court + shuttleCost > 0
      ? `ค่าใช้จ่าย ${formatBaht(round2(court + shuttleCost))} บาท (คอร์ท ${formatBaht(round2(court))} + ลูก ${formatBaht(round2(shuttleCost))})` : null,
    [
      shuttles ? `ใช้ลูก ${shuttles} ลูก` : null,
      perHead.length ? `เฉลี่ยคนละ ${formatBaht(Math.round(perHead.reduce((a, b) => a + b, 0) / perHead.length))} บาท/รอบ` : null,
    ].filter(Boolean).join(' · ') || null,
  ].filter(Boolean).join('\n');
}
