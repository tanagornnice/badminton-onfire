// ค้างจ่ายข้ามรอบ (pure — ไม่มี Firebase import, ทดสอบใน Node ได้)
// "ค้าง" = รอบปิดแล้ว + มี perHead > 0, คนที่มาจริง (arrivedAt) ไม่ยกเลิก และยังไม่ติ๊กจ่าย
// paidClaimedAt = สมาชิกกด "ฉันโอนแล้ว" แต่ admin ยังไม่ยืนยัน → ยังนับค้าง แต่แสดงต่างกัน
import { groupIdOf } from './groups.js';
import { formatBaht } from './cost.js';

const toSatang = (baht) => Math.round(Number(baht) * 100);

/** รอบที่ปิดแล้ว (มี perHead) ของก๊วนนี้ ใหม่ → เก่า, n รอบ */
export function recentClosed(sessions, gid, n = 10) {
  return sessions
    .filter((s) => groupIdOf(s) === gid && s.status === 'closed' && s.perHead != null)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, n);
}

/** @returns {{sid:string, date:string, amount:number, claimed:boolean}|null} */
export function owedItem(session, entry) {
  if (!session || session.status !== 'closed' || !(Number(session.perHead) > 0)) return null;
  if (!entry || entry.arrivedAt == null || entry.status === 'cancelled' || entry.paid === true) return null;
  return { sid: session.id, date: session.date, amount: Number(session.perHead), claimed: entry.paidClaimedAt != null };
}

/**
 * @param {Array<{session, entries}>} list
 * @returns {Array<{id, name, total:number, items:Array}>}
 */
export function owedByPerson(list) {
  const byId = new Map();
  for (const { session, entries } of list) {
    for (const e of entries) {
      const item = owedItem(session, e);
      if (!item) continue;
      const row = byId.get(e.id) || { id: e.id, name: e.name, satang: 0, items: [] };
      row.satang += toSatang(item.amount);
      row.items.push(item);
      byId.set(e.id, row);
    }
  }
  return [...byId.values()]
    .map(({ satang, ...r }) => ({ ...r, total: satang / 100 }))
    .sort((a, b) => (b.total - a.total) || String(a.name).localeCompare(String(b.name), 'th'));
}

/** '2026-12-06' → '6/12' */
const dm = (ymd) => { const [, m, d] = String(ymd).split('-').map(Number); return `${d}/${m}`; };

/** ข้อความสรุปสำหรับส่ง LINE */
export function formatOwedSummary(groupName, rows) {
  const g = groupName ? `ก๊วน ${groupName}` : 'ก๊วน';
  if (!rows.length) return `💰 ${g} — ไม่มียอดค้างจ่าย ✅`;
  const sum = rows.reduce((t, r) => t + toSatang(r.total), 0) / 100;
  return [
    `💰 ยอดค้างจ่าย ${g}`,
    ...rows.map((r) => `${r.name}: ${formatBaht(r.total)} บาท (${r.items.map((i) => `${dm(i.date)}${i.claimed ? ' แจ้งโอนแล้ว' : ''}`).join(', ')})`),
    `รวม ${formatBaht(sum)} บาท`,
  ].join('\n');
}
