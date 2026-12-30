// ฉากคอร์ทจริงของหน้าคิวสด: ภาพสนาม + ผู้เล่น 4 คน ตีโต้ 1 แต้ม / ดีใจแล้วเดินออก / เดินเข้าคอร์ท (ตำแหน่ง ท่ามาจาก js/court-math.js)
// หน้าคิววาดใหม่ทุกครั้งที่ข้อมูลเข้า → 1 คอร์ทใช้ฉากเดิมตลอด วาดซ้ำระหว่างตีโต้ต้องไม่เริ่มใหม่
// ภาพเป็นของเสริม: ยังมาไม่ครบ = สนามเส้นแบบเดิมทั้งคอร์ท; เห็นภาพสนามไปแล้วค่อยมีคนใหม่ที่ภาพยังไม่มา = ป้ายชื่อบนสนามจริง
// ไม่มีทางเห็นคนแค่บางคน
// จอข้างสนามใช้ฉากเดียวกันแบบ cover: ซูมเต็มช่องที่สูงต่ำไม่เท่ากัน (ช่องสูงกว่าภาพ = มีผ้าม่านต่อขึ้นไป)
import { h } from './dom.js';
import { anim, calm } from './motion.js';
import { art, artUrl } from './art.js';
import { FRAME, clearHeads, coverFit, enterAt, headAt, kitArt, leaveAt, proj, rallyAt, stillAt, tagSpots } from './court-math.js';
import { NET, SHEETS } from './court-meta.js';
import { isLongName } from './names.js';

export const HALL = ['hall', 'net'];
export const THUMBS = { full: 'thumb', free: 'thumb-free' };
/** จอกว้าง = เห็นทุกคอร์ทพร้อมกัน (ตรงกับ @media ใน css/app.css) */
export const WIDE = '(min-width: 700px)';

// ส่วนของกรอบภาพที่เห็น (px ที่ขนาดจริง): มือถือเต็มกรอบใต้หัวจอ, จอกว้างตัดผนังด้านบนออก
const VIEW = { phone: 384, wide: 322, wideTop: 78, maxZoom: 1.3 };
const SHADOW_COLS = 16;
const SHADOW_ROWS = 8;
const WISH_MS = 8000;             // ภาพมาช้ากว่านี้ = ไม่เล่นย้อนหลัง
const WAIT_MS = 900;              // คู่ใหม่รอภาพชุดผู้เล่นได้นานเท่านี้ ช้ากว่านี้ = ขึ้นชื่อก่อน แล้วคนจางเข้ามายืน
const FADE = [{ opacity: 0 }, { opacity: 1 }];

const pic = (cls, name) => h('div', { class: cls, style: `background-image:url("${artUrl(name)}")` });

/** ผู้เล่น 1 คน: แผ่นภาพรวมทุกท่า เลื่อนให้เห็นทีละเฟรม */
function createFigure({ kit, sheet, shadow }) {
  const k = SHEETS[kit];
  const body = pic('fig-body', sheet);
  const shade = pic('fig-shadow', shadow);
  body.style.backgroundSize = `${k.sheet[0]}px ${k.sheet[1]}px`;
  Object.assign(shade.style, {
    left: `${k.x}px`, top: `${k.y}px`, width: `${k.w}px`, height: `${k.h}px`, backgroundSize: `${k.w * SHADOW_COLS}px ${k.h * SHADOW_ROWS}px`,
  });
  const el = h('div', { class: 'fig' }, shade, body);
  let shown = -1;
  return {
    el,
    paint(frame, at, alpha = 1) {
      el.style.opacity = alpha;
      el.style.transform = `translate(${at.x}px, ${at.y}px) scale(${at.m / k.m})`;
      if (frame === shown) return;
      shown = frame;
      const [x, y, width, height, left, top] = k.cells[frame];
      Object.assign(body.style, {
        left: `${k.x + left}px`, top: `${k.y + top}px`, width: `${width}px`, height: `${height}px`, backgroundPosition: `${-x}px ${-y}px`,
      });
      shade.style.backgroundPosition = `${-(frame % SHADOW_COLS) * k.w}px ${-Math.floor(frame / SHADOW_COLS) * k.h}px`;
    },
  };
}

/**
 * @param {() => void} onReady ภาพที่รออยู่มาแล้ว → หน้าควรวาดใหม่
 * @param {{cover?:boolean}} [opts] cover = จอข้างสนาม: เต็มช่องขนาดไหนก็ได้ หัวคอร์ท (.ct-head ข้างฉาก) ทับอยู่ด้านบน
 */
export function createScene(onReady, { cover = false } = {}) {
  const figs = h('div', { class: 'scene-figs' });
  const net = pic('scene-net', 'net');
  Object.assign(net.style, { left: `${NET[0]}px`, top: `${NET[1]}px`, width: `${NET[2] - NET[0]}px`, height: `${NET[3] - NET[1]}px` });
  const bird = pic('scene-bird', 'bird');
  const birdShade = h('div', { class: 'scene-bird-shadow' });
  const cam = h('div', { class: 'scene-cam', 'aria-hidden': 'true' }, pic('scene-hall', 'hall'), birdShade, figs, net);
  const sky = h('div', { class: 'scene-cam scene-sky', 'aria-hidden': 'true' }, bird);   // ลูกอยู่หน้าป้ายชื่อเสมอ
  const tags = h('div', { class: 'scene-tags' });
  const free = h('div', { class: 'scene-free' });
  const hit = h('button', { class: 'scene-hit', type: 'button', hidden: true, onclick: () => rally() });
  const view = h('div', { class: 'scene-view' }, cover ? pic('scene-curtain', 'pod') : null, cam, tags, sky, free, hit);
  const el = h('div', { class: 'scene' });

  let team = [];        // ผู้เล่นที่วาดอยู่ (ว่าง = ภาพยังไม่ครบ)
  let labels = [];      // [{ el, w, h }] ป้ายชื่อ + ขนาดบนจอ
  let keys = { game: null, kits: '', names: '' };
  let size = null;      // { w, h, k, drop } ของกล่องบนจอ
  let state = stillAt();
  let raf = 0;
  let walk = null;      // 'leave' | 'enter' = กำลังเดินออก/เข้า
  let due = null;       // คู่ใหม่รอภาพชุดผู้เล่นก่อนเดินเข้า: ซ่อนป้ายชื่อไว้ก่อน (Animation) จบแล้ว = เลิกรอ ขึ้นชื่อเลย
  let last = null;      // ข้อมูลล่าสุดที่หน้าคิวส่งมา
  let wish = 0;         // ขอให้ตีโต้ไว้ตอนภาพยังไม่มา
  let gone = false;
  const again = art.ready(HALL);   // เคยเห็นภาพสนามแล้วในการเปิดแอปครั้งนี้ → ขึ้นภาพทันที ไม่กลับไปสนามเส้น
  const waiting = new Set();

  /** พร้อมแล้ว = true; ยัง = เริ่มโหลด แล้วเรียก onReady เมื่อครบ */
  function have(names) {
    if (art.ready(names)) return true;
    const key = names.join();
    if (!waiting.has(key)) {
      waiting.add(key);
      art.load(names).then((ok) => { waiting.delete(key); if (ok && !gone) onReady(); });
    }
    return false;
  }

  function paint(next) {
    state = next;
    const feet = next.people.map((p) => proj([p.x, 0, p.z]));
    team.forEach((f, i) => f.paint(next.people[i].frame, feet[i], next.people[i].alpha));
    if (size && labels.length) {
      const { w, k, drop } = size;
      const rest = next.rest ? next.rest.map(([x, z]) => proj([x, 0, z])) : feet;
      const onScreen = (f) => ({ x: w / 2 + (f.x - FRAME.w / 2) * k, y: drop + f.y * k, m: f.m * k });
      const heads = next.people.slice(0, 2).map((p, i) => headAt(onScreen(feet[i]), p));
      const spots = clearHeads(tagSpots(rest.map(onScreen), labels, size).map((s, i) => ({ x: s.x + (feet[i].x - rest[i].x) * k, y: s.y })), labels, heads);
      labels.forEach((tag, i) => {
        tag.el.style.transform = `translate(${spots[i].x}px, ${spots[i].y}px)`;
        tag.el.style.opacity = next.people[i].alpha ?? 1;
      });
    }
    const b = next.bird;
    bird.hidden = birdShade.hidden = !b;
    if (!b) return;
    const [at, to, ground] = [proj(b.at), proj(b.next), proj([b.at[0], 0, b.at[2]])];
    const turn = Math.atan2(to.y - at.y, to.x - at.x) * 180 / Math.PI - 172.6;   // ภาพลูกหันหัวไปทางซ้าย
    bird.style.transform = `translate(${at.x}px, ${at.y}px) rotate(${turn}deg) scale(${at.m * 0.0065})`;
    birdShade.style.transform = `translate(${ground.x}px, ${ground.y}px) scale(${ground.m / 60})`;
  }

  /** หยุดทุกท่า: ตีโต้/เดินเข้า = กลับไปยืนที่จุดยืน, เดินออก = ออกไปแล้ว */
  function stop() {
    cancelAnimationFrame(raf);
    raf = wish = 0;
    due?.cancel();
    due = null;
    const left = walk === 'leave';
    walk = null;
    el.classList.remove('walking');
    if (left) { set(last); anim(free, FADE, 240); } else paint(stillAt());
  }

  /** เล่นภาพตามเวลาจนจบ */
  function run(at, then = null) {
    cancelAnimationFrame(raf);
    const t0 = performance.now();
    paint(at(0));
    const step = (t) => {
      if (!el.isConnected) return stop();
      paint(at(Math.max(0, t - t0)));
      raf = state.done ? 0 : requestAnimationFrame(step);
      if (state.done) then?.();
    };
    raf = requestAnimationFrame(step);
  }

  function rally() {
    if (calm() || walk) return;   // กำลังเดินเข้า = จะตีเองเมื่อถึงที่
    if (!team.length) { wish = performance.now(); return; }
    run(rallyAt);
  }

  function goWalk(kind, at, then) {
    walk = kind;
    el.classList.add('walking');
    run(at, () => { stop(); then(); });
  }
  /** ตอนนี้มีคนให้ดูเดินออกไหม */
  const canLeave = () => team.length > 0 && view.parentElement === el && view.isConnected && !calm();

  /** ซูมและตำแหน่งของภาพในกล่อง */
  function zoom(w, height) {
    if (cover) return coverFit({ w, h: height, head: parseFloat(el.style.getPropertyValue('--head-end')) || 0 });
    const wide = matchMedia(WIDE).matches;
    const k = wide ? height / VIEW.wide : Math.min(w / FRAME.w, VIEW.maxZoom);
    return { k, drop: wide ? -VIEW.wideTop * k : height - VIEW.phone * k };
  }

  /** วัดกล่องใหม่ (เรียกหลังวางฉากลงหน้าแล้ว) */
  function fit() {
    const w = el.clientWidth;
    const height = el.clientHeight;
    if (!w || !el.isConnected) return;
    const head = cover && el.parentElement.querySelector('.ct-head');
    if (head) el.style.setProperty('--head-end', `${head.offsetTop + head.offsetHeight}px`);
    if (!view.isConnected) return;
    const { k, drop } = zoom(w, height);
    size = { w, h: height, k, drop };
    if (cover) el.style.setProperty('--k', k);   // ตัวหนังสือบนป้ายชื่อโตตามคน
    cam.style.transform = sky.style.transform = `translate(${w / 2}px, ${drop}px) scale(${k})`;
    for (const tag of labels) Object.assign(tag, { w: tag.el.offsetWidth, h: tag.el.offsetHeight });
    paint(state);
  }
  const box = new ResizeObserver(fit);
  box.observe(el);

  /**
   * @param {object} next
   * @param {string} next.court ชื่อคอร์ท
   * @param {boolean} next.known ข้อมูลรอบมาครบแล้ว (ก่อนครบ = ยังไม่บอกว่าคอร์ทว่าง)
   * @param {string|null} next.game id ของเกม (null = คอร์ทว่าง)
   * @param {Array<{name:string, me:boolean, figure:'f'|'m'|null}>} [next.people] ใกล้ 2 ไกล 2; figure null = ยังไม่รู้ รอก่อน
   * @param {string} [next.message] ข้อความบนคอร์ทว่าง
   * @param {() => Element} next.flat สนามเส้นแบบเดิม ใช้ตอนภาพยังมาไม่ครบ
   * @param {ReturnType<import('./court-math.js').courtMove>} [next.move] เกมเพิ่งเปลี่ยน → ท่าที่เล่น
   */
  function set({ move = null, ...next }) {
    const { court, known, game, people = [], message = '', flat } = last = next;
    if (keys.game !== game) {
      if (move?.act === 'leave' && canLeave()) {
        const from = state.people.map((p) => [p.x, p.z]);
        hit.hidden = true;
        goWalk('leave', (t) => leaveAt(t, { side: move.side, from }), onReady);
      } else stop();
    }
    keys.game = game;
    if (walk === 'leave') return;   // คนเก่ายังเดินออกไม่หมด
    const kits = people.length === 4 && people.every((p) => p.figure) ? people.map((p, i) => kitArt({ me: p.me, far: i > 1, figure: p.figure })) : [];
    const kitsReady = kits.length > 0 && have(['bird', ...new Set(kits.flatMap((k) => [k.sheet, k.shadow]))]);
    const hallReady = have(HALL);
    const first = view.parentElement !== el;
    const whole = known && (!people.length || kitsReady);   // เปิดครั้งแรก: ขึ้นภาพจริงเมื่อครบทั้งคอร์ทเท่านั้น
    if (!hallReady || ![0, 4].includes(people.length) || (first && !again && !whole)) { el.replaceChildren(flat()); return; }

    if (first) { el.replaceChildren(view); anim(view, FADE, 240); }
    const kitKey = kitsReady ? kits.map((k) => k.sheet).join() : '';
    if (keys.kits !== kitKey) {
      keys.kits = kitKey;
      team = kitsReady ? kits.map(createFigure) : [];
      figs.replaceChildren(...team.map((f) => f.el));
      if (!team.length) stop();   // ไม่มีคน = ไม่มีลูก
      if (team.length && !first) anim(figs, FADE, 240);
    }
    const nameKey = JSON.stringify(people.map((p) => [p.name, p.me, p.id]));
    if (keys.names !== nameKey) {
      keys.names = nameKey;
      labels = people.map((p) => ({ el: h('span', { class: `scene-tag${p.me ? ' me' : ''}${isLongName(p.name) ? ' long' : ''}`, 'data-who': p.id }, p.name), w: 0, h: 0 }));
      tags.replaceChildren(...labels.map((t) => t.el));
      const say = (list) => list.map((p) => p.name).join(' และ ');
      if (people.length) { tags.setAttribute('role', 'img'); tags.setAttribute('aria-label', `${say(people.slice(0, 2))} พบ ${say(people.slice(2))}`); }
      else { tags.removeAttribute('role'); tags.removeAttribute('aria-label'); }
    }
    free.hidden = Boolean(people.length) || !known;
    free.replaceChildren(h('b', {}, 'ว่าง'), message);
    hit.hidden = !team.length || calm();
    hit.setAttribute('aria-label', `ดูลูกตีโต้ ${court}`);
    paint(state);
    if (move?.act === 'enter' && people.length && !calm()) due = anim(tags, [{ opacity: 0 }, { opacity: 0 }], WAIT_MS);
    if (!team.length) return;
    if (due?.playState === 'running') {
      stop();   // เลิกซ่อนป้ายชื่อ
      goWalk('enter', enterAt, rally);
    } else if (wish) {
      if (performance.now() - wish < WISH_MS) rally();
      wish = 0;
    }
  }

  return {
    el, set, fit, rally, stop, canLeave,
    leaving: () => walk === 'leave',
    /** เห็นภาพสนามจริงอยู่ (ไม่ใช่สนามเส้น) */
    real: () => view.parentElement === el,
    end() { gone = true; box.disconnect(); cancelAnimationFrame(raf); },
  };
}
