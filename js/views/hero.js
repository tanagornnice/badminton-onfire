// ภาพสนามหลังพื้นเขียวหัวหน้า (.band) — ภาพไม่มา = พื้นเขียวเดิม ความสูงเท่ากัน ปุ่มข้างล่างจึงไม่กระโดด
import { h } from '../dom.js';
import { anim } from '../motion.js';
import { art, artUrl } from '../art.js';

/** หน้า → ชื่อภาพ */
export const HEROES = { sign: 'bench', home: 'bench', bill: 'low' };

/** ใส่ภาพของหน้า kind ให้ band แล้วคืน band ตัวเดิม (หน้าวาดใหม่บ่อย: ภาพที่พร้อมแล้วขึ้นทันที ไม่จางซ้ำ) */
export function hero(kind, band) {
  const name = HEROES[kind];
  const show = () => {
    const pic = h('div', { class: 'hero-pic', 'aria-hidden': 'true' });
    pic.style.backgroundImage = `url("${artUrl(name)}")`;
    band.prepend(pic);
    band.classList.add('hero-on');
    return pic;
  };
  band.classList.add('hero', `hero-${kind}`);
  if (art.ready([name])) show();
  else art.load([name]).then((ok) => { if (ok && band.isConnected) anim(show(), [{ opacity: 0 }, { opacity: 1 }], 240); });
  return band;
}
