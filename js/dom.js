// ตัวช่วยสร้าง DOM — ใช้ textContent เสมอ (ห้าม innerHTML กับข้อมูลจากผู้ใช้ เช่น ชื่อ/หมายเหตุ)

import { anim, calm } from './motion.js';
import { errorText } from './error-text.js';
import { outbox, NEED_NET } from './outbox.js';

/**
 * h('button', { class: 'btn', onclick: fn }, 'ข้อความ', childNode)
 * props: class, style (string), on<event> (function), dataset (object), อื่น ๆ → attribute/property
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else if (key in el && typeof value !== 'string') el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

/** ข้อความแจ้งสั้น ๆ มุมล่าง (type: 'ok' | 'error'); action = { label, onclick } ปุ่มในข้อความ อยู่นานขึ้นให้กดทัน */
export function toast(message, type = 'ok', action = null) {
  let box = document.getElementById('toasts');
  if (!box) {
    box = h('div', { id: 'toasts', 'aria-live': 'polite' });
    document.body.append(box);
  }
  const item = h('div', { class: `toast ${type}${action ? ' act' : ''}` },
    action ? [h('span', {}, message), h('button', { class: 'btn small', type: 'button', onclick: action.onclick }, action.label)] : message);
  box.append(item);
  anim(item, calm() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(20px)' }, { opacity: 1, transform: 'none' }], 240);
  setTimeout(() => {
    anim(item, [{ opacity: 1 }, { opacity: 0 }], 150, { fill: 'both', easing: 'ease-in' }).finished.finally(() => item.remove());
  }, action ? 12000 : type === 'error' ? 5000 : 2500);
}

/** ไม่มีเน็ต → แจ้งแล้วคืน true (ใช้หยุดงานที่ต้องคุยกับ server) */
export function needNet() {
  if (!outbox.offline()) return false;
  toast(NEED_NET, 'error');
  return true;
}

/**
 * รัน async action พร้อมจัดการ error → toast; คืน true ถ้าสำเร็จ
 * queue: true = งานหน้าสนามที่ทำตอนออฟไลน์ได้ (เขียนลงเครื่อง รอส่งทีหลัง); ปกติออฟไลน์ = ไม่ทำ
 */
export async function attempt(action, okMessage, { queue = false } = {}) {
  if (!queue && needNet()) return false;
  try {
    await (queue ? outbox.send(action()) : action());
    if (okMessage) toast(okMessage);
    return true;
  } catch (err) {
    console.error(err);
    toast('ไม่สำเร็จ: ' + errorText(err), 'error');
    return false;
  }
}

/** คัดลอกข้อความ: ใช้ Clipboard API ก่อน ถ้าไม่ได้ (บาง browser/iOS) ใช้ textarea + execCommand */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = h('textarea', { readonly: true, style: 'position:fixed;top:0;left:0;opacity:0' });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

const FOCUSABLE = 'a[href], button, input, select, textarea, summary';
/** ตัวตนของปุ่ม/ลิงก์ที่รอดการวาดใหม่: ชนิด + ข้อความ + แถวที่อยู่ */
const focusKey = (x) => [x.tagName, x.type, x.getAttribute('aria-label') || x.textContent, x.closest('li')?.querySelector('.name')?.textContent].join('|');

/** จำตัวที่โฟกัสอยู่ใน el → คืนฟังก์ชันที่คืนโฟกัสให้ตัวเดิม (หรือตัวใหม่ที่เหมือนกัน) หลังวาดใหม่ */
function holdFocus(el) {
  const old = document.activeElement;
  if (!old || old === el || !el.contains(old)) return () => {};
  const key = focusKey(old);
  const same = () => [...el.querySelectorAll(FOCUSABLE)].filter((x) => focusKey(x) === key);
  const nth = same().indexOf(old);
  return () => {
    const next = el.contains(old) ? old : nth >= 0 ? same()[nth] : null;
    if (next && document.activeElement !== next) next.focus({ preventScroll: true });
  };
}

/** แทนที่เนื้อหาทั้งหมดใน el (หน้าวาดใหม่ทุกครั้งที่ข้อมูลเปลี่ยน → คนใช้คีย์บอร์ดต้องไม่หลุดกลับต้นหน้า) */
export function render(el, ...children) {
  const refocus = holdFocus(el);
  el.replaceChildren();
  append(el, children);
  refocus();
}
