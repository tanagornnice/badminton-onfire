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

const other = (onOther, text) => (onOther ? h('button', { class: 'btn-text', type: 'button', onclick: onOther }, text) : null);
const FROM_LIST = 'แอดมินใส่ชื่อฉันไว้แล้ว เลือกจากรายชื่อ';
/** ลิงก์ไปรายชื่อ (null = ไม่มีชื่อว่างให้เลือก) */
export const fromList = (onOther) => other(onOther, FROM_LIST);

/** เข้าร่วมเองด้วยโปรไฟล์จากก๊วนอื่น; onOther = null ถ้าไม่มีชื่อให้เลือกในก๊วนนี้ */
export const joinCard = ({ name, photo, group, onJoin, onOther }) => h('div', { class: 'card stack' },
  h('h2', {}, `เข้าร่วม${group}`),
  h('div', { class: 'join-me' },
    avatar({ name, photo }, { size: 'lg' }),
    h('div', { class: 'grow' }, h('strong', {}, name), h('span', { class: 'muted small' }, 'ใช้โปรไฟล์เดิม ไม่ต้องตั้งใหม่'))),
  h('button', { class: 'btn block', type: 'button', onclick: onJoin }, 'เข้าร่วมก๊วนนี้'),
  h('p', { class: 'muted small', style: 'margin:0' }, 'คนในก๊วนนี้จะเห็นชื่อ รูป และข้อมูลแนะนำตัวของคุณ'),
  fromList(onOther));

const DENIED = {
  join: 'แอดมินอาจเคยปิดหรือลบชื่อคุณในก๊วนนี้ ให้แจ้งแอดมินเพิ่มชื่อให้',
  claim: 'เครื่องนี้ยังไม่ได้ใช้ชื่อคุณในก๊วนเดิม ให้เปิดลิงก์ของก๊วนเดิมในเครื่องนี้ก่อน แล้วกลับมาลองใหม่',
};
/** ฐานข้อมูลไม่ให้เข้า ทั้งที่ลิงก์ยังใช้ได้ @param {{why: 'join'|'claim'}} p ไม่ผ่านตอนสร้างชื่อ / ตอนจำเครื่องนี้กับชื่อเดิม */
export const deniedCard = ({ group, why, onRetry, onOther }) => h('div', { class: 'card stack' },
  h('h2', { style: 'margin:0' }, `เข้าร่วม${group} เองไม่ได้`),
  h('p', { style: 'margin:0' }, DENIED[why]),
  h('button', { class: 'btn secondary', type: 'button', onclick: onRetry }, 'ลองใหม่'),
  fromList(onOther));

/** ทำไมเข้าร่วมเองไม่ได้ (แสดงเหนือรายชื่อ) */
export const JOIN_HINT = {
  closed: (name) => `ไม่เจอชื่อคุณในรายชื่อนี้ ให้แอดมินเพิ่ม “${name}” ให้ แล้วใช้โปรไฟล์เดิมได้เลย`,
  taken: (name) => `ก๊วนนี้มีคนชื่อ “${name}” อยู่แล้ว ถ้าไม่ใช่คุณ ให้แอดมินเพิ่มคุณด้วยชื่อที่ไม่ซ้ำ`,
};
