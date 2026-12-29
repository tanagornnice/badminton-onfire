// ข้อความที่สมาชิกส่งให้แอดมินทาง LINE: แจ้งปัญหา / ขอลบข้อมูล (pure — ทดสอบใน Node ได้)
// ข้อความแจ้งปัญหาอาจถูกส่งเข้ากลุ่ม → ห้ามแนบชื่อ รหัสเครื่อง รหัสรอบ หรือลิงก์
import { pageName } from './header.js';
import { TH_MONTH } from './line-text.js';

const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** → '29 ธ.ค. 20:14' */
function when(ms) {
  const p = Object.fromEntries(clock.formatToParts(ms).map((x) => [x.type, x.value]));
  return `${p.day} ${TH_MONTH[p.month - 1]} ${p.hour}:${p.minute}`;
}

/**
 * @param {{ what:string, page:string|null, at:number, app:string, error?:{at:number, text:string} }} p
 *   app = window.appErrors.info(), error = อันล่าสุดจาก window.appErrors.list()
 */
export const reportText = ({ what, page, at, app, error }) => [
  'แจ้งปัญหาแอป ตบกัน', what.trim(), '',
  page ? `หน้า: ${page} · ${when(at)}` : `เวลา ${when(at)}`,
  app,
  error ? `ข้อผิดพลาดล่าสุด: ${error.text} (${when(error.at)})` : null,
].filter((x) => x != null).join('\n');

export const removeRequest = (name, groupName) => [
  'ขอลบข้อมูลของฉันในแอป ตบกัน',
  `ชื่อในก๊วน: ${name || '(พิมพ์ชื่อของคุณ)'}${groupName ? ` (${groupName})` : ''}`,
  '',
  'แอดมิน: เปิด จัดการก๊วน > สมาชิก > แตะชื่อนี้ > ลบข้อมูลสมาชิก',
].join('\n');

// หน้าที่ใช้อยู่ก่อนมาแจ้งปัญหา — ทางผ่าน (โปรไฟล์ > วิธีใช้ > แจ้งปัญหา) ไม่นับ
let last = null;
export function visited(path) {
  if (/^\/(help|privacy)/.test(path) || (path === '/me' && last)) return;
  last = pageName(path) ?? 'หน้าแรก';
}
export const lastPage = () => last;
