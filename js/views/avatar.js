// รูปโปรไฟล์วงกลม (ไม่มีรูป = ตัวอักษรแรกของชื่อ) + ป้ายรูป+ชื่อที่แตะแล้วเปิดโปรไฟล์
import { h } from '../dom.js';
import { initialOf } from '../profile.js';

/** ตกแต่งเท่านั้น — ชื่อต้องแสดงอยู่ข้าง ๆ เสมอ */
export function avatar({ name, photo }, { size = 'sm' } = {}) {
  return h('span', { class: `avatar ${size}`, 'aria-hidden': 'true' },
    photo ? h('img', { src: photo, alt: '' }) : initialOf(name));
}

export const profileHref = (mid) => `#/p/${encodeURIComponent(mid)}`;

/** รูป + ชื่อ; member = null (แขก / ไม่มีในรายชื่อ) → แตะไม่ได้; me = ไฮไลต์ชื่อฉัน */
export function personTag(name, member, { me = false } = {}) {
  const body = [avatar({ name, photo: member?.profile?.photo }), h('span', { class: me ? 'name me-name' : 'name' }, name)];
  return member
    ? h('a', { class: 'person', href: profileHref(member.id), 'aria-label': `โปรไฟล์ของ ${name}` }, body)
    : h('span', { class: 'person' }, body);
}
