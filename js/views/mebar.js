// แถบส้ม "สถานะของฉัน" เหนือเมนูล่าง — ใช้ร่วมกันหน้าลงชื่อ / คิวสด / จ่ายเงิน (ข้อความมาจาก js/my-bar.js)
import { h, toast } from '../dom.js';
import { partnerIn } from '../my-bar.js';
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

/**
 * เกมของฉันเพิ่งเริ่มระหว่างเปิดหน้านี้อยู่ → แจ้ง + สั่น (iPhone สั่นไม่ได้ เห็นแค่ข้อความ)
 * เรียกทุกครั้งที่วาด; courtOf(เลขคอร์ท) → "คอร์ท 5"; ready = ข้อมูลครบแล้ว (ครั้งแรกเป็นแค่ค่าเริ่มต้น ไม่แจ้ง)
 */
export function createCall() {
  let last;   // undefined = ยังไม่เริ่มจำ
  return (games, myId, nameOf, courtOf, ready) => {
    if (!ready || !myId) return;
    const game = games.find((g) => g.status === 'playing' && [...g.teamA, ...g.teamB].includes(myId));
    const id = game?.id ?? null;
    if (last !== undefined && id && id !== last) {
      toast(`ถึงคิวคุณแล้ว ลง${courtOf(game.court)} คู่กับ ${partnerIn(game, myId, nameOf)}`);
      navigator.vibrate?.([200, 100, 200]);
    }
    last = id;
  };
}
