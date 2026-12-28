// ภาพสนามหลังพื้นเขียวหัวหน้า (.band) — ภาพไม่มา = พื้นเขียวเดิม ความสูงเท่ากัน ปุ่มข้างล่างจึงไม่กระโดด
import { h } from '../dom.js';
import { anim } from '../motion.js';
import { art, artUrl } from '../art.js';
import { podiumArt } from '../figure.js';

/** หน้า → ภาพฉากหลัง */
export const HEROES = { sign: 'bench', home: 'bench', bill: 'low', stats: 'pod', me: 'me' };

// ฉากที่มีคนยืน: พิกัดในภาพต้นฉบับ (คนตัดมาจากฉากเดียวกัน วางกลับที่เดิม) — views = ส่วนที่เห็นบนมือถือ / iPad
const SCENES = {
  stats: {
    bg: [140, 272, 1567, 988],
    fit: 'xMaxYMax slice',
    views: { phone: [421, 272, 1140, 988], wide: [140, 516, 1567, 722] },
  },
  me: { bg: [0, 0, 1800, 840], fit: 'xMaxYMin slice', views: { any: [0, 0, 1800, 840] } },
};
const BOXES = { me: [1241, 190, 396, 650], 'pod-1': [784, 606, 1033, 855], 'pod-2': [676, 820, 635, 489], 'pod-3': [1286, 820, 643, 492] };
const BADGE_X = { 1: 1300, 2: 1090, 3: 1505 };
const BADGE_Y = 1161;

function svg(tag, props, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, v);
  el.append(...children);
  return el;
}
const image = (name, [x, y, width, height]) => svg('image', { href: artUrl(name), x, y, width, height, preserveAspectRatio: 'none' });

function badge({ place, me }, r) {
  const at = { x: BADGE_X[place], y: BADGE_Y };
  return svg('g', { class: `hero-place${me ? ' me' : ''}` },
    svg('circle', { cx: at.x, cy: at.y, r }),
    svg('text', { ...at, dy: '0.35em', 'text-anchor': 'middle', 'font-size': r * 1.25 }, String(place)));
}

function picture(kind, people) {
  const pic = h('div', { class: 'hero-pic', 'aria-hidden': 'true' });
  const scene = SCENES[kind];
  if (!scene) {
    pic.style.backgroundImage = `url("${artUrl(HEROES[kind])}")`;
    return pic;
  }
  for (const [view, box] of Object.entries(scene.views)) {
    const layer = (cls, ...kids) => svg('svg', { class: `hero-${view} ${cls}`, viewBox: box.join(' '), preserveAspectRatio: scene.fit }, ...kids);
    pic.append(
      layer('', image(HEROES[kind], scene.bg),
        // อันดับ 1 อยู่หน้าสุด
        svg('g', { class: 'hero-people' }, ...[...people].reverse().map((p) => image(p.art, BOXES[p.art.replace(/-[fm]-\w$/, '')])))),
      // เลขอันดับอยู่เหนือเงา
      layer('hero-marks', svg('g', { class: 'hero-people' }, ...people.filter((p) => p.place).map((p) => badge(p, view === 'phone' ? 38 : 27)))));
  }
  return pic;
}

/** ผลจาก podium() → คนที่ส่งให้ hero('stats', …) */
export const podiumPeople = (list) => list.map((p) => ({ ...p, art: podiumArt(p) }));

let last = { key: null, pic: null };   // หน้าวาดใหม่บ่อย: ใช้ภาพชิ้นเดิม ไม่สร้างใหม่ให้กะพริบ

/**
 * ใส่ภาพของหน้า kind ให้ band แล้วคืน band ตัวเดิม
 * @param {Array<{art:string, place?:number, me?:boolean}>} people คนในฉาก; ภาพคนมาไม่ครบ = เห็นแต่ฉาก
 */
export function hero(kind, band, people = []) {
  const bg = HEROES[kind];
  const names = [bg, ...people.map((p) => p.art)];
  const put = (list, fade) => {
    const key = [kind, ...list.map((p) => p.art)].join();
    const had = band.querySelector('.hero-pic');
    if (last.key !== key) last = { key, pic: picture(kind, list) };
    if (had !== last.pic) had?.remove();
    band.prepend(last.pic);
    band.classList.add('hero-on');
    if (!fade) return;
    for (const el of had ? last.pic.querySelectorAll('.hero-people') : [last.pic]) anim(el, [{ opacity: 0 }, { opacity: 1 }], 240);
  };
  band.classList.add('hero', `hero-${kind}`);
  if (art.ready(names)) put(people);
  else {
    if (art.ready([bg])) put([]);
    art.load(names).then((ok) => {
      if (!band.isConnected) return;
      if (ok) put(people, true);
      else if (art.ready([bg]) && !band.querySelector('.hero-pic')) put([], true);
    });
  }
  return band;
}
