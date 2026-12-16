// แสดงรายชื่อ confirmed / waitlist ของรอบ: signupList = หน้าลงชื่อ (สมาชิก), rosterView = หน้า admin
import { h } from '../dom.js';
import { splitRoster } from '../roster.js';
import { LEVELS, LEVEL_NAMES } from '../validate.js';
import { formatThaiDate, formatTime, courtCount } from '../line-text.js';
import { personTag } from './avatar.js';

// สถานะหน้างาน (Week 2) แสดงต่อท้ายชื่อ
const ONSITE = { arrived: 'มาแล้ว', resting: 'พัก', left: 'กลับแล้ว' };

/** ข้อความของแถวลิงก์ไปรอบ: [วันเวลา, href, สนาม · คอร์ท] (ใช้กับ linkRow) */
export const sessionLines = (s, href) => [
  `${formatThaiDate(s.date)} ${formatTime(s.startTime)}–${formatTime(s.endTime)}`, href, `${s.venue} · ${courtCount(s).text}`];

/** บรรทัดอธิบายตัวย่อระดับมือ (BG/N/S) — ใช้ใต้รายชื่อทุกหน้าที่โชว์ badge */
export function levelLegend() {
  return h('p', { class: 'legend' }, 'ระดับมือ: ' + Object.entries(LEVELS).map(([v, l]) => `${l} = ${LEVEL_NAMES[v]}`).join(' · '));
}

/**
 * รายชื่อหน้าลงชื่อ: ลำดับ + รูป + ชื่อ (แตะเปิดโปรไฟล์) + หมายเหตุ/ระดับ/สถานะ
 * @param {Array} entries
 * @param {number} capacity
 * @param {{ myId?: string|null, members: Map<string, object> }} opts
 */
export function signupList(entries, capacity, { myId = null, members }) {
  const { confirmed, waitlist } = splitRoster(entries, capacity);
  const row = (e, i) => h('li', { class: `roster-row${e.id === myId ? ' me' : ''}` },
    h('span', { class: 'idx' }, String(i + 1)),
    h('div', { class: 'grow' }, personTag(e.name, members.get(e.id)),
      e.note ? h('div', { class: 'muted small row-note' }, e.note) : null),
    h('span', { class: 'muted small q-meta' },
      [e.isGuest ? 'แขก' : null, LEVELS[e.level] || '-', ONSITE[e.status]].filter(Boolean).join(' · ')));
  return [
    h('section', { class: 'card' },
      h('h2', {}, 'คนที่ลงชื่อ'),
      confirmed.length ? [h('ol', { class: 'list roster-list' }, confirmed.map(row)), levelLegend()]
        : h('p', { class: 'muted', style: 'margin:0' }, 'ยังไม่มีคนลงชื่อ')),
    waitlist.length ? h('section', { class: 'card' },
      h('h2', {}, `รายชื่อสำรอง ${waitlist.length} คน`),
      h('p', { class: 'muted small', style: 'margin:0' }, 'มีคนยกเลิก คนแรกจะเลื่อนขึ้นอัตโนมัติ'),
      h('ol', { class: 'list roster-list' }, waitlist.map(row))) : null,
  ];
}

/**
 * @param {Array} entries entries ทั้งหมดของรอบ
 * @param {number} capacity
 * @param {{ actions?: (entry) => Node|null }} [opts] actions = ปุ่มท้ายแต่ละแถว
 */
export function rosterView(entries, capacity, opts = {}) {
  const { confirmed, waitlist, free, full } = splitRoster(entries, capacity);

  const row = (e, i) => h('li', { class: 'roster-row' },
    h('span', { class: 'idx' }, String(i + 1)),
    h('div', { class: 'grow' },
      h('div', { class: 'name' }, e.name),
      h('div', { class: 'muted small' },
        [e.isGuest ? 'แขก' : null, LEVELS[e.level] || '-', ONSITE[e.status], e.note].filter(Boolean).join(' · '))),
    opts.actions?.(e) || null,
  );

  return [
    h('section', { class: 'card' },
      h('div', { class: 'row between' },
        h('h2', {}, `ลงชื่อแล้ว ${confirmed.length}/${capacity} คน`),
        h('span', { class: 'muted small' }, full ? 'เต็มแล้ว' : `ว่าง ${free} ที่`)),
      confirmed.length
        ? h('ol', { class: 'list roster-list' }, confirmed.map(row))
        : h('p', { class: 'muted', style: 'margin:0' }, 'ยังไม่มีคนลงชื่อ'),
      confirmed.length || waitlist.length ? levelLegend() : null),
    waitlist.length ? h('section', { class: 'card' },
      h('h2', {}, `รายชื่อสำรอง ${waitlist.length} คน`),
      h('p', { class: 'muted small', style: 'margin:0' }, 'มีคนยกเลิก คนแรกจะเลื่อนขึ้นอัตโนมัติ'),
      h('ol', { class: 'list roster-list' }, waitlist.map(row))) : null,
  ];
}
