// หน้าแรกของ admin: เมนู + ตั้งค่าก๊วน (config/app)
import { db, doc, setDoc } from '../firebase.js';
import { getState } from '../state.js';
import { h, render, toast, attempt } from '../dom.js';
import { watchOpenSessions } from '../data.js';
import { sessionSummary } from './roster.js';
import {
  validateGroupName, validatePromptpayPhone, validateCapacity, normalizePhone,
} from '../validate.js';

export function adminHomeView(outlet) {
  const s = getState();
  const cfg = s.config || {};

  const groupName = h('input', { type: 'text', maxlength: 40, value: cfg.groupName || '', required: true });
  const phone = h('input', {
    type: 'tel', inputmode: 'numeric', maxlength: 12, placeholder: '0812345678', value: cfg.promptpayPhone || '',
  });
  const capacity = h('input', {
    type: 'number', inputmode: 'numeric', min: 4, max: 40, step: 1, value: cfg.defaultCapacity ?? 12, required: true,
  });
  const saveBtn = h('button', { class: 'btn', type: 'submit' }, 'บันทึก');

  async function save(e) {
    e.preventDefault();
    const error = validateGroupName(groupName.value)
      || validatePromptpayPhone(phone.value)
      || validateCapacity(capacity.value);
    if (error) return toast(error, 'error');

    saveBtn.disabled = true;
    await attempt(() => setDoc(doc(db, 'config', 'app'), {
      groupName: groupName.value.trim(),
      promptpayPhone: normalizePhone(phone.value),
      defaultCapacity: Number(capacity.value),
    }, { merge: true }), 'บันทึกการตั้งค่าแล้ว');
    saveBtn.disabled = false;
  }

  const sessionsEl = h('div', { class: 'menu' }, h('p', { class: 'muted' }, 'กำลังโหลด…'));

  render(outlet,
    h('h1', {}, 'จัดการก๊วน'),
    h('p', { class: 'muted small' }, `สิทธิ์ของคุณ: ${s.adminRole === 'owner' ? 'owner' : 'co-admin'}`),
    h('div', { class: 'row between' },
      h('h2', {}, 'รอบที่เปิดอยู่'),
      h('a', { class: 'btn small', href: '#/admin/session/new' }, '+ เปิดรอบใหม่'),
    ),
    sessionsEl,
    h('h2', {}, 'ข้อมูลก๊วน'),
    h('nav', { class: 'menu' },
      h('a', { class: 'card', href: '#/admin/members' }, 'สมาชิก (เพิ่ม / ระดับ / ปิดใช้งาน)'),
      h('a', { class: 'card', href: '#/admin/admins' }, 'ผู้ดูแล (co-admin)'),
    ),
    h('h2', {}, 'ตั้งค่าก๊วน'),
    h('form', { class: 'card stack', onsubmit: save },
      h('label', { class: 'field' }, h('span', {}, 'ชื่อก๊วน'), groupName),
      h('label', { class: 'field' },
        h('span', {}, 'เบอร์ PromptPay (มือถือ 10 หลัก — ใช้สร้าง QR รับเงิน)'), phone),
      h('label', { class: 'field' }, h('span', {}, 'จำนวนคนต่อรอบ (ค่าเริ่มต้นตอนเปิดรอบ)'), capacity),
      saveBtn,
    ),
  );

  return watchOpenSessions(
    (sessions) => render(sessionsEl, sessions.length
      ? sessions.map((x) => h('a', { class: 'card', href: `#/admin/s/${x.id}` }, sessionSummary(x)))
      : h('p', { class: 'muted' }, 'ยังไม่มีรอบที่เปิดอยู่')),
    (err) => render(sessionsEl, h('p', { class: 'error' }, err.message)),
  );
}
