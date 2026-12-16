// แถบส้ม "สถานะของฉัน" เหนือเมนูล่าง — ใช้ร่วมกันหน้าลงชื่อ / คิวสด / จ่ายเงิน (ข้อความมาจาก js/my-bar.js)
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { askConfirm } from '../dialogs.js';

// action → [ไอคอน, ข้อความบนปุ่ม]
const BTN = {
  signup: ['check', 'ลงชื่อ'], checkin: ['pin', 'มาถึงแล้ว'], rest: ['coffee', 'พัก'], resume: [null, 'กลับมาเล่น'],
  finish: ['check', 'จบเกม'], queue: ['shuttle', 'ดูคอร์ท'], bill: ['wallet', 'ดูยอด'],
  claim: ['check', 'ฉันโอนแล้ว'], unclaim: [null, 'ยกเลิกการแจ้ง'],
};

/**
 * @param {{big:string|null, title:string, sub:string, action:string|null}|null} bar
 * @param {{disabled?:boolean, onAct:(action:string)=>void}} opts
 */
export function mebar(bar, { disabled = false, onAct }) {
  if (!bar) return null;
  const [ic, label] = BTN[bar.action] || [];
  return h('section', { class: 'mebar', 'aria-label': 'สถานะของฉัน' },
    bar.big ? h('span', { class: 'mebar-big' }, h('span', { class: 'sr-only' }, 'ลำดับ '), h('span', { class: 'mebar-num' }, bar.big)) : null,
    h('div', { class: 'grow' }, h('strong', {}, bar.title), h('span', {}, bar.sub)),
    label ? h('button', { class: 'btn', type: 'button', disabled, onclick: () => onAct(bar.action) }, ic ? icon(ic) : null, label) : null);
}

/** ปุ่มพักอยู่ใกล้เมนูล่าง กดพลาดง่าย และพักแล้วเวลารอเริ่มนับใหม่ → ถามก่อน */
export const askRest = () => askConfirm({
  title: 'พักก่อน?', body: 'จะไม่ถูกจัดลงเกมจนกว่าจะกดกลับมาเล่น\nตอนกลับมา เวลารอเริ่มนับใหม่', ok: 'พัก',
});
