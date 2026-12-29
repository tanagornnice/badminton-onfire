// การ์ด "ลูกขนไก่" (ใช้ทั้งหน้าคิวสดและหน้าจัดคิว) — สมาชิกของก๊วนกด +1 ตอนเปิดลูกใหม่
import { h, attempt } from '../dom.js';
import { icon } from '../icons.js';
import { shuttleCount, canDecrement, canIncrement, shuttleLastText } from '../shuttle.js';
import { bumpShuttle } from '../shuttle-data.js';
import { createNumberMotion } from '../motion.js';

/**
 * @param {string} sid
 * @param {() => {uid:string, name:string, mid?:string}|null|undefined} who  ใครเป็นคนกด (อ่านตอนกด); null = กดไม่ได้, undefined = ยังไม่รู้
 * @param {() => void} redraw
 * @returns {(session) => HTMLElement}
 */
export function createShuttleCard(sid, who, redraw) {
  const countMotion = createNumberMotion();
  let busy = false; // กันกดเบิ้ล (นิ้วแตะซ้ำ) ช่วงสั้น ๆ เท่านั้น
  const bump = (delta) => {
    if (busy) return;
    busy = true; redraw();
    // ไม่รอ server ตอบ — cache ในเครื่องแสดง +1 ทันที; เน็ตสนามช้า/หลุดก็ยังกดลูกถัดไปได้
    attempt(() => bumpShuttle(sid, delta, who()), null, { queue: true });
    setTimeout(() => { busy = false; redraw(); }, 700);
  };

  return (session) => {
    const n = shuttleCount(session);
    const open = session.status === 'open';
    const last = shuttleLastText(session.shuttleLast);
    const by = who();
    const num = h('span', { class: 'shuttle-num' }, String(n));
    queueMicrotask(() => { if (num.isConnected) countMotion(num, n); });   // หลังหน้าแปะการ์ดลงจอแล้ว
    return h('div', { class: 'card shuttle-card' },
      h('div', { class: 'row between' },
        h('h2', { class: 'shuttle-title', 'aria-live': 'polite' }, 'ลูกที่ใช้ไป ', num, ' ลูก'),
        open && by !== null ? h('div', { class: 'row shuttle-btns' },
          h('button', {
            class: 'btn secondary', type: 'button', 'aria-label': 'ลด 1 ลูก',
            disabled: busy || !by || !canDecrement(session), onclick: () => bump(-1),
          }, '−1'),
          h('button', {
            class: 'btn', type: 'button',
            disabled: busy || !by || !canIncrement(session), onclick: () => bump(1),
          }, [icon('shuttle'), '+1 ลูก'])) : null),
      h('p', { class: 'muted small', style: 'margin:6px 0 0' },
        open
          ? (last || (by === null ? 'ยอดนี้ใช้คิดค่าลูกตอนปิดรอบ' : 'เปิดลูกใหม่ กด +1 — ยอดนี้ใช้คิดค่าลูกตอนปิดรอบ'))
          : `รอบปิดแล้ว — นับเพิ่มไม่ได้${last ? ` · ${last}` : ''}`),
      open && by === null ? h('p', { class: 'muted small', style: 'margin:6px 0 0' }, 'จะช่วยนับลูก ต้องเลือกชื่อของคุณที่หน้าลงชื่อก่อน') : null);
  };
}
