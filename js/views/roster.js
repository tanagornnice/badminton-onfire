// แสดงรายชื่อ confirmed / waitlist ของรอบ (ใช้ทั้งหน้าสมาชิกและหน้า admin)
import { h } from '../dom.js';
import { splitRoster } from '../roster.js';
import { LEVELS, LEVEL_NAMES } from '../validate.js';
import { formatThaiDate, formatTime, courtCount } from '../line-text.js';
import { icon } from '../icons.js';
import { personTag } from './avatar.js';

// สถานะหน้างาน (Week 2) แสดงต่อท้ายชื่อ
// [ไอคอน, ข้อความ] — สร้าง icon() ตอนวาดทุกครั้ง (DOM node เดียวใช้ซ้ำหลายแถวไม่ได้)
const ONSITE = { arrived: ['pin', 'มาแล้ว'], resting: ['coffee', 'พัก'], left: ['home', 'กลับแล้ว'] };

/** "อา. 6 ธ.ค. 17.00–19.00 · สนาม · 2 คอร์ท" (ปิดบางคอร์ท → "2 คอร์ท (เปิด 1)") */
export function sessionSummary(session) {
  return `${formatThaiDate(session.date)} ${formatTime(session.startTime)}–${formatTime(session.endTime)}`
    + ` · ${session.venue} · ${courtCount(session).text}`;
}

/** บรรทัดอธิบายตัวย่อระดับมือ (BG/N/S) — ใช้ใต้รายชื่อทุกหน้าที่โชว์ badge */
export function levelLegend() {
  return h('p', { class: 'legend' }, 'ระดับมือ: ' + Object.entries(LEVELS).map(([v, l]) => `${l} = ${LEVEL_NAMES[v]}`).join(' · '));
}

/**
 * @param {Array} entries entries ทั้งหมดของรอบ
 * @param {number} capacity
 * @param {{ actions?: (entry) => Node|null, highlightId?: string, members?: Map<string, object> }} [opts]
 *   actions = ปุ่มท้ายแต่ละแถว, highlightId = entry ของ "ฉัน" (ไฮไลต์)
 *   members = สมาชิกตาม id → แสดงรูปโปรไฟล์ แตะเปิดโปรไฟล์ได้ (ไม่ส่ง = แสดงแค่ชื่อ)
 */
export function rosterView(entries, capacity, opts = {}) {
  const { confirmed, waitlist, free, full } = splitRoster(entries, capacity);

  const row = (e, i) => h('li', { class: `roster-row${e.id === opts.highlightId ? ' me' : ''}` },
    h('span', { class: 'idx' }, `${i + 1}.`),
    h('span', { class: 'grow' },
      opts.members ? personTag(e.name, opts.members.get(e.id)) : h('span', { class: 'name' }, e.name),
      e.note ? h('span', { class: 'muted' }, ` (${e.note})`) : null,
      ' ',
      h('span', { class: 'pill small' }, LEVELS[e.level] || '-'),
      e.isGuest ? h('span', { class: 'pill small warn' }, ' แขก') : null,
      ONSITE[e.status] ? ' ' : null,
      ONSITE[e.status] ? h('span', { class: `pill small ${e.status === 'arrived' ? 'ok' : ''}` }, icon(ONSITE[e.status][0]), ONSITE[e.status][1]) : null,
    ),
    opts.actions?.(e) || null,
  );

  return h('div', { class: 'roster' },
    h('div', { class: 'card' },
      h('div', { class: 'row between' },
        h('strong', {}, `ลงชื่อแล้ว ${confirmed.length}/${capacity}`),
        full ? h('span', { class: 'pill warn' }, 'เต็ม') : h('span', { class: 'pill ok' }, `ว่าง ${free} ที่`),
      ),
      confirmed.length
        ? h('ol', { class: 'list roster-list' }, confirmed.map(row))
        : h('p', { class: 'muted' }, 'ยังไม่มีคนลงชื่อ'),
      confirmed.length || waitlist.length ? levelLegend() : null,
    ),
    waitlist.length
      ? h('div', { class: 'card' },
          h('strong', {}, `Waitlist (${waitlist.length})`),
          h('p', { class: 'muted small', style: 'margin:2px 0 0' }, 'มีคนยกเลิก → คนแรกใน waitlist ขยับขึ้นอัตโนมัติ'),
          h('ol', { class: 'list roster-list' }, waitlist.map(row)),
        )
      : null,
  );
}
