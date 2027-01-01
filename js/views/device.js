// ผูกเครื่องกับชื่อ: การ์ดของเครื่องใหม่ที่ยังใช้ชื่อไม่ได้ + การ์ดให้เครื่องเดิมกดอนุญาต
import { h } from '../dom.js';
import { deviceCode } from '../device.js';

const clock = (ms) => new Date(ms).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });

/** เครื่องนี้ยังใช้ชื่อนี้ไม่ได้ */
export function deviceCard({ member, uid, asked, busy, onAsk, more = null }) {
  return h('div', { class: 'card stack' },
    h('h2', { style: 'margin:0' }, `เครื่องนี้ยังใช้ชื่อ “${member.name}” ไม่ได้`),
    h('p', { class: 'muted', style: 'margin:0' }, 'เพื่อกันคนอื่นแอบใช้ชื่อคุณ ชื่อนี้ใช้ได้เฉพาะเครื่องที่อนุญาตแล้ว'),
    asked ? [
      h('p', { class: 'device-code' }, h('span', { class: 'muted small' }, 'รหัสเครื่องนี้'), deviceCode(uid)),
      h('ol', { class: 'device-steps' },
        h('li', {}, 'เปิด ตบกัน ในเครื่องหรือแอปที่ใช้อยู่เดิม (เช่น ในแอป LINE) ที่หน้าลงชื่อ'),
        h('li', {}, 'กด “อนุญาต” เมื่อรหัสตรงกัน แล้วกลับมาที่นี่ หน้านี้จะไปต่อเอง')),
    ] : h('button', { class: 'btn block', type: 'button', disabled: busy, onclick: onAsk }, 'ขออนุญาตจากเครื่องเดิม'),
    h('p', { class: 'muted small', style: 'margin:0' }, 'ไม่มีเครื่องเดิมแล้ว? ให้แอดมินกด “ล้างเครื่อง” ที่ชื่อคุณ แล้วเปิดหน้านี้ใหม่'),
    more);
}

/** เครื่องเดิม: มีเครื่องใหม่ขอใช้ชื่อ */
export function requestCard({ req, member, busy, onAllow, onDeny }) {
  return h('div', { class: 'card stack device-request' },
    h('h2', { style: 'margin:0' }, `มีเครื่องใหม่ขอใช้ชื่อ “${member.name}”`),
    h('p', { class: 'device-code' }, h('span', { class: 'muted small' }, req.at ? `รหัส · ขอเมื่อ ${clock(req.at)}` : 'รหัส'), deviceCode(req.uid)),
    h('p', { class: 'muted small', style: 'margin:0' }, 'อนุญาตเฉพาะเมื่อคุณเพิ่งกดขอจากเครื่องของคุณเอง และรหัสตรงกับจอเครื่องนั้น'),
    h('div', { class: 'grid-2' },
      h('button', { class: 'btn secondary', type: 'button', disabled: busy, onclick: onDeny }, 'ไม่ใช่ฉัน'),
      h('button', { class: 'btn', type: 'button', disabled: busy, onclick: onAllow }, 'อนุญาต')));
}
