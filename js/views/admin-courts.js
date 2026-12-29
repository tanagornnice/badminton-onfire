// ช่องใส่ชื่อคอร์ท: ฟอร์มเปิดรอบใหม่ + กล่อง "ชื่อคอร์ท" ในหน้าจัดคิว
import { h } from '../dom.js';
import { openDialog } from '../dialogs.js';
import { COURT_NAME_MAX, COURT_FIELDS, courtNameError } from '../courts.js';

/** ช่องของคอร์ทที่ i (0 = คอร์ทแรก); ตัวจางในช่อง = เลขที่ใช้ถ้าเว้นว่าง */
export const courtInput = (value, i, props = {}) => h('input', {
  type: 'text', maxlength: COURT_NAME_MAX, value, placeholder: String(i + 1), autocomplete: 'off', autocapitalize: 'characters', ...props,
});
export const courtField = (input, i) => h('label', { class: 'field' }, h('span', {}, COURT_FIELDS[i]), input);

/** @param {string[]} names ชื่อตอนนี้ → ชื่อใหม่ หรือ null ถ้ายกเลิก */
export async function askCourtNames(names) {
  const inputs = names.map((name, i) => courtInput(name, i, { autofocus: i === 0 }));
  const error = h('p', { class: 'error', role: 'alert', hidden: true });
  const result = await openDialog((done, close) => h('form', {
    class: 'stack',
    onsubmit: (e) => {
      e.preventDefault();
      const next = inputs.map((input) => input.value);
      const problem = courtNameError(next);
      error.hidden = !problem;
      error.textContent = problem ?? '';
      if (!problem) done(next);
    },
  },
    h('h2', { class: 'app-dialog-title' }, 'ชื่อคอร์ท'),
    h('p', { class: 'app-dialog-body' }, 'ใส่ตามป้ายในสนาม เช่น 5 หรือ A1\nเว้นว่างไว้ = ใช้เลขเดิม'),
    h('div', { class: 'grid-2' }, inputs.map(courtField)),
    error,
    h('div', { class: 'row app-dialog-actions' },
      h('button', { class: 'btn', type: 'submit' }, 'บันทึก'),
      h('button', { class: 'btn secondary', type: 'button', onclick: close }, 'ยกเลิก'))));
  return result ?? null;
}
