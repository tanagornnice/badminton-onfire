// รูปคอร์ทแบด — วาดด้วย CSS ล้วน (ไม่มีรูปภาพ)
import { h } from '../dom.js';
import { icon } from '../icons.js';

/**
 * สนามแนวตั้ง (หน้าคิวสดแบบ B): ชื่อ 4 คนอยู่ตามตำแหน่งยืน ทีม A ครึ่งบน ทีม B ครึ่งล่าง คั่นด้วยเน็ต
 * ไม่มี teamA/teamB = คอร์ทว่าง (กรอบเส้นประ + message)
 */
export function courtField({ teamA, teamB, nameOf = (id) => id, myId = null, message = '' } = {}) {
  if (!teamA || !teamB) return h('div', { class: 'court-field empty' }, h('span', {}, message));
  const names = (ids) => ids.map(nameOf).join(' และ ');
  return h('div', { class: 'court-field', role: 'img', 'aria-label': `${names(teamA)} พบ ${names(teamB)}` },
    [...teamA, ...teamB].map((id, i) => h('div', { class: `pl p${i}${id === myId ? ' me' : ''}${nameOf(id).length > 8 ? ' long' : ''}`, 'data-who': id }, h('span', {}, nameOf(id)))));
}

/** สนามแนวนอน (หน้าจัดคิว): ทีม A ครึ่งซ้าย ทีม B ครึ่งขวา คั่นด้วยเน็ต */
export const courtWide = (left, right) => h('div', { class: 'court-wide' },
  h('div', { class: 'half', role: 'group', 'aria-label': 'ทีม A' }, left),
  h('div', { class: 'half', role: 'group', 'aria-label': 'ทีม B' }, right));

/** ป้ายชื่อในสนามที่แตะเพื่อเปลี่ยนได้ (ไม่มี onclick = ป้ายเฉย ๆ) */
export const courtPick = (name, sub, onclick, label) => (onclick
  ? h('button', { class: 'court-pick', type: 'button', 'aria-label': label, onclick }, h('strong', {}, name), sub ? h('small', {}, sub) : null, icon('swap'))
  : h('div', { class: 'court-pick' }, h('strong', {}, name), sub ? h('small', {}, sub) : null));
