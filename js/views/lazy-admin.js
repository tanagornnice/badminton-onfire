// โหลดโค้ดหน้าจัดการเมื่อต้องใช้ (js/views/admin-all.js)
import { h, render } from '../dom.js';

let views = null;   // โหลดแล้ว → เปิดหน้าได้ทันที ไม่มีหน้ารอคั่น
let job = null;

/** รู้ว่าเป็นแอดมินแล้วเรียกเลย: พร้อมก่อนกดปุ่มจัดการ และได้ไฟล์เวอร์ชันเดียวกับแอปที่เปิดอยู่ */
export function loadAdmin() {
  job ??= import('./admin-all.js').then((m) => (views = m), (err) => { job = null; throw err; });
  return job;
}

/** view ของ router จากชื่อใน admin-all.js — ใช้ภายใน adminOnly */
export const adminView = (name) => (outlet, params) => {
  if (views) return views[name](outlet, params);
  let gone = false;
  let cleanup = null;
  render(outlet, h('p', { class: 'muted center' }, 'กำลังโหลด…'));
  loadAdmin().then(
    () => { if (!gone) cleanup = views[name](outlet, params) || null; },
    (err) => {
      console.error(err);
      if (gone) return;
      // โหลดใหม่ทั้งหน้า: บางเบราว์เซอร์จำผล import ที่พลาดไว้ ลองซ้ำในหน้าเดิมไม่ได้
      render(outlet, h('div', { class: 'card center stack' },
        h('h1', { class: 'center-title' }, 'โหลดหน้าจัดการไม่สำเร็จ'),
        h('p', { class: 'muted' }, 'เช็กอินเทอร์เน็ต แล้วลองอีกครั้ง'),
        h('button', { class: 'btn', onclick: () => location.reload() }, 'ลองอีกครั้ง')));
    },
  );
  return () => { gone = true; cleanup?.(); };
};
