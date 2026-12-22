// ชิ้นส่วนหน้าที่ใช้ร่วมกัน: พื้นเขียวหัวหน้า, แถวลิงก์, แถวพับได้ (อยู่ใน .sheet > ul.link-list)
import { h, render } from '../dom.js';
import { icon } from '../icons.js';

/**
 * พื้นเขียวบนสุดของหน้า
 * @param {[string, string]|null} back [href, ข้อความ]
 */
export const pageBand = (back, title, sub = null, ...body) => h('div', { class: 'band' },
  back ? h('div', {}, h('a', { href: back[0], class: 'back' }, `‹ ${back[1]}`)) : null,
  h('h1', { class: 'band-mid' }, title),
  sub ? h('p', { class: 'band-sub' }, sub) : null,
  ...body);

const label = (title, sub) => [h('strong', {}, title), sub ? h('span', { class: 'muted small' }, sub) : null];

/** แถวลิงก์: ไอคอน + ข้อความ (+ บรรทัดย่อย) + ลูกศร */
export const linkRow = (ic, title, href, sub = null) => h('li', {},
  h('a', { class: 'link-row', href }, icon(ic), h('span', { class: 'grow' }, label(title, sub)), icon('chevron')));

/** แถวปุ่ม หน้าตาเดียวกับ linkRow — คืน li ที่มี .setText(title, sub) */
export function actionRow(ic, title, onclick) {
  const text = h('span', { class: 'grow' }, label(title));
  const li = h('li', {}, h('button', { class: 'link-row', type: 'button', onclick }, icon(ic), text, icon('chevron')));
  li.setText = (t, s) => render(text, label(t, s));
  return li;
}

/** แถวพับได้ หน้าตาเดียวกับ linkRow — คืน li ที่มี .details (ตัวพับ) และ .setText(title, sub) */
export function foldRow(ic, title, sub, ...body) {
  const text = h('span', { class: 'grow' }, label(title, sub));
  const details = h('details', { class: 'fold-row' },
    h('summary', { class: 'link-row' }, icon(ic), text, icon('chevron')),
    h('div', { class: 'fold-body' }, ...body));
  const li = h('li', {}, details);
  li.details = details;
  li.setText = (t, s) => render(text, label(t, s));
  return li;
}
