// ตัวนับลูกขนไก่ (pure — ไม่มี Firebase import, ทดสอบใน Node ได้)
// ข้อมูลอยู่ใน sessions/{sid}: shuttlesUsed (int) + shuttleLast { by, mid, name, delta, at }
import { toMillis } from './roster.js';
import { wrongDevice } from './device.js';

/** เพดานเดียวกับ firestore.rules */
export const SHUTTLE_MAX = 1000;

/** ยอดลูกที่ใช้ไป (ไม่มี field / ค่าผิดรูป = 0) */
export function shuttleCount(session) {
  const n = session?.shuttlesUsed;
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

export const canDecrement = (session) => shuttleCount(session) > 0;
export const canIncrement = (session) => shuttleCount(session) < SHUTTLE_MAX;

/**
 * ใครเป็นคนกดนับลูก — ต้องตรงกับ countedBy ใน firestore.rules: สมาชิกของก๊วนที่ผูกเครื่องนี้ไว้ ใช้ชื่อในระบบ
 * @param {{uid:string, admin:boolean, myId:string|null, member?:object, entryName?:string}} p  member = undefined เมื่อรายชื่อสมาชิกโหลดไม่ได้
 * @returns {{uid:string, name:string, mid?:string}|null} null = กดไม่ได้
 */
export function shuttleBy({ uid, admin, myId, member, entryName }) {
  const name = member?.name || entryName;
  if (admin) return { uid, name: name || 'admin' };
  return myId && name && !wrongDevice(member, uid) ? { uid, mid: myId, name } : null;
}

const timeFmt = new Intl.DateTimeFormat('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Bangkok' });

/**
 * "ล่าสุด: <ชื่อ> +1 · <เมื่อไหร่>" — at ยังเป็น null (รอเวลา server) ถือว่าเพิ่งกด
 * @returns {string|null}
 */
export function shuttleLastText(last, nowMs = Date.now()) {
  if (!last) return null;
  const sign = last.delta < 0 ? '−1' : '+1';
  const ms = toMillis(last.at);
  const ago = Number.isFinite(ms) ? nowMs - ms : 0;
  let when;
  if (ago < 60_000) when = 'เมื่อสักครู่';
  else if (ago < 3600_000) when = `${Math.floor(ago / 60_000)} นาทีก่อน`;
  else when = timeFmt.format(ms);
  return `ล่าสุด: ${last.name} ${sign} · ${when}`;
}

/** ค่าเริ่มช่อง "จำนวนลูก" ตอนปิดรอบ: admin กรอกไว้แล้ว → คงไว้, ว่าง → ใช้ยอดจากตัวนับ */
export function prefillShuttleCount(currentValue, session) {
  if (String(currentValue ?? '').trim() !== '') return currentValue;
  const n = shuttleCount(session);
  return n > 0 ? String(n) : '';
}
