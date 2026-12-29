// การ์ดต้อนรับในหน้ารอบ — เห็นเฉพาะเครื่องที่ยังไม่ได้เข้าสู่ระบบ LINE และไม่เคยเลือกชื่อในก๊วนนี้ (lineStep)
// ลิงก์เปิดได้สาธารณะ → ห้ามใส่ชื่อ/ช่องทางติดต่อของแอดมิน
import { h } from '../dom.js';

const step = (title, detail) => h('li', {},
  h('div', {}, h('strong', {}, title), detail ? h('span', { class: 'muted small' }, detail) : null));

/**
 * @param {{ session: object, onLogin: () => void }} p
 */
export function welcomeView({ session, onLogin }) {
  const open = session.status === 'open';
  return h('div', { class: 'card stack' },
    open ? h('h2', {}, 'ลงชื่อใน 3 ขั้น') : null,
    open ? h('ol', { class: 'welcome-steps' },
      step('เข้าสู่ระบบ LINE', 'เพื่อให้รู้ว่าเป็นคุณ'),
      step('เลือกชื่อตัวเอง', 'ทำครั้งเดียว ชื่อจะผูกกับ LINE'),
      step('กด “ลงชื่อ”')) : null,
    h('button', { class: 'btn block', type: 'button', onclick: onLogin },
      open ? 'เข้าสู่ระบบ LINE เพื่อลงชื่อ' : 'เข้าสู่ระบบ LINE'),
    open ? h('p', { class: 'muted small', style: 'margin-bottom:0' },
      'ไม่เจอชื่อตัวเอง? แจ้งแอดมินในกลุ่ม LINE ของก๊วน') : null,
    h('a', { class: 'tap-link small', style: 'margin-left:-12px', href: '#/privacy' }, 'แอปเก็บข้อมูลอะไรบ้าง'),
  );
}
