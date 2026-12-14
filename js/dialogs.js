// หน้าต่างยืนยัน / กรอกข้อความของแอป — แทน confirm() / prompt() ของเบราว์เซอร์
// (ใน LINE in-app browser ตัวเดิมขึ้นชื่อโดเมนเป็นหัว และหน้าตาไม่เข้ากับแอป)
// Esc / แตะนอกกล่อง / ปุ่มยกเลิก = ยกเลิก
import { h } from './dom.js';

/** เปิด <dialog> แล้วคืน Promise ของผลตอนปิด */
function openDialog(build) {
  return new Promise((resolve) => {
    let result;
    const done = (value) => { result = value; dialog.close(); };
    const dialog = h('dialog', { class: 'text-dialog app-dialog' }, build(done, () => dialog.close()));
    // แตะพื้นหลัง (นอกกล่อง) = ยกเลิก
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => { dialog.remove(); resolve(result); });
    document.body.append(dialog);
    dialog.showModal();
  });
}

const bodyText = (body) => body
  ? h('p', { class: 'app-dialog-body' }, body)
  : null;

/**
 * ถามยืนยัน → true / false
 * danger: ปุ่มยืนยันสีแดง + โฟกัสเริ่มที่ "ยกเลิก" (กันกดพลาดกับงานที่ย้อนไม่ได้)
 */
export async function askConfirm({ title, body = '', ok = 'ตกลง', cancel = 'ยกเลิก', danger = false }) {
  const value = await openDialog((done, close) => h('form', {
    class: 'stack', onsubmit: (e) => { e.preventDefault(); done(true); },
  },
    h('strong', { class: 'app-dialog-title' }, title),
    bodyText(body),
    h('div', { class: 'row app-dialog-actions' },
      h('button', { class: danger ? 'btn danger-solid' : 'btn', type: 'submit', autofocus: !danger }, ok),
      h('button', { class: 'btn secondary', type: 'button', autofocus: danger, onclick: close }, cancel))));
  return value === true;
}

/**
 * ถามข้อความ → string (ยังไม่ trim) หรือ null ถ้ายกเลิก
 * mustEqual: ปุ่มยืนยันกดได้เมื่อพิมพ์ตรงคำนี้เท่านั้น (เช่น พิมพ์ชื่อก๊วนเพื่อยืนยันลบ)
 */
export async function askText({
  title, body = '', label = '', value = '', placeholder = '', maxLength = null,
  ok = 'บันทึก', cancel = 'ยกเลิก', danger = false, mustEqual = null,
}) {
  const input = h('input', {
    type: 'text', value, placeholder: placeholder || null, maxLength: maxLength ?? null,
    'aria-label': label || title, autocomplete: 'off', autofocus: true,
  });
  const okBtn = h('button', { class: danger ? 'btn danger-solid' : 'btn', type: 'submit' }, ok);
  const sync = () => { if (mustEqual != null) okBtn.disabled = input.value.trim() !== mustEqual.trim(); };
  input.addEventListener('input', sync);
  sync();
  const result = await openDialog((done, close) => h('form', {
    class: 'stack', onsubmit: (e) => { e.preventDefault(); if (!okBtn.disabled) done(input.value); },
  },
    h('strong', { class: 'app-dialog-title' }, title),
    bodyText(body),
    label ? h('label', { class: 'field' }, h('span', {}, label), input) : input,
    h('div', { class: 'row app-dialog-actions' },
      okBtn,
      h('button', { class: 'btn secondary', type: 'button', onclick: close }, cancel))));
  return result ?? null;
}
