// ลิงก์เชิญของก๊วน — ส่วนที่ไม่แตะ Firebase (ทดสอบใน Node ได้)
// ลิงก์ = <แอป>?j=<ก๊วน>.<รหัส>#/… — อยู่ก่อน # เพราะแอปเวอร์ชันเก่าที่ค้างในเครื่องอ่านทุกอย่างหลัง # เป็นชื่อหน้า
import { groupTitle } from './groups.js';

const SIZE = 16;   // ต้องตรงกับ joinCodes ใน firestore.rules
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export const isCode = (s) => typeof s === 'string' && /^[A-Za-z0-9]{16}$/.test(s);

/** รหัสใหม่ (สุ่มจากตัวสุ่มของระบบ ทุกตัวอักษรมีโอกาสเท่ากัน) */
export function newCode() {
  let out = '';
  while (out.length < SIZE) {
    for (const b of globalThis.crypto.getRandomValues(new Uint8Array(SIZE))) {
      if (b < 248 && out.length < SIZE) out += ABC[b % 62];   // 248 = 62 × 4
    }
  }
  return out;
}

/** @returns {{ gid: string, code: string } | null} */
export function inviteFrom(search) {
  const m = /^([A-Za-z0-9_-]{1,64})\.([A-Za-z0-9]{16})$/.exec(new URLSearchParams(search).get('j') ?? '');
  return m && { gid: m[1], code: m[2] };
}

export function withInvite(url, gid, code) {
  const [head, ...hash] = url.split('#');
  return `${head}?j=${gid}.${code}${hash.length ? `#${hash.join('#')}` : ''}`;
}

export function withoutInvite(href) {
  const url = new URL(href);
  url.searchParams.delete('j');
  return url.href;
}

/**
 * คนที่ยังไม่ผูกชื่อในเครื่องนี้ เลือกชื่อได้หรือยัง
 * @param {{ on: boolean|undefined, code: string|null, result: null|'checking'|'ok'|'old'|'error' }} p
 *   on = ก๊วนนี้ต้องใช้ลิงก์เชิญ (undefined = ยังไม่รู้), code = รหัสที่เครื่องนี้มี, result = ผลตรวจกับฐานข้อมูล
 * @returns {'open'|'wait'|'check'|'none'|'old'|'error'}
 */
export function inviteGate({ on, code, result }) {
  if (on === undefined) return 'wait';
  if (!on || result === 'ok') return 'open';
  if (result === 'old' || result === 'error') return result;
  if (!code) return 'none';
  return result === 'checking' ? 'wait' : 'check';
}

/** ข้อความส่งเข้ากลุ่ม LINE */
export const inviteText = (groupName, url) => [
  `🏸 ลิงก์เชิญ ${groupTitle({ groupName })}`,
  'เปิดครั้งแรกแล้วเลือกชื่อของคุณ',
  url,
  'เฉพาะคนในก๊วน ไม่ส่งต่อนอกกลุ่ม',
].join('\n');
