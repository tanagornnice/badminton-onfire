// ตรวจข้อมูลฟอร์ม (pure — ทดสอบใน Node ได้) คืนข้อความ error ภาษาไทย หรือ null ถ้าผ่าน
import { courtNameError } from './courts.js';

export const LEVELS = { 1: 'BG', 2: 'N', 3: 'S' };
// ความหมายของระดับมือ (ตามที่ก๊วนใช้) — แสดงเป็นคำอธิบายให้สมาชิก
export const LEVEL_NAMES = { 1: 'มือใหม่', 2: 'กลาง', 3: 'เก่ง' };
export const NAME_MAX = 30;

/**
 * ชื่อสมาชิก: ห้ามว่าง, ≤ 30 ตัว, ห้ามมีช่องว่าง (parse จาก LINE ใช้คำแรกเป็นชื่อ), ห้ามซ้ำ
 * @param {string} raw
 * @param {Array<{id:string,name:string}>} members
 * @param {string} [selfId] id ของคนที่กำลังแก้ชื่อ (ไม่นับว่าซ้ำกับตัวเอง)
 */
export function validateMemberName(raw, members, selfId) {
  const name = String(raw ?? '').trim();
  if (!name) return 'กรุณาใส่ชื่อ';
  if (name.length > NAME_MAX) return `ชื่อยาวเกิน ${NAME_MAX} ตัวอักษร`;
  if (/\s/.test(name)) return 'ชื่อห้ามมีช่องว่าง (ระบบจับคู่รายชื่อจาก LINE ใช้คำแรกเป็นชื่อ)';
  if (/^\d/.test(name)) return 'ชื่อห้ามขึ้นต้นด้วยตัวเลข';
  if (members.some((m) => m.id !== selfId && m.name.trim() === name)) return `มีสมาชิกชื่อ "${name}" อยู่แล้ว`;
  return null;
}

/** เบอร์ PromptPay: มือถือ 10 หลัก ขึ้นต้นด้วย 0 (ไม่รับเลขบัตรประชาชน) */
export function validatePromptpayPhone(raw) {
  const phone = String(raw ?? '').replace(/[\s-]/g, '');
  if (!phone) return null; // ว่างได้ (ยังไม่ตั้ง)
  if (!/^0\d{9}$/.test(phone)) return 'เบอร์ PromptPay ต้องเป็นตัวเลข 10 หลัก ขึ้นต้นด้วย 0';
  return null;
}

export const normalizePhone = (raw) => String(raw ?? '').replace(/[\s-]/g, '');

/** จำนวนคนต่อรอบ: จำนวนเต็ม 4–40 */
export function validateCapacity(raw) {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 4 || n > 40) return 'จำนวนคนต่อรอบต้องเป็นจำนวนเต็ม 4–40';
  return null;
}

/** ชื่อก๊วน: ห้ามว่าง, ≤ 40 ตัว */
export function validateGroupName(raw) {
  const name = String(raw ?? '').trim();
  if (!name) return 'กรุณาใส่ชื่อก๊วน';
  if (name.length > 40) return 'ชื่อก๊วนยาวเกิน 40 ตัวอักษร';
  return null;
}

/**
 * ฟอร์มเปิดรอบ
 * @param {{date:string,startTime:string,endTime:string,venue:string,courts:any,capacity:any,courtNames?:string[]}} f
 */
export function validateSession(f) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date || '')) return 'กรุณาเลือกวันที่';
  if (!/^\d{2}:\d{2}$/.test(f.startTime || '') || !/^\d{2}:\d{2}$/.test(f.endTime || '')) return 'กรุณาใส่เวลาเริ่ม–จบ';
  if (f.endTime <= f.startTime) return 'เวลาจบต้องหลังเวลาเริ่ม';
  const venue = String(f.venue ?? '').trim();
  if (!venue) return 'กรุณาใส่สนาม';
  if (venue.length > 60) return 'ชื่อสนามยาวเกิน 60 ตัวอักษร';
  if (![1, 2].includes(Number(f.courts))) return 'จำนวนคอร์ทต้องเป็น 1 หรือ 2';
  return validateCapacity(f.capacity) || courtNameError((f.courtNames || []).slice(0, Number(f.courts)));
}

/** ชื่อแขก: ห้ามว่าง, ≤ 30 ตัว (มีช่องว่างได้ — แขกไม่ต้องจับคู่จาก LINE) */
export function validateGuestName(raw) {
  const name = String(raw ?? '').trim();
  if (!name) return 'กรุณาใส่ชื่อแขก';
  if (name.length > NAME_MAX) return `ชื่อยาวเกิน ${NAME_MAX} ตัวอักษร`;
  return null;
}

/** หมายเหตุตอนลงชื่อ ≤ 30 ตัว (ตรงกับ firestore.rules) */
export function validateNote(raw) {
  return String(raw ?? '').trim().length > 30 ? 'หมายเหตุยาวเกิน 30 ตัวอักษร' : null;
}

/** UID ของ Firebase Auth (ตัวอักษร/ตัวเลข) */
export function validateUid(raw, admins = []) {
  const uid = String(raw ?? '').trim();
  if (!uid) return 'กรุณาใส่รหัสบัญชี';
  if (!/^[A-Za-z0-9]{10,128}$/.test(uid)) return 'รหัสบัญชีไม่ถูกต้อง (ตัวอักษรอังกฤษ/ตัวเลข ไม่มีช่องว่าง)';
  if (admins.some((a) => a.id === uid)) return 'รหัสบัญชีนี้เป็นแอดมินอยู่แล้ว';
  return null;
}
