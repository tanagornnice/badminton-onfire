// หัวข้อ "เหรียญ" ในหน้าโปรไฟล์ — ได้แล้วขึ้นก่อน ตามด้วย 2 อันที่ใกล้ได้ที่สุด ที่เหลือพับไว้
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { foldRow } from './page.js';
import { thaiDateYear } from '../line-text.js';

const NEAR = 2;   // เหรียญที่ยังไม่ได้ แสดงเลยกี่อัน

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
      h('p', { class: 'muted' }, `รอแอดมินอัปเดตข้อมูล ${waiting} รอบ (หน้าจัดการก๊วน → อัปเดตเหรียญและสถิติย้อนหลัง)`)];
  }
  const got = badges.filter((b) => b.level);
  const far = (b) => (b.next ? b.now / b.next : 0);
  const locked = badges.filter((b) => !b.level).sort((x, y) => far(y) - far(x));
  const near = locked.slice(0, NEAR), rest = locked.slice(NEAR);
  const rows = (list) => h('ul', { class: 'badges' }, list.map((b) => badgeRow(b, (id) => names.get(id) || id)));
  return [
    h('div', { class: 'row between' }, h('h2', {}, 'เหรียญ'), got.length ? h('span', { class: 'muted small' }, `ได้แล้ว ${got.length} จาก ${badges.length}`) : null),
    got.length ? rows(got) : null,
    near.length ? [h('h3', { class: 'badge-next' }, near.some((b) => b.now) ? 'ใกล้ที่สุด' : 'เริ่มสะสม'), rows(near)] : null,
    rest.length ? h('ul', { class: 'list link-list' }, foldRow('medal', `ดูเหรียญที่เหลือ ${rest.length} อัน`, null, rows(rest))) : null,
    h('p', { class: 'legend' }, 'นับเฉพาะรอบที่ปิดแล้ว'),
  ];
}
