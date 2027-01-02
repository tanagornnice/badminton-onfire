// หัวจอ: บรรทัดย่อยใต้ชื่อก๊วน + ปลายทางปุ่ม "จัดการ"
// รอบที่เปิดดูล่าสุดมาจาก watchSession (js/data.js) → ทุกหน้าของรอบได้บรรทัดวันเวลาเองโดยไม่ต้องสั่ง
import { formatThaiDate, formatTime } from './line-text.js';
import { decodePart } from './path.js';

let round = null;        // { id, date, startTime, endTime, groupId? }
let onChange = () => {};

export const currentRound = () => round;
export function onRoundChange(fn) { onChange = fn; }
export function rememberRound(session) {
  if (!session) return;
  round = session;
  onChange();
}

/** รหัสรอบจาก path ของหน้ารอบ (สมาชิกหรือ admin) */
const sidOf = (path) => {
  const m = path.match(/^\/(?:admin\/)?s\/([^/]+)/);
  return m ? decodePart(m[1]) : null;
};

/** หน้าของรอบ → "อา. 20 ธ.ค. 17.00–19.00" / หน้าอื่น หรือข้อมูลรอบยังไม่มา → '' */
export function roundLine(path, session) {
  if (!session || sidOf(path) !== session.id) return '';
  return `${formatThaiDate(session.date)} ${formatTime(session.startTime)}–${formatTime(session.endTime)}`;
}

/**
 * ปุ่ม "จัดการ": อยู่หน้ารอบที่ตัวเองดูแล → จัดการรอบนั้นเลย, ดูแลก๊วนเดียว (sole) → หน้าก๊วนนั้น, นอกนั้น → หน้ารวมก๊วน
 * @returns {string|null} null = อยู่หน้าปลายทางแล้ว ไม่ต้องมีปุ่ม
 */
export function manageHref(path, session, canManageRound, sole = null) {
  if (path.startsWith('/s/') && session && sidOf(path) === session.id && canManageRound) {
    return `#/admin/s/${encodeURIComponent(session.id)}`;
  }
  const home = sole ? `/admin/g/${sole}` : '/admin';
  return path === home || path === '/admin' ? null : `#${home}`;
}

const TITLES = [
  [/^\/s\/[^/]+$/, 'ลงชื่อ'], [/^\/s\/[^/]+\/queue$/, 'คิวสด'], [/^\/s\/[^/]+\/board$/, 'จอข้างสนาม'], [/^\/s\/[^/]+\/bill$/, 'จ่ายเงิน'], [/\/stats(\/all)?$/, 'สถิติ'],
  [/^\/(me|p\/[^/]+)$/, 'โปรไฟล์'], [/^\/groups$/, 'เลือกก๊วน'], [/^\/status$/, 'สถานะระบบ'],
  [/^\/help$/, 'วิธีใช้'], [/^\/help\/report$/, 'แจ้งปัญหา'], [/^\/privacy$/, 'ข้อมูลของคุณ'],
  [/^\/admin\/s\/[^/]+\/queue$/, 'จัดคิว'], [/^\/admin\/s\/[^/]+\/import$/, 'วางรายชื่อ'], [/^\/admin\/s\//, 'จัดการรอบ'],
  [/\/session\/new$/, 'เปิดรอบใหม่'], [/^\/admin\/g\/[^/]+\/members$/, 'สมาชิก'], [/^\/admin\/g\/[^/]+\/voice$/, 'เสียงเรียก'], [/^\/admin\/admins$/, 'แอดมิน'], [/^\/admin/, 'จัดการก๊วน'],
];
/** ชื่อหน้าตามที่คนเรียก (null = หน้าแรก / ไม่รู้จัก) */
export const pageName = (path) => TITLES.find(([re]) => re.test(path))?.[1] ?? null;
/** ชื่อแท็บของเบราว์เซอร์: "คิวสด · ก๊วน … · ตบกัน" → แยกแต่ละหน้าในประวัติได้ */
export function pageTitle(path, groupName) {
  return [pageName(path), groupName === 'ตบกัน' ? null : groupName, 'ตบกัน'].filter(Boolean).join(' · ');
}
