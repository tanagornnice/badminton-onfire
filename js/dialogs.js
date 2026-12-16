// หน้าต่างยืนยัน / กรอกข้อความของแอป — แทน confirm() / prompt() ของเบราว์เซอร์
// (ใน LINE in-app browser ตัวเดิมขึ้นชื่อโดเมนเป็นหัว และหน้าตาไม่เข้ากับแอป)
// Esc / แตะนอกกล่อง / ปุ่มยกเลิก = ยกเลิก
import { h } from './dom.js';
import { openModal, closeModal } from './motion.js';

/** ชื่อกล่องสำหรับโปรแกรมอ่านหน้าจอ = หัวข้อในกล่อง */
export function nameDialog(dialog) {
  const title = dialog.querySelector('h2');
  if (title) dialog.setAttribute('aria-label', title.textContent);
}

/** เปิด <dialog> แล้วคืน Promise ของผลตอนปิด */
export function openDialog(build) {
  return new Promise((resolve) => {
    let result;
    const close = () => closeModal(dialog);
    const done = (value) => { if (dialog.open) { result = value; close(); } };
    const dialog = h('dialog', { class: 'text-dialog app-dialog' }, build(done, close));
    nameDialog(dialog);
    // แตะพื้นหลัง (นอกกล่อง) = ยกเลิก
    dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
    // เปลี่ยนหน้า (เช่น กดย้อนกลับ) = ยกเลิก — กล่องของหน้าเก่าต้องไม่ค้างทับหน้าใหม่
    window.addEventListener('hashchange', close);
    openModal(dialog, () => { window.removeEventListener('hashchange', close); resolve(result); });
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
    h('h2', { class: 'app-dialog-title' }, title),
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
    h('h2', { class: 'app-dialog-title' }, title),
    bodyText(body),
    label ? h('label', { class: 'field' }, h('span', {}, label), input) : input,
    h('div', { class: 'row app-dialog-actions' },
      okBtn,
      h('button', { class: 'btn secondary', type: 'button', onclick: close }, cancel))));
  return result ?? null;
}

/**
 * "ใครยังไม่จ่าย?" — ทุกคนเริ่มที่จ่ายแล้ว แตะเพื่อสลับเป็นยังค้าง
 * @param {Array<{id:string, name:string, sub?:string}>} people
 * @returns {Promise<string[]|null>} id ของคนที่จ่ายแล้ว หรือ null ถ้ายกเลิก
 */
export async function askOwing(people) {
  const owing = new Set();
  const okBtn = h('button', { class: 'btn', type: 'button' });
  const sync = () => {
    const n = people.length - owing.size;
    okBtn.textContent = n ? `บันทึก: จ่ายแล้ว ${n} คน` : 'ยังไม่มีใครจ่าย';
    okBtn.disabled = !n;
  };
  const row = (p) => {
    const state = h('span', { class: 'pill small ok' }, 'จ่ายแล้ว');
    const btn = h('button', {
      class: 'pick-row', type: 'button', 'aria-pressed': 'false', 'aria-label': `${p.name} ยังค้าง`,
      onclick: () => {
        const on = !owing.has(p.id);
        if (on) owing.add(p.id); else owing.delete(p.id);
        btn.setAttribute('aria-pressed', String(on));
        state.className = `pill small ${on ? 'warn' : 'ok'}`;
        state.textContent = on ? 'ยังค้าง' : 'จ่ายแล้ว';
        sync();
      },
    },
      h('span', {}, h('span', { class: 'name' }, p.name), p.sub ? h('span', { class: 'muted small' }, ` · ${p.sub}`) : null),
      state);
    return btn;
  };
  sync();
  const result = await openDialog((done, close) => {
    okBtn.addEventListener('click', () => done(people.filter((p) => !owing.has(p.id)).map((p) => p.id)));
    return h('div', { class: 'stack' },
      h('h2', { class: 'app-dialog-title' }, 'ใครยังไม่จ่าย?'),
      bodyText('แตะเฉพาะคนที่ยังค้าง ถ้าจ่ายครบไม่ต้องแตะ'),
      h('div', { class: 'pick-list' }, people.map(row)),
      h('div', { class: 'row app-dialog-actions' },
        okBtn,
        h('button', { class: 'btn secondary', type: 'button', onclick: close }, 'ยกเลิก')));
  });
  return result ?? null;
}

/**
 * เลือก 1 อย่างจากรายการ → value หรือ null ถ้ายกเลิก
 * @param {{title:string, options:Array<{value:string, label:string, sub?:string}>}} opts
 */
export async function askPick({ title, options, cancel = 'ยกเลิก' }) {
  const result = await openDialog((done, close) => h('div', { class: 'stack' },
    h('h2', { class: 'app-dialog-title' }, title),
    h('div', { class: 'pick-list' }, options.map((o) => h('button', { class: 'pick-row', type: 'button', onclick: () => done(o.value) },
      h('span', { class: 'name' }, o.label), o.sub ? h('span', { class: 'muted small' }, o.sub) : null))),
    h('button', { class: 'btn secondary block', type: 'button', onclick: close }, cancel)));
  return result ?? null;
}
