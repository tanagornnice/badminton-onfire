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

/** คนที่ได้ค่ามากสุด → { ids, names (สูงสุด 3), more, value } หรือ null */
function topOf(counts, names) {
  const top = Math.max(0, ...counts.values());
  if (!top) return null;
  const best = [...counts].filter(([, n]) => n === top).map(([id]) => ({ id, name: names.get(id) || id }))
    .sort((a, b) => a.name.localeCompare(b.name, 'th'));
  const shown = best.slice(0, 3);
  return { ids: shown.map((p) => p.id), names: shown.map((p) => p.name), more: Math.max(0, best.length - 3), value: top };
}

/** "มาบ่อยสุด: ชื่อ, ชื่อ และอีก N คน (ค่า หน่วย)" */
const topLine = (label, top, unit) => (top
  ? `${label}: ${top.names.join(', ')}${top.more ? ` และอีก ${top.more} คน` : ''} (${top.value} ${unit})` : null);

/**
 * ตัวเลขของเดือน ใช้ร่วมกันทั้งข้อความและรูป
 * @param {{groupName:string, month:string, rounds:Array<{session, entries:Array, games:Array}>, names:Map<string,string>}} opts
 *   rounds = รอบที่ปิดแล้วของเดือนนั้น, names = ชื่อปัจจุบันของสมาชิก (ไม่มี → ใช้ชื่อในรอบ)
 * @returns {object|null} null = ไม่มีรอบ
 */
export function monthFacts({ groupName, month, rounds, names }) {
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

  return {
    groupName, month, rounds: n, games: done, people: people.size,
    avgPeople: avg(heads / n), shuttles,
    visits: topOf(visits, allNames),
    wins: topOf(wins, allNames),
    cost: { court: round2(court), shuttle: round2(shuttleCost), total: round2(court + shuttleCost) },
    avgPerHead: perHead.length ? Math.round(perHead.reduce((a, b) => a + b, 0) / perHead.length) : null,
  };
}

/** ข้อความส่ง LINE; รับ opts เดียวกับ monthFacts — null = ไม่มีรอบ */
export function formatMonthSummary(opts) {
  const f = monthFacts(opts);
  if (!f) return null;
  return [
    `📊 สรุปเดือน ${monthLabel(f.month)} — ก๊วน${f.groupName ? ` ${f.groupName}` : ''}`,
    [`เล่น ${f.rounds} รอบ`, f.games ? `${f.games} เกม` : null].filter(Boolean).join(' · '),
    f.people ? [`มาเล่น ${f.people} คน`, f.rounds > 1 ? `เฉลี่ย ${f.avgPeople} คน/รอบ` : null].filter(Boolean).join(' · ') : null,
    topLine('มาบ่อยสุด', f.visits, 'รอบ'),
    topLine('ชนะเยอะสุด', f.wins, 'เกม'),
    f.cost.total > 0
      ? `ค่าใช้จ่าย ${formatBaht(f.cost.total)} บาท (คอร์ท ${formatBaht(f.cost.court)} + ลูก ${formatBaht(f.cost.shuttle)})` : null,
    [
      f.shuttles ? `ใช้ลูก ${f.shuttles} ลูก` : null,
      f.avgPerHead ? `เฉลี่ยคนละ ${formatBaht(f.avgPerHead)} บาท/รอบ` : null,
    ].filter(Boolean).join(' · ') || null,
  ].filter(Boolean).join('\n');
}
