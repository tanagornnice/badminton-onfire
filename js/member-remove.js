// ลบข้อมูลสมาชิก (pure — ทดสอบใน Node ได้; อ่าน/เขียนอยู่ใน js/member-remove-data.js)
// ไม่ลบตัวสมาชิกทิ้ง: เกม สกอร์ และยอดเงินอ้างด้วย id — เปลี่ยนชื่อเป็น "อดีตสมาชิก<เลข>" แล้วลบทุกอย่างที่บอกว่าเป็นใคร
// ชื่อถูกเก็บซ้ำในรอบ (entries.name, shuttleLast.name) และในไฟล์สำรอง → ต้องตามแก้ทุกที่
import { formatBaht } from './cost.js';
import { formatThaiDate } from './line-text.js';
import { owedItem } from './owed.js';

const EX = 'อดีตสมาชิก';

export const isRemoved = (m) => m?.removed === true;

function nextName(members) {
  const used = members.map((m) => String(m.name).match(new RegExp(`^${EX}(\\d+)$`))?.[1]).filter(Boolean).map(Number);
  return EX + (Math.max(0, ...used) + 1);
}

/** คนนับลูกล่าสุดของรอบคือคนนี้ไหม (รอบก่อน SW v69 ไม่มีรหัสสมาชิก) */
const countedBy = (last, m) => Boolean(last) && (last.mid ? last.mid === m.id : (m.uids ?? []).includes(last.by) || last.name === m.name);

/**
 * @param {object} member  @param {Array} members สมาชิกทั้งก๊วน
 * @param {Array<{session:object, entry:object|null}>} rounds ทุกรอบของก๊วน + ชื่อของคนนี้ในรอบ
 * @returns {{ name:string, open:string[], owed:{total:number, rounds:number}, writes:Array<{sid:string, entry:boolean, shuttle:boolean}> }}
 *   open = วันของรอบที่ยังเปิดอยู่และยังมีชื่อ (ลบไม่ได้), writes = เฉพาะรอบที่ยังไม่ได้แก้ (กดซ้ำทำต่อได้)
 */
export function removePlan(member, members, rounds) {
  const name = nextName(members);
  const owed = rounds.map(({ session, entry }) => owedItem(session, entry)).filter(Boolean);
  return {
    name,
    open: rounds.filter(({ session, entry }) => session.status === 'open' && entry && entry.status !== 'cancelled').map(({ session }) => session.date),
    owed: { total: owed.reduce((sum, o) => sum + Math.round(o.amount * 100), 0) / 100, rounds: owed.length },
    writes: rounds.map(({ session, entry }) => ({
      sid: session.id,
      entry: Boolean(entry && (entry.name !== name || entry.note)),
      shuttle: countedBy(session.shuttleLast, member) && session.shuttleLast.name !== name,
    })).filter((w) => w.entry || w.shuttle),
  };
}

/** ทำไมยังลบไม่ได้ (null = ลบได้) */
export const blockedText = ({ open }) => (open.length
  ? `ยังมีชื่อในรอบที่เปิดอยู่ (${open.map(formatThaiDate).join(', ')}) เอาออกจากรอบหรือปิดรอบก่อน` : null);

/** ข้อความในกล่องยืนยัน */
export const removeBody = ({ name, owed }) => [
  `ชื่อ รูป และการผูก LINE จะถูกลบถาวร ผลเกมเก่าจะแสดงเป็น “${name}” ส่วนไฟล์สำรองที่เคยดาวน์โหลดไว้ คุณต้องลบเอง`,
  owed.rounds ? `ยังค้างจ่าย ${formatBaht(owed.total)} บาท (${owed.rounds} รอบ) เก็บเงินก่อนลบ เพราะหลังลบจะไม่รู้ว่าเป็นใคร` : null,
].filter(Boolean).join('\n\n');

/** รายชื่อจากไฟล์สำรองเก่า → คนที่ลบข้อมูลไปแล้วใช้ชื่อใหม่ ไม่เอาหมายเหตุกลับมา */
export function forgetEntries(entries, members) {
  const gone = new Map(members.filter(isRemoved).map((m) => [m.id, m.name]));
  return entries.map((e) => (gone.has(e.id) ? { ...e, name: gone.get(e.id), note: '' } : e));
}
