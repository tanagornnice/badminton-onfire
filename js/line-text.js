// ข้อความประกาศ LINE + parse รายชื่อที่วางจาก LINE (pure — ทดสอบใน Node ได้)
import { splitRoster } from './roster.js';
import { courtName, courtNames } from './courts.js';

export const NOTE_MAX = 30;

// ใช้ตารางเองแทน Intl: Intl 'th-TH' weekday:'short' ให้ผลต่างกันตาม ICU ของ browser/Node
// (Node 24 ให้ "อาทิตย์" ไม่ใช่ "อา.") → ตารางเองได้ผลตรงกันทุกเครื่อง
const TH_WEEKDAY = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
export const TH_MONTH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

/** '2026-12-06' → 'อา. 6 ธ.ค.' (คิดจากวันที่ล้วน ไม่ขึ้นกับ timezone) */
export function formatThaiDate(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${TH_WEEKDAY[weekday]} ${d} ${TH_MONTH[m - 1]}`;
}

/** '2026-12-16' → '16 ธ.ค. 2569' */
export function thaiDateYear(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return `${d} ${TH_MONTH[m - 1]} ${y + 543}`;
}

/** '17:00' → '17.00' */
export const formatTime = (hhmm) => String(hhmm).replace(':', '.');

/** ตั้งชื่อครบทุกคอร์ท → { all: 'คอร์ท 5, 6', open: 'เปิดแค่ 5' | 'ปิดอยู่' | null }; ไม่ครบ = null */
function namedCourts(session) {
  const names = courtNames(session);
  if (!names.length || !names.every(Boolean)) return null;
  const open = session.courts.filter((c) => c.active).map((c) => courtName(session, c.id)).sort((a, b) => names.indexOf(a) - names.indexOf(b));
  return { all: 'คอร์ท ' + names.join(', '), open: open.length === names.length ? null : open.length ? `เปิดแค่ ${open.join(', ')}` : 'ปิดอยู่' };
}

/**
 * คอร์ทของรอบ: ชื่อคอร์ทเมื่อตั้งครบ ไม่งั้นบอกจำนวนทั้งหมด (Week 4) + ที่เปิดอยู่ถ้าไม่ครบ
 * → { total, active, text: 'คอร์ท 5, 6' | '2 คอร์ท' | '2 คอร์ท (เปิด 1)' }
 */
export function courtCount(session) {
  const courts = session?.courts || [];
  const total = courts.length;
  const active = courts.filter((c) => c.active).length;
  const named = namedCourts(session);
  if (named) return { total, active, text: named.open ? `${named.all} (${named.open})` : named.all };
  return { total, active, text: active === total ? `${total} คอร์ท` : `${total} คอร์ท (เปิด ${active})` };
}

const nameWithNote = (e) => (e.note ? `${e.name} (${e.note})` : e.name);

/**
 * สร้างข้อความ "คัดลอกประกาศ" ตามรูปแบบของก๊วน (spec ข้อ 5.1)
 * @param {{date:string,startTime:string,endTime:string,venue:string,capacity:number,courts:Array<{active:boolean}>}} session
 * @param {Array<{id:string,name:string,note?:string,status:string,signedAt:any}>} entries
 * @param {string} url ลิงก์ลงชื่อ
 */
export function formatAnnouncement(session, entries, url) {
  const { total, active } = courtCount(session);
  const named = namedCourts(session);
  const courts = named ? [named.all, named.open].filter(Boolean).join(' ')
    : active === total ? `${total} คอร์ท` : `${total} คอร์ท, เปิด ${active}`;
  const { confirmed, waitlist, free, full } = splitRoster(entries, session.capacity);
  const lines = [
    '🏸 ตีแบดกันครับ',
    `📍 ${session.venue}`,
    `🗓️ ${formatThaiDate(session.date)} ${formatTime(session.startTime)}–${formatTime(session.endTime)} (${courts})`,
    `ลงชื่อ: ${url}`,
    ...confirmed.map((e, i) => `${i + 1}. ${nameWithNote(e)}`),
    full ? '──closed──' : `ว่าง ${free} ที่`,
  ];
  if (waitlist.length) {
    lines.push('Waitlist:', ...waitlist.map((e, i) => `${i + 1}. ${nameWithNote(e)}`));
  }
  return lines.join('\n');
}

/** ข้อความบอกคนที่เลื่อนจากสำรองขึ้นมาได้ที่ */
export const formatPromoted = (names, session, url) => [
  `🏸 ${names.join(', ')} ได้ที่แล้ว เลื่อนจากสำรอง`,
  `📍 ${session.venue}`,
  `🗓️ ${formatThaiDate(session.date)} ${formatTime(session.startTime)}–${formatTime(session.endTime)}`,
  'ถ้ามาไม่ได้ กดยกเลิกในแอป:',
  url,
].join('\n');

// ---------- parse รายชื่อจาก LINE ----------

const LIST_LINE = /^\s*(\d+)\s*[.)]\s*(.+)$/;
const DASH_RUN = /[-–—─━_=]{3,}/;

function isSeparator(line) {
  return /closed/i.test(line) || DASH_RUN.test(line);
}

function cleanNote(raw) {
  let note = raw.trim();
  // รองรับข้อความที่คัดลอกจากแอปเอง: "รุ่ง (17.30)" → note "17.30"
  const paren = note.match(/^\((.*)\)$/);
  if (paren) note = paren[1].trim();
  return note.slice(0, NOTE_MAX);
}

/**
 * parse ข้อความรายชื่อที่วางจาก LINE (spec ข้อ 5.1)
 * @param {string} text
 * @param {Array<{id:string,name:string,level:number,active?:boolean}>} members
 * @param {Array<{id:string,status:string}>} [existingEntries] entries ของรอบนี้ที่มีอยู่แล้ว
 * @returns {Array<{order:number, waitlist:boolean, name:string, note:string,
 *   memberId:string|null, candidates:string[], alreadySigned:boolean}>}
 *   เรียงตามลำดับที่ปรากฏในข้อความ (รายชื่อหลักก่อน แล้วตามด้วย waitlist)
 *   memberId = null → "ไม่รู้จัก" (ไม่เจอ หรือชื่อซ้ำหลายคน ดู candidates) ให้ admin เลือกเอง
 */
export function parseLineList(text, members, existingEntries = []) {
  const signedIds = new Set(existingEntries.filter((e) => e.status !== 'cancelled').map((e) => e.id));
  const items = [];
  let inWaitlist = false;

  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(LIST_LINE);
    if (!m) {
      if (isSeparator(line)) inWaitlist = true;
      continue; // หัวข้อ / emoji / บรรทัดว่าง → ข้าม
    }
    const rest = m[2].trim();
    // กันบรรทัดเวลา เช่น "17.00 - 19.00" ถูกอ่านเป็นลำดับที่ 17 ชื่อ "00"
    if (/^\d/.test(rest)) continue;

    const [name, ...noteParts] = rest.split(/\s+/);
    const candidates = members.filter((mem) => mem.name.trim() === name).map((mem) => mem.id);
    const memberId = candidates.length === 1 ? candidates[0] : null;
    items.push({
      order: Number(m[1]),
      waitlist: inWaitlist,
      name,
      note: cleanNote(noteParts.join(' ')),
      memberId,
      candidates,
      alreadySigned: memberId != null && signedIds.has(memberId),
    });
  }
  return items;
}
