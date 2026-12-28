// การเคลื่อนไหว (Web Animations API, ไม่มีไลบรารี)
// หน้าเราวาด DOM ใหม่ทั้งหน้าทุกครั้งที่ข้อมูลเข้า (และทุก 30 วิ) จึงมีกติกา 2 ข้อ:
//   1. ขยับเฉพาะสิ่งที่ต่างจากภาพก่อนหน้า  2. วาดใหม่กลางคัน = เล่นต่อจากเวลาเดิม ไม่เริ่มใหม่และไม่ขาด
// "ลดการเคลื่อนไหว" ในเครื่อง → เหลือแค่จางเข้า/ออก
import { h } from './dom.js';
import { token } from './colors.js';

const OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** เล่น animation โดยเริ่มที่มิลลิวินาทีที่ at (นับรวม delay) */
export function anim(el, frames, ms, { at = 0, ...opts } = {}) {
  const a = el.animate(frames, { duration: ms, easing: OUT, fill: 'backwards', ...opts });
  if (at > 0) a.currentTime = at;
  return a;
}
const fadeIn = (el, ms, at = 0, delay = 0) => anim(el, [{ opacity: 0 }, { opacity: 1 }], ms, { at, delay });
/** ของที่กำลังออก: เล่นจบแล้วลบทิ้ง */
function leave(el, frames, ms, at = 0, opts = {}) {
  el.getAnimations().forEach((a) => a.cancel());
  anim(el, frames, ms, { at, fill: 'both', ...opts }).finished.then(() => el.remove()).catch(() => {});
}

// ---------- ส่วนที่เทียบข้อมูล (pure — ทดสอบใน Node ได้) ----------

/** คอร์ทที่เปลี่ยน: [[court, 'start'|'end']] — was/now = Map(court → gameId) */
export function courtChanges(was, now) {
  const out = [];
  for (const court of new Set([...was.keys(), ...now.keys()])) {
    const a = was.get(court) ?? null;
    const b = now.get(court) ?? null;
    if (a !== b) out.push([court, b ? 'start' : 'end']);
  }
  return out;
}

/** แถบส้มเปลี่ยนแบบไหน: 'roll' = เลขคิวอย่างเดียว, 'swap' = เปลี่ยนสถานะ, null = ไม่ต้องขยับ */
export function barChange(was, now) {
  if (!was || !now) return null;
  if (was.title !== now.title || was.action !== now.action || !was.big !== !now.big) return 'swap';
  return was.big !== now.big ? 'roll' : null;
}

/** ฉันเพิ่งมีชื่อในรายชื่อ (คนเดิม ไม่ใช่สลับชื่อ) — {id, listed} ก่อน/หลัง */
export const justListed = (was, now) => Boolean(was && now.id && was.id === now.id && !was.listed && now.listed);

// ---------- จำภาพก่อนหน้า + เล่นต่อข้ามการวาดใหม่ ----------

const SETTLE = 1000;   // ช่วงแรกหลังเปิดหน้า ข้อมูลจาก cache แล้วตามด้วย server → ยังไม่ขยับ

/**
 * เรียก draw(now, react) หลังวาดเสร็จทุกครั้ง; now = null ถ้าข้อมูลยังมาไม่ครบ
 * react(was, now, play) ถูกเรียกเฉพาะตอนควรเทียบ → play(key, ms, run(at)) = เล่น และเล่นต่อให้เองถ้าวาดใหม่กลางคัน
 */
function createStage() {
  let seen = null;         // สิ่งที่คนดูเห็นล่าสุด
  let readyAt = null;
  const live = new Map();  // key → { t0, ms, run } ที่ยังเล่นไม่จบ
  return {
    live,
    draw(now, react) {
      if (now == null) return;
      const t = performance.now();
      readyAt ??= t;
      // จอปิด/สลับแอปอยู่: จำภาพเดิมไว้ กลับมาเปิดดูแล้วค่อยเล่น
      if (document.hidden) return;
      if (seen != null && t - readyAt > SETTLE) react(seen, now, (key, ms, run) => live.set(key, { t0: t, ms, run }));
      seen = now;
      for (const [key, e] of live) {
        const at = t - e.t0;
        if (at >= e.ms) live.delete(key); else e.run(Math.max(0, at));
      }
    },
  };
}

// ---------- ท่าแต่ละแบบ ----------

/** ตัวเลขเลื่อน: ค่าเพิ่ม = เลื่อนขึ้น, ค่าลด = เลื่อนลง */
export function roll(el, before, after, at = 0) {
  if (!el) return;
  const up = Number(after) > Number(before) ? 1 : -1;
  const now = h('span', {}, after);
  const old = h('span', { class: 'roll-old', 'aria-hidden': 'true' }, before);
  el.classList.add('roll');
  el.replaceChildren(now, old);
  if (calm()) { fadeIn(now, 160, at); leave(old, [{ opacity: 1 }, { opacity: 0 }], 120, at); return; }
  anim(now, [{ transform: `translateY(${up * 100}%)` }, { transform: 'none' }], 260, { at });
  leave(old, [{ transform: 'none' }, { transform: `translateY(${up * -100}%)` }], 260, at);
}

/** แถบส้มเปลี่ยนสถานะ: ของเก่า (ghost) เลื่อนขึ้นออก ของใหม่ตามเข้ามาจากล่าง */
function swapBar(bar, ghost, at) {
  if (!bar) return;
  const still = calm();
  const kids = [...bar.children];
  if (at < 150) {
    bar.append(ghost);
    leave(ghost, still ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-70%)' }], 150, at);
  }
  kids.forEach((k) => anim(k, still ? [{ opacity: 0 }, { opacity: 1 }]
    : [{ opacity: 0, transform: 'translateY(70%)' }, { opacity: 1, transform: 'none' }], 300, { at, delay: 40 }));
}

/** ฉากจริง: คนจางเข้าเอง (js/court-scene.js) ตรงนี้ป้ายชื่อตามเข้ามา ฝั่งไกลก่อน — ใช้ translate เพราะ transform เป็นตำแหน่งของป้าย */
function tagsIn(tags, at) {
  const still = calm();
  tags.forEach((tag, i) => anim(tag, still ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, translate: '0 12px' }, { opacity: 1, translate: '0 0' }],
    320, { at, delay: still ? 0 : 80 + 60 * ((i + 2) % 4) }));
}

/** มีเกมลงคอร์ท: สนามเปิดจากเน็ต ชื่อเลื่อนเข้าที่; คอร์ทของฉัน = เส้นส้มวิ่งรอบ แล้วป้ายชื่อฉันติดสี */
function courtIn(ct, at) {
  if (ct?.querySelector('.scene.walking')) return;   // คนเดินเข้าพร้อมป้ายชื่อเอง
  const tags = ct?.querySelectorAll('.scene-tag');
  if (tags?.length) { tagsIn(tags, at); return; }
  const field = ct?.querySelector('.court-field');
  if (!field || field.classList.contains('empty')) return;
  if (calm()) { fadeIn(field, 240, at); return; }
  anim(field, [{ clipPath: 'inset(48% -6px)' }, { clipPath: 'inset(-6px)' }], 300, { at });
  field.querySelectorAll('.pl > span').forEach((name, i) => anim(name,
    [{ opacity: 0, transform: `translateY(${i < 2 ? -44 : 44}px)` }, { opacity: 1, transform: 'none' }], 420, { at, delay: 90 }));
  if (!ct.classList.contains('mine')) return;

  const NS = 'http://www.w3.org/2000/svg';
  const ring = document.createElementNS(NS, 'svg');
  const line = document.createElementNS(NS, 'rect');
  ring.setAttribute('class', 'ring');
  ring.setAttribute('aria-hidden', 'true');
  for (const [k, v] of Object.entries({ x: 2.5, y: 2.5, width: field.offsetWidth - 1, height: field.offsetHeight - 1, pathLength: 1 })) line.setAttribute(k, v);
  ring.append(line);
  field.append(ring);
  // กรอบยังขาวจนเส้นส้มวิ่งครบรอบ
  anim(field, [{ borderColor: token('--court-line') }, { borderColor: token('--court-line'), offset: 0.98 }, { borderColor: token('--me') }], 1060, { at, easing: 'linear' });
  const me = field.querySelector('.pl.me > span');
  if (me) anim(me, [{ backgroundColor: 'transparent', color: token('--on-dark') }, { backgroundColor: token('--me'), color: token('--me-ink') }], 260, { at, delay: 560 });
  anim(line, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], 720, { at, delay: 340, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', fill: 'both' });
  anim(ring, [{ opacity: 1 }, { opacity: 0 }], 240, { at, delay: 1060, fill: 'both' }).finished.then(() => ring.remove()).catch(() => {});
}

/** แถวของฉันที่เพิ่งขึ้นในรายชื่อ: ส้มเข้มแล้วจางเป็นสีแถวปกติ */
export function glow(row, at = 0) {
  if (!row) return;
  const [me, soft] = ['--me', '--me-soft'].map(token);
  anim(row, [{ opacity: 0, backgroundColor: me }, { opacity: 1, backgroundColor: me, offset: 0.25 }, { opacity: 1, backgroundColor: soft }], GLOW, { at, easing: 'ease-out' });
}
const GLOW = 1000;

/** ตัวเลขในช่องพิมพ์ (สกอร์): เลื่อนบนแผ่นทับ ค่าในช่องเปลี่ยนทันที กดรัวได้ */
export function rollInput(input, before, after) {
  if (before === after) return;
  const cell = input.parentElement;
  cell.querySelector('.score-roll')?.remove();
  const num = h('span');
  const layer = h('div', { class: 'score-roll', 'aria-hidden': 'true' }, num);
  cell.append(layer);
  roll(num, String(before), String(after));
  Promise.all(num.getAnimations({ subtree: true }).map((a) => a.finished)).then(() => layer.remove(), () => layer.remove());
}

// ---------- แถบส้ม / ตัวเลข ใช้ได้ทุกหน้า ----------

/** เรียกหลังวาดแถบส้มทุกครั้ง: motion(root, bar) — bar = null เมื่อไม่มีแถบ, ready = false เมื่อข้อมูลยังไม่ครบ */
export function createBarMotion() {
  const stage = createStage();
  let kids = [];   // ลูกของแถบที่คนดูเห็นล่าสุด (ใช้เป็นของเก่าตอนเปลี่ยนสถานะ)
  return (root, bar, ready = true) => {
    const el = root.querySelector('.mebar');
    const fresh = [...(el?.children || [])];
    stage.draw(ready ? { bar } : null, (was, now, play) => {
      const change = barChange(was.bar, now.bar);
      if (change === 'roll') {
        play('bar', 260, (at) => roll(root.querySelector('.mebar-num'), was.bar.big, now.bar.big, at));
      } else if (change === 'swap' && kids.length) {
        kids.forEach((k) => k.querySelectorAll('.roll-old').forEach((x) => x.remove()));
        const ghost = h('div', { class: 'mebar-old', 'aria-hidden': 'true', inert: true }, kids);
        play('bar', 340, (at) => swapBar(root.querySelector('.mebar'), ghost, at));
      }
      if (!now.bar) stage.live.delete('bar');
    });
    if (ready && !document.hidden) kids = fresh;
  };
}

/** เรียกหลังวาดตัวเลขทุกครั้ง: motion(el, n) — n = null เมื่อข้อมูลยังไม่ครบ */
export function createNumberMotion() {
  const stage = createStage();
  let cur = null;
  return (el, n) => {
    cur = el;
    stage.draw(n, (was, now, play) => {
      if (was !== now) play('n', 260, (at) => roll(cur, String(was), String(now), at));
    });
  };
}

/** หน้าลงชื่อ: motion(root, { id, listed }) หลังวาดรายชื่อ — onNew(row) เรียกครั้งเดียวตอนเพิ่งขึ้นชื่อ */
export function createRowMotion(onNew) {
  const stage = createStage();
  return (root, now) => {
    const mine = () => root.querySelector('.roster-row.me');
    stage.draw(now, (was, next, play) => {
      if (!next.listed) stage.live.delete('row');
      if (!justListed(was, next)) return;
      play('row', GLOW, (at) => glow(mine(), at));
      if (mine()) onNew?.(mine());
    });
  };
}

// ---------- กล่อง / แถวพับ / เมนูล่าง / เปลี่ยนหน้า ----------

/** กล่องสกอร์บนมือถือเป็นแผ่นติดขอบล่าง (ตรงกับ @media ใน app.css) */
const isSheet = (dialog) => dialog.classList.contains('score-dialog') && matchMedia('(max-width: 640px)').matches;

/** ส่วนที่เลื่อนขึ้น/ลง: มีภาพเต็มจอข้างหลัง (js/views/end-pic.js) = เลื่อนเฉพาะแผ่น ภาพจางเอง */
const sheetParts = (dialog) => {
  const pic = dialog.querySelector('.end-pic');
  return { pic, sheet: pic ? pic.nextElementSibling : dialog };
};

/** เปิด <dialog>; onClose เรียกทันทีที่ปิด (ไม่รอภาพจางจบ). ปิดด้วย closeModal(dialog) เท่านั้น */
export function openModal(dialog, onClose = null) {
  // Esc / ปุ่มย้อนกลับของ Android
  dialog.addEventListener('cancel', (e) => { if (e.target === dialog) { e.preventDefault(); closeModal(dialog); } });
  dialog.addEventListener('close', () => {
    if (!dialog.classList.contains('dialog-out')) dialog.remove();   // เบราว์เซอร์ปิดเอง
    onClose?.();
  });
  document.body.append(dialog);
  dialog.showModal();
  if (calm()) fadeIn(dialog, 160);
  else if (isSheet(dialog)) {
    const { pic, sheet } = sheetParts(dialog);
    anim(sheet, [{ transform: 'translateY(100%)' }, { transform: 'none' }], 340);
    if (pic) fadeIn(pic, 240);
  }
  else anim(dialog, [{ opacity: 0, transform: 'translateY(24px) scale(0.97)' }, { opacity: 1, transform: 'none' }], 240);
}

/** ปิดจริงทันที (หน้าข้างหลังกดได้เลย) แล้วค่อยเล่นภาพกล่องออก */
export function closeModal(dialog) {
  if (!dialog.open) return;
  const sheet = isSheet(dialog);
  const top = dialog.scrollTop;
  dialog.close();
  const scrim = h('div', { class: 'dialog-scrim', 'aria-hidden': 'true' });
  dialog.before(scrim);
  dialog.classList.add('dialog-out');
  dialog.inert = true;
  dialog.scrollTop = top;
  const out = { easing: 'ease-in' };
  leave(scrim, [{ opacity: 1 }, { opacity: 0 }], 170, 0, out);
  const { pic, sheet: part } = sheetParts(dialog);
  if (pic && sheet && !calm()) {
    anim(part, [{ transform: 'none' }, { transform: 'translateY(100%)' }], 170, { ...out, fill: 'both' });
    anim(pic, [{ opacity: 1 }, { opacity: 0 }], 170, { ...out, fill: 'both' });
    leave(dialog, [{ opacity: 1 }, { opacity: 1 }], 170);   // ลบเมื่อสองส่วนข้างในออกจบ
    return;
  }
  leave(dialog, calm() ? [{ opacity: 1 }, { opacity: 0 }]
    : sheet ? [{ transform: 'none' }, { transform: 'translateY(100%)' }]
    : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(12px)' }], 170, 0, out);
}

/** แถวพับ <details> ทุกตัวในแอป: แตะหัวแถวแล้วความสูงค่อย ๆ เปลี่ยน */
export function startFolds() {
  const running = new WeakMap();
  const stop = (d) => { running.get(d)?.cancel(); running.delete(d); };
  const slide = (d, from, to, ms, easing, done) => {
    const a = anim(d, [{ height: `${from}px` }, { height: `${to}px` }], ms, { easing, fill: 'both' });
    running.set(d, a);
    a.finished.then(() => { done?.(); d.classList.remove('folding', 'closing'); stop(d); }).catch(() => {});
  };
  document.addEventListener('click', (e) => {
    const summary = e.target.closest?.('summary');
    const d = summary?.parentElement;
    if (d?.tagName !== 'DETAILS' || e.defaultPrevented || e.target.closest('a, button, input, select, textarea')) return;
    if (calm()) {
      if (!d.open) requestAnimationFrame(() => [...d.children].forEach((k) => k !== summary && fadeIn(k, 160)));
      return;
    }
    const from = d.getBoundingClientRect().height;
    d.classList.add('folding');
    if (d.open && !d.classList.contains('closing')) {
      e.preventDefault();   // ปิดจริงตอนความสูงลดจบ
      stop(d);
      d.classList.add('closing');
      const css = getComputedStyle(d);
      const edge = ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth'].reduce((t, k) => t + parseFloat(css[k]), 0);
      slide(d, from, summary.offsetHeight + edge, 170, 'ease-in', () => { d.open = false; });
    } else if (d.open) {     // กดซ้ำตอนกำลังปิด → เปิดกลับ
      e.preventDefault();
      stop(d);
      d.classList.remove('closing');
      slide(d, from, d.offsetHeight, 260, OUT);
    } else {
      // ล็อกความสูงเดิมไว้จนกว่า toggle จะมา: บางแถวเพิ่งสร้างเนื้อหาตอนนั้น (ตัวฟังของแถวทำงานก่อนตัวนี้)
      d.style.height = `${from}px`;
      d.addEventListener('toggle', () => {
        d.style.height = '';
        if (d.open && !running.has(d)) slide(d, from, d.offsetHeight, 260, OUT);
      }, { once: true });
    }
  });
}

/** เมนูล่าง: วาดใหม่ด้วย draw() แล้วให้เม็ดเขียวเลื่อนจากแท็บเดิมไปแท็บใหม่ */
export function slidePill(bar, draw) {
  const spot = (sel) => { const r = bar.querySelector(sel)?.getBoundingClientRect(); return r?.width ? r : null; };
  const from = spot('.tab-pill') || spot('.tab.on .ico');
  draw();
  bar.classList.remove('sliding');
  const to = spot('.tab.on .ico');
  if (!from || !to || Math.abs(from.left - to.left) < 1) return;
  if (calm()) return;
  const box = bar.getBoundingClientRect();
  const pill = h('span', { class: 'tab-pill', 'aria-hidden': 'true', style: `left:${to.left - box.left}px; top:${to.top - box.top}px` });
  bar.prepend(pill);
  bar.classList.add('sliding');
  anim(pill, [{ transform: `translateX(${from.left - to.left}px)` }, { transform: 'none' }], 300).finished
    .then(() => { if (pill.isConnected) { pill.remove(); bar.classList.remove('sliding'); } }).catch(() => {});
}

/** เปลี่ยนหน้า: เนื้อหาจางเข้าสั้น ๆ */
export function pageIn(outlet) {
  outlet.getAnimations().forEach((a) => a.cancel());
  fadeIn(outlet, 180);
}

// ---------- หน้าคิวสด ----------

/**
 * ใช้คู่กันรอบการวาด: const pos = motion.before(); render(...); motion.after(pos, courts)
 * courts = Map(court → gameId) หรือ null ถ้าข้อมูลยังมาไม่ครบ
 * element ที่เลื่อนที่ได้ต้องมี data-flip (แถวในคิวขึ้นต้นด้วย "q-", อยู่ใน #queue-list)
 */
export function createQueueMotion(root) {
  const stage = createStage();
  const { live } = stage;
  const offset = (el) => el.getBoundingClientRect().top - el.parentElement.getBoundingClientRect().top;
  const items = () => root.querySelectorAll('[data-flip]');

  function before() {
    const pos = new Map();
    for (const el of items()) pos.set(el.dataset.flip, { el, top: offset(el) });
    return pos;
  }

  function moveRows(pos, play) {
    const here = new Set();
    const moves = [];
    for (const el of items()) {
      const key = el.dataset.flip;
      here.add(key);
      live.delete(`out-${key}`);
      const old = pos.get(key);
      if (!old) {
        if (key.startsWith('q-')) play(`in-${key}`, 300, (at) => { const row = [...items()].find((x) => x.dataset.flip === key); if (row) fadeIn(row, 240, at, 60); });
      } else if (!calm()) {
        const dy = old.top - offset(el);
        if (Math.abs(dy) > 1) moves.push([el, dy]);
      }
    }
    moves.forEach(([el, dy]) => anim(el, [{ transform: `translateY(${dy}px)` }, { transform: 'none' }], 360));
    for (const [key, { el, top }] of pos) {
      if (here.has(key) || !key.startsWith('q-')) continue;
      live.delete(`in-${key}`);
      el.removeAttribute('data-flip');
      el.setAttribute('aria-hidden', 'true');
      el.classList.add('row-out');
      el.style.top = `${top}px`;
      play(`out-${key}`, 180, (at) => {
        const list = root.querySelector('#queue-list');
        if (!list) return;
        list.append(el);
        leave(el, calm() ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(-24px)' }], 180, at);
      });
    }
  }

  const after = (pos, courts) => stage.draw(courts, (was, now, play) => {
    moveRows(pos, play);
    for (const [court, kind] of courtChanges(was, now)) {
      const find = () => root.querySelector(`[data-court="${court}"]`);
      if (kind === 'start') play(`court-${court}`, 1300, (at) => courtIn(find(), at));
      else play(`court-${court}`, 240, (at) => { const f = find()?.querySelector('.court-field, .scene-free'); if (f) fadeIn(f, 240, at); });
    }
  });

  return { before, after };
}
