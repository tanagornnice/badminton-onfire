// แสดงรายชื่อ confirmed / waitlist ของรอบ (ใช้ทั้งหน้าสมาชิกและหน้า admin)
import { h } from '../dom.js';
import { splitRoster } from '../roster.js';
import { LEVELS } from '../validate.js';
import { formatThaiDate, formatTime } from '../line-text.js';

// สถานะหน้างาน (Week 2) แสดงต่อท้ายชื่อ
const ONSITE = { arrived: '📍 มาแล้ว', resting: '☕ พัก', left: '🏠 กลับแล้ว' };

/** "อา. 6 ธ.ค. 17.00–19.00 · สนาม · 2 คอร์ท" */
export function sessionSummary(session) {
  const courts = (session.courts || []).filter((c) => c.active).length;
  return `${formatThaiDate(session.date)} ${formatTime(session.startTime)}–${formatTime(session.endTime)}`
    + ` · ${session.venue} · ${courts} คอร์ท`;
}

/**
 * @param {Array} entries entries ทั้งหมดของรอบ
 * @param {number} capacity
 * @param {{ actions?: (entry) => Node|null, highlightId?: string }} [opts]
 *   actions = ปุ่มท้ายแต่ละแถว, highlightId = entry ของ "ฉัน" (ไฮไลต์)
 */
export function rosterView(entries, capacity, opts = {}) {
  const { confirmed, waitlist, free, full } = splitRoster(entries, capacity);

  const row = (e, i) => h('li', { class: `roster-row${e.id === opts.highlightId ? ' me' : ''}` },
    h('span', { class: 'idx' }, `${i + 1}.`),
    h('span', { class: 'grow' },
      h('span', { class: 'name' }, e.name),
      e.note ? h('span', { class: 'muted' }, ` (${e.note})`) : null,
      ' ',
      h('span', { class: 'pill small' }, LEVELS[e.level] || '-'),
      e.isGuest ? h('span', { class: 'pill small warn' }, ' แขก') : null,
      ONSITE[e.status] ? ' ' : null,
      ONSITE[e.status] ? h('span', { class: `pill small ${e.status === 'arrived' ? 'ok' : ''}` }, ONSITE[e.status]) : null,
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
