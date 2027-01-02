// คิดเงิน (spec ข้อ 7) — pure, ไม่มี Firebase import
//   total   = courtFee + shuttleCount * shuttlePrice
//   payers  = entries ที่ arrivedAt != null (รวมแขก, ไม่รวม no-show)
//   perHead = ceil(total / payers) ปัดขึ้นเป็นบาทเต็ม
//   surplus = perHead * payers - total (แสดงให้ admin เห็น)
// คำนวณเป็น "สตางค์" (จำนวนเต็ม) เพื่อเลี่ยงทศนิยมเพี้ยน เช่น 0.1 + 0.2
import { toMillis } from './roster.js';
import { formatThaiDate } from './line-text.js';

const toSatang = (baht) => Math.round(Number(baht) * 100);
const fromSatang = (s) => s / 100;

// ช่องของฟอร์มปิดรอบ ตามลำดับบนจอ
const COST_FIELDS = [
  { field: 'courtFee', label: 'ค่าคอร์ท', max: 1_000_000 },
  { field: 'shuttleCount', label: 'จำนวนลูก', max: 1000, whole: true },
  { field: 'shuttlePrice', label: 'ราคาลูก', max: 100_000 },
];
const isBlank = (v) => String(v ?? '').trim() === '';
/** ['ก', 'ข', 'ค'] → "ก ข และค" */
const listThai = (a) => (a.length < 3 ? a.join('และ') : `${a.slice(0, -1).join(' ')} และ${a.at(-1)}`);

function costError({ label, max, whole }, value) {
  const n = Number(value);
  if (!(whole ? Number.isInteger(n) : Number.isFinite(n)) || n < 0) return `${label}ต้องเป็น${whole ? 'จำนวนเต็ม' : 'ตัวเลข'} 0 ขึ้นไป`;
  if (Math.abs(toSatang(n) - n * 100) > 1e-6) return 'ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง';
  return n > max ? 'ตัวเลขมากผิดปกติ — ตรวจอีกครั้ง' : null;
}

/**
 * ฟอร์มปิดรอบตอนนี้เป็นยังไง — แยก "กรอกผิด" ออกจาก "ยังไม่ได้กรอก"
 * @returns {{ error: string|null, field: string|null, missing: string[] }}  field = ช่องแรกที่ต้องแก้หรือกรอก
 */
export function costState(form) {
  const blank = COST_FIELDS.filter((f) => isBlank(form[f.field]));
  for (const f of COST_FIELDS) {
    const error = blank.includes(f) ? null : costError(f, form[f.field]);
    if (error) return { error, field: f.field, missing: blank.map((x) => x.label) };
  }
  return { error: null, field: blank[0]?.field ?? null, missing: blank.map((x) => x.label) };
}

/** คำแนะนำระหว่างที่ยังกรอกไม่ครบ */
export const costHint = (missing) => `ใส่${listThai(missing)} แล้วจะเห็นยอดคนละเท่าไร`;

/** ตรวจก่อนบันทึก — คืนข้อความบอกสิ่งที่ต้องแก้ หรือ null */
export function validateCost(form) {
  const { error, missing } = costState(form);
  return error ?? (missing.length ? `ยังไม่ได้ใส่${listThai(missing)}` : null);
}

/** คนที่ต้องจ่าย = check-in จริง (arrivedAt != null) เรียงตามเวลาลงชื่อ */
export function payersOf(entries) {
  return entries
    .filter((e) => e.arrivedAt != null && e.status !== 'cancelled')
    .slice()
    .sort((a, b) => (toMillis(a.signedAt) - toMillis(b.signedAt)) || String(a.id).localeCompare(String(b.id)));
}

/**
 * @returns {{ total:number, count:number, perHead:number|null, surplus:number|null, payers:Array }}
 *   perHead/surplus = null ถ้ายังไม่มีคน check-in
 */
export function computeBill(cost, entries) {
  const totalS = toSatang(cost.courtFee) + Number(cost.shuttleCount) * toSatang(cost.shuttlePrice);
  const payers = payersOf(entries);
  const count = payers.length;
  if (!count) return { total: fromSatang(totalS), count, perHead: null, surplus: null, payers };
  const perHead = Math.ceil(totalS / (count * 100)); // บาทเต็ม ปัดขึ้น
  return {
    total: fromSatang(totalS),
    count,
    perHead,
    surplus: fromSatang(perHead * 100 * count - totalS),
    payers,
  };
}

/** 1200 → "1,200", 12.5 → "12.50" */
export function formatBaht(n) {
  if (n == null || !Number.isFinite(Number(n))) return '-';
  const v = Number(n);
  return v.toLocaleString('en-US', {
    minimumFractionDigits: Number.isInteger(v) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

/** ช่องทางเก็บเงินของก๊วน: 'promptpay' (QR ในแอป, ค่าเริ่มต้น) | 'khunthong' (บิลขุนทองในกลุ่ม LINE) */
export const payViaOf = (config) => (config?.payVia === 'khunthong' ? 'khunthong' : 'promptpay');

/**
 * ข้อความให้แอดมินเอาไปสร้างบิลในขุนทอง — เฉพาะคนที่ยังไม่จ่าย
 * คนที่แจ้งโอนแล้ว (รอยืนยัน) ไม่ใส่ กันถูกเรียกเก็บซ้ำ → คืนจำนวนไว้ให้บอกแอดมิน
 */
export function khunthongBill(session, entries) {
  const unpaid = payersOf(entries).filter((e) => !e.paid);
  const bill = unpaid.filter((e) => e.paidClaimedAt == null);
  return {
    count: bill.length,
    claimed: unpaid.length - bill.length,
    text: [
      `ค่าแบด ${formatThaiDate(session.date)}`,
      `คนละ ${formatBaht(session.perHead)} บาท · ${bill.length} คน`,
      bill.map((e) => e.name).join(', '),
    ].join('\n'),
  };
}

/** สรุปสำหรับวางใน LINE (spec ข้อ 7) */
export function formatBillSummary({ groupName, session, entries, url, results = null, badges = null, guesses = null, via = 'promptpay' }) {
  const bill = computeBill(session, entries);
  const unpaid = bill.payers.filter((e) => !e.paid).map((e) => e.name);
  const lines = [
    `🏸 ${groupName ? `ก๊วน ${groupName}` : 'ก๊วน'} — ${formatThaiDate(session.date)}`,
    `คนมา ${bill.count} คน | ค่าคอร์ท ${formatBaht(session.courtFee)} + ลูก ${formatBaht(session.shuttleCount)}×${formatBaht(session.shuttlePrice)} = ${formatBaht(bill.total)}`,
    `คนละ ${formatBaht(session.perHead ?? bill.perHead)} บาท`,
    unpaid.length ? `ยังไม่จ่าย: ${unpaid.join(', ')}` : 'จ่ายครบแล้ว ✅',
  ];
  if (results) lines.push(`🏆 ${results}`); // ผลเล่นของรอบ (stats.sessionResultLine)
  if (badges) lines.push(`🏅 ${badges}`);   // เหรียญใหม่ของรอบ (achievements.newBadgeLine)
  if (guesses) lines.push(`🎯 ${guesses}`); // นักทายของรอบ (guesses.bestGuessLine)
  if (via === 'khunthong') {
    if (unpaid.length) lines.push('จ่ายที่บิลขุนทองในกลุ่ม');
    if (url) lines.push(`ดูยอด: ${url}`);
  } else if (url) lines.push(`จ่ายผ่าน: ${url}`);
  return lines.join('\n');
}
