// หน้าแรก: รอบที่เปิดอยู่
//  - มีรอบเดียว → ไปหน้ารอบนั้นเลย
//  - หลายรอบ → แสดงรายการให้เลือก (ลิงก์ในประกาศ LINE ชี้ไปที่รอบนั้นตรง ๆ อยู่แล้ว)
import { afterSignIn } from '../state.js';
import { h, render } from '../dom.js';
import { watchOpenSessions } from '../data.js';
import { sessionSummary } from './roster.js';

export function homeView(outlet) {
  render(outlet, h('p', { class: 'muted center' }, 'กำลังโหลด…'));

  return afterSignIn(() => watchOpenSessions(
    (sessions) => {
      if (sessions.length === 1) {
        location.replace(`#/s/${sessions[0].id}`);
        return;
      }
      render(outlet,
        h('h1', {}, 'รอบที่เปิดลงชื่อ'),
        sessions.length
          ? h('div', { class: 'menu' },
              sessions.map((x) => h('a', { class: 'card', href: `#/s/${x.id}` }, sessionSummary(x))))
          : h('div', { class: 'card center' }, h('p', { class: 'muted' }, 'ตอนนี้ยังไม่มีรอบที่เปิดลงชื่อ')),
        h('p', { class: 'center' }, h('a', { class: 'btn small secondary', href: '#/stats' }, '📊 สถิติ')),
        h('p', { class: 'muted small center' }, h('a', { href: '#/status' }, 'สถานะระบบ / UID')),
      );
    },
    (err) => render(outlet, h('p', { class: 'error' }, 'โหลดรอบไม่สำเร็จ: ' + err.message)),
  ));
}
