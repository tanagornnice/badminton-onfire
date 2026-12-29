// hash router แบบง่าย: route('/s/:sid', view)
// view(outlet, params) วาดลงใน outlet และคืนฟังก์ชัน cleanup (เช่น ยกเลิก onSnapshot) ได้

import { pageIn } from './motion.js';
import { decodePart } from './path.js';

const routes = [];
let notFound = null;
let failed = null;
let cleanup = null;
let outletEl = null;

export function route(pattern, view) {
  const keys = [];
  const regex = new RegExp(
    '^' + pattern.replace(/\/:([^/]+)/g, (_, key) => { keys.push(key); return '/([^/]+)'; }) + '/?$',
  );
  routes.push({ regex, keys, view });
}

export function setNotFound(view) { notFound = view; }
/** หน้าไหนวาดไม่สำเร็จ → view(outlet, err) แทนเฉพาะหน้านั้น */
export function setFailed(view) { failed = view; }

export const currentPath = () => location.hash.replace(/^#/, '') || '/';

export function navigate(path) {
  if (currentPath() === path) renderRoute();
  else location.hash = path;
}

function renderRoute() {
  try { cleanup?.(); } catch (err) { console.error(err); }
  cleanup = null;
  outletEl.replaceChildren();
  window.scrollTo(0, 0);

  try {
    cleanup = draw(currentPath()) || null;
  } catch (err) {
    outletEl.replaceChildren();
    failed?.(outletEl, err);
  }
}

function draw(path) {
  for (const { regex, keys, view } of routes) {
    const m = path.match(regex);
    if (!m) continue;
    const parts = keys.map((k, i) => decodePart(m[i + 1]));
    if (parts.includes(null)) break;
    return view(outletEl, Object.fromEntries(keys.map((k, i) => [k, parts[i]])));
  }
  return notFound?.(outletEl, {});
}

export function startRouter(outlet) {
  outletEl = outlet;
  window.addEventListener('hashchange', () => {
    renderRoute();
    // ลิงก์ที่กดหายไปกับหน้าเก่า → ย้ายโฟกัสมาหน้าใหม่ (outlet อยู่ถาวร วาดใหม่กี่ครั้งโฟกัสไม่หลุด); กดจากเมนูล่าง = โฟกัสค้างที่เมนู
    if (!document.activeElement || document.activeElement === document.body) outlet.focus({ preventScroll: true });
    pageIn(outlet);
  });
  renderRoute();
}
