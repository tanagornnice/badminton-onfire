// การ์ดตอนเข้าก๊วนที่ยังไม่เคยอยู่ ของคนที่มีโปรไฟล์ในก๊วนอื่นแล้ว
import { h } from '../dom.js';
import { avatar } from './avatar.js';

/**
 * แอดมินใส่ชื่อเดียวกันไว้ในก๊วนนี้แล้ว ยังไม่มีใครผูก
 * @param {{ name:string, photo:string|null, group:string, onYes:()=>void, onOther:()=>void }} p
 */
export const knownCard = ({ name, photo, group, onYes, onOther }) => h('div', { class: 'card stack' },
  h('h2', {}, `คุณคือ ${name} ใช่ไหม`),
  h('div', { class: 'join-me' },
    avatar({ name, photo }, { size: 'lg' }),
    h('div', { class: 'grow' }, h('strong', {}, name), h('span', { class: 'muted small' }, `แอดมินใส่ชื่อนี้ไว้ใน${group} แล้ว`))),
  h('button', { class: 'btn block', type: 'button', onclick: onYes }, 'ใช่ ใช้โปรไฟล์เดิม'),
  h('button', { class: 'btn-text', type: 'button', onclick: onOther }, 'ไม่ใช่ เลือกชื่ออื่น'));
