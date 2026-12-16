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

/** ตรวจค่าที่ admin กรอกตอนปิดรอบ — คืนข้อความ error หรือ null */
export function validateCost({ courtFee, shuttleCount, shuttlePrice }) {
  const num = (v) => (v === '' || v == null ? NaN : Number(v));
  const fee = num(courtFee);
  const count = num(shuttleCount);
  const price = num(shuttlePrice);
  if (!Number.isFinite(fee) || fee < 0) return 'ค่าคอร์ทต้องเป็นตัวเลข ≥ 0';
  if (!Number.isInteger(count) || count < 0) return 'จำนวนลูกต้องเป็นจำนวนเต็ม ≥ 0';
  if (!Number.isFinite(price) || price < 0) return 'ราคาลูกต้องเป็นตัวเลข ≥ 0';
  if (Math.abs(toSatang(fee) - fee * 100) > 1e-6 || Math.abs(toSatang(price) - price * 100) > 1e-6) {
    return 'ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง';
  }
  if (fee > 1_000_000 || price > 100_000 || count > 1000) return 'ตัวเลขมากผิดปกติ — ตรวจอีกครั้ง';
  return null;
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
