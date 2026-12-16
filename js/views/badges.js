// หัวข้อ "เหรียญ" ในหน้าโปรไฟล์ — ได้แล้วขึ้นก่อน ตามด้วยที่กำลังสะสม (พร้อมความคืบหน้า)
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { thaiDateYear } from '../line-text.js';

const HOW = {
  streak: 'ชนะติดกัน',
  perfect: 'ชนะทุกเกมในรอบเดียว 3 เกมขึ้นไป',
  champion: 'แต้มอันดับ 1 ตอนซีซันจบ',
};

/** บรรทัดใต้ชื่อเหรียญ: ได้อะไรแล้ว */
function gotText(b) {
  const on = thaiDateYear(b.date);
  if (b.key === 'perfect') return `${b.now} ครั้ง · ล่าสุด ${on}`;
  if (b.key === 'champion') return b.seasons.join(', ');
  return [HOW[b.key], `${b.goal} ${b.unit}`].filter(Boolean).join(' ') + ` · ${on}`;
}
/** ความคืบหน้าไประดับถัดไป */
function nextText(b, nameOf) {
  const label = b.key === 'streak' ? 'ชนะติดกันสูงสุด ' : b.key === 'pair' ? (b.mate ? `ชนะกับ ${nameOf(b.mate)} ` : 'ชนะกับคู่เดิม ') : b.key === 'wins' ? 'ชนะ ' : 'มาเล่น ';
  return `${label}${b.now}/${b.next} ${b.unit}`;
}

/** ระดับที่ได้: ดาวทึบ = ได้แล้ว, โปร่ง = เหลือ */
const stars = ({ level, levels }) => h('div', { class: 'badge-stars', role: 'img', 'aria-label': `ระดับ ${level} จาก ${levels}` },
  Array.from({ length: levels }, (_, i) => h('span', { class: i < level ? 'on' : '' }, icon('star'))));

const levelText = (b) => (b.levels ? `${b.name} ระดับ ${b.level} จาก ${b.levels}` : b.name);
/** รูปเหรียญที่ได้แล้ว แบบไม่มีข้อความข้าง ๆ (หน้าสถิติ) */
export const badgeImg = (b, cls) => h('img', { class: cls, src: `icons/badges/${b.key}.svg`, alt: `เหรียญ${levelText(b)}` });

function badgeRow(b, nameOf) {
  return h('li', { class: `badge${b.level ? ' got' : ''}` },
    // รูปตกแต่ง (ชื่อ + ได้แล้วหรือยัง มีเป็นตัวหนังสือข้าง ๆ) — ไฟล์ตั้งชื่อตาม key ของเหรียญ
    h('div', { class: 'badge-pic' }, h('img', { class: 'badge-img', src: `icons/badges/${b.key}${b.level ? '.svg' : '-locked.png'}`, alt: '', width: 80, height: 80 }),
      b.level && b.levels ? stars(b) : null),
    h('div', { class: 'grow' },
      h('strong', {}, b.name),
      b.level ? h('span', { class: 'small' }, gotText(b)) : h('span', { class: 'sr-only' }, 'ยังไม่ได้'),
      b.next ? [h('span', { class: 'small muted' }, nextText(b, nameOf)),
        h('span', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: `width:${(b.now / b.next) * 100}%` }))]
        : b.level ? null : h('span', { class: 'small muted' }, HOW[b.key])));
}

/**
 * @param {{badges: Array, names: Map<string,string>, waiting: number}} data waiting = รอบเก่าที่แอดมินยังไม่ได้เตรียมข้อมูล
 */
export function badgesView({ badges, names, waiting }) {
  if (waiting) {
    return [h('h2', {}, 'เหรียญ'),
      h('p', { class: 'muted' }, `รอแอดมินเตรียมข้อมูลรอบเก่า ${waiting} รอบ (หน้าจัดการก๊วน → เตรียมข้อมูลรอบเก่า)`)];
  }
  const got = badges.filter((b) => b.level);
  return [
    h('div', { class: 'row between' }, h('h2', {}, 'เหรียญ'), h('span', { class: 'muted small' }, `ได้แล้ว ${got.length} จาก ${badges.length}`)),
    h('ul', { class: 'badges' }, [...got, ...badges.filter((b) => !b.level)].map((b) => badgeRow(b, (id) => names.get(id) || id))),
    h('p', { class: 'legend' }, 'นับเฉพาะรอบที่ปิดแล้ว'),
  ];
}
