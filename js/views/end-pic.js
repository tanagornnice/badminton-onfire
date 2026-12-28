// ภาพประกอบของกล่องจบเกม: มุมต่ำข้างสนาม ลูกตกลงข้างไม้ — เป็นของเสริม ใช้เมื่อภาพอยู่ในเครื่องแล้วเท่านั้น
// มือถือ = เต็มจอหลังแผ่นล่าง, จอกว้าง = แถบบนของกล่อง (css/app.css .end-pic)
import { h } from '../dom.js';
import { art, artUrl } from '../art.js';
import { anim, calm } from '../motion.js';

export const END_ART = ['low', 'bird'];

/** เรียกตอนอยู่หน้าที่จบเกมได้ เปิดกล่องแล้วภาพจะมาทันที */
export const loadEndPic = () => { if (!art.ready(END_ART)) art.load(END_ART); };

/** null = ภาพยังไม่มา ใช้กล่องธรรมดา */
export function endPic() {
  if (!art.ready(END_ART)) return null;
  const [low, bird] = END_ART.map((name) => `background-image:url("${artUrl(name)}")`);
  const fall = h('div', { class: 'end-bird', style: bird });
  const shade = h('div', { class: 'end-bird-shadow' });
  const el = h('div', { class: 'end-pic', 'aria-hidden': 'true' }, h('div', { class: 'end-view', style: low }, shade, fall));
  return {
    el,
    /** ลูกตกลงมา เด้ง 1 ครั้งแล้วนิ่ง */
    drop() {
      if (calm()) return;
      const opts = { delay: 120, easing: 'linear' };
      anim(fall, [
        { transform: 'translate(-130%, -780%) rotate(-250deg)', easing: 'cubic-bezier(0.45, 0, 0.9, 0.6)' },
        { transform: 'translate(-24%, 8%) rotate(-62deg)', offset: 0.58, easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)' },
        { transform: 'translate(-8%, -67%) rotate(-30deg)', offset: 0.76, easing: 'cubic-bezier(0.5, 0, 0.8, 0.5)' },
        { transform: 'rotate(-8deg)' }], 860, opts);
      anim(shade, [
        { opacity: 0, transform: 'translateX(-60%) scale(0.4)' }, { opacity: 1, transform: 'translateX(-18%) scale(0.9)', offset: 0.58 },
        { opacity: 0.55, transform: 'scale(0.75)', offset: 0.76 }, { opacity: 1, transform: 'none' }], 860, opts);
    },
  };
}
