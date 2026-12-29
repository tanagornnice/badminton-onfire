// วาดการ์ดไฮไลต์ของคืนจาก nightFacts (js/highlights.js; โครงรูปอยู่ที่ card-canvas.js)
import { formatThaiDate } from './line-text.js';
import { token } from './colors.js';
import { pngOf } from './save-image.js';
import { starArt } from './figure.js';
import { W, PAD, FOOT, font, fit, numbers, nameTag, onPic, rule, shadeLeft, startCard } from './card-canvas.js';

const MAX_LINES = 2;   // ได้ร่วมกันหลายคน/หลายคู่: ขึ้นกี่บรรทัด
const LABEL = 34, NAME = 50, SMALL = 38, LINE = 1.42;
const GROW = 1.5;     // คืนที่มีช่องน้อย: ขยายตัวหนังสือได้ถึงกี่เท่า
const FILL = 0.78;    // ตัวหนังสือกินที่ของช่องได้เท่านี้ ที่เหลือเป็นช่องไฟ
const SHEET = [720, 1160];   // ขอบล่างของภาพ: ช่องเยอะ–ไม่มีช่องเลย

/** ชื่อร่วมกัน → บรรทัด ๆ ละ 1 รายการ, เกิน = "และอีก n …" */
function lines(list, unit) {
  const shown = list.slice(0, list.length > MAX_LINES ? MAX_LINES - 1 : MAX_LINES).map((text) => ({ text, px: NAME, weight: 800 }));
  const more = list.length - shown.length;
  return more ? [...shown, { text: `และอีก ${more} ${unit}`, px: SMALL, weight: 500, soft: true }] : shown;
}

/** ช่องต่าง ๆ: { label, lines, right:[ตัวใหญ่…], sub } */
export function blocksOf({ star, pair, close, revenged }) {
  const rest = [star.draws ? `เสมอ ${star.draws}` : null, star.losses ? `แพ้ ${star.losses}` : null].filter(Boolean).join(' · ');
  return [
    { label: 'ตัวเด็ดของคืน', lines: lines(star.names, 'คน'), right: star.wins ? [`ชนะ ${star.wins}`] : [`เสมอ ${star.draws}`], sub: star.wins ? rest || 'ไม่แพ้ใครเลย' : '' },
    pair ? { label: 'คู่มาแรง', lines: lines(pair.pairs.map((p) => p.join(' + ')), 'คู่'), right: [`ชนะ ${pair.wins}`], sub: pair.pairs.length === 1 ? `จาก ${pair.games} เกม` : 'ด้วยกัน' } : null,
    close ? {
      label: 'เกมสูสีที่สุด', right: close.sets, sub: '',
      lines: [{ text: close.teams[0].join(' + '), px: NAME, weight: 800 }, { text: `${close.title === 'เสมอ' ? 'เสมอ' : 'ชนะ'} ${close.teams[1].join(' + ')}`, px: SMALL, weight: 500 }],
    } : null,
    revenged ? { label: 'ล้างตาสำเร็จ', lines: [{ text: revenged.join(', '), px: NAME, weight: 800 }], right: [], sub: '' } : null,
  ].filter(Boolean);
}

const heightOf = (b) => LABEL * LINE + b.lines.reduce((t, l) => t + l.px * LINE, 0);

/** ตัวเด็ดอยู่บนภาพ ช่องที่เหลืออยู่ข้างล่าง — มีน้อย = ภาพสูงขึ้นแทนการเหลือที่ว่าง; k = ขยายกี่เท่า */
export function nightLayout(facts) {
  const blocks = blocksOf(facts).slice(1);
  const natural = blocks.map(heightOf);
  const total = natural.reduce((t, x) => t + x, 0);
  const sheet = Math.round(Math.min(SHEET[1], Math.max(SHEET[0], FOOT - 16 - (total * GROW) / FILL)));
  const room = FOOT - sheet - 16;
  const k = Math.min(GROW, Math.max(1, (room * FILL) / total));
  return { blocks, sheet, k, heights: natural.map((x) => x * k + (room - total * k) / blocks.length) };
}

function block(c, b, y, height, k) {
  // ขวา: ตัวใหญ่ (สกอร์ 2 เซ็ต = 2 บรรทัด) + คำอธิบาย
  const bigPx = (b.right.length > 1 ? 58 : 72) * k;
  c.font = font(800, bigPx);
  const rightW = Math.max(0, ...b.right.map((t) => c.measureText(t).width));
  const tall = b.right.length * bigPx * 1.05 + (b.sub ? 46 * k : 0);
  let ry = y + (height - tall) / 2 + bigPx * 0.82;
  c.textAlign = 'right'; c.fillStyle = token('--gold');
  for (const t of b.right) { c.fillText(t, W - PAD, ry); ry += bigPx * 1.05; }
  if (b.sub) { c.fillStyle = token('--on-court'); c.font = font(500, LABEL * k); c.fillText(b.sub, W - PAD, ry - bigPx * 1.05 + 50 * k); }

  const maxW = W - PAD * 2 - (rightW ? rightW + 40 : 0);
  let at = y + (height - heightOf(b) * k) / 2 + LABEL * k;
  c.textAlign = 'left';
  c.fillStyle = token('--on-court'); c.font = font(500, LABEL * k); c.fillText(b.label, PAD, at);
  let shrink = 1;   // บรรทัดบนต้องย่อ → บรรทัดรองย่อตาม ไม่ให้ใหญ่กว่า
  for (const l of b.lines) {
    at += l.px * LINE * k;
    c.fillStyle = l.soft ? token('--on-court') : token('--on-dark');
    const px = l.px * k * shrink;
    shrink *= fit(c, l.text, PAD, at, maxW, l.weight, px, Math.min(px, l.px * 0.7)) / px;
  }
}

/** ชื่อตัวเด็ดบนภาพ ไม่เกิน 2 บรรทัด */
export const starLines = (names) => lines(names, 'คน').map((l) => l.text);

const PERSON = [359, 766];   // ภาพคน (px ต้นฉบับ)
const HALL = [1800, 840];

/** ฉากหลัง + ตัวเด็ด 1–2 คน (คนแรกอยู่หน้า) ตัดขอบล่างที่ end */
function people(c, [hall, ...cast], end) {
  const k = end / HALL[1];
  c.drawImage(hall, W - HALL[0] * k + 90, 0, HALL[0] * k, end);
  shadeLeft(c, 0.5, 0.78);
  const put = (img, right, s) => c.drawImage(img, right - PERSON[0] * s, end - PERSON[1] * s, PERSON[0] * s, PERSON[1] * s);
  const grow = Math.min(1.2, end / 780);
  if (cast.length === 1) put(cast[0], 1020, 0.89 * grow);
  else { put(cast[1], 814, 0.72); put(cast[0], 1051, 0.86); }
}

/** ข้อความแทนรูป (อ่านออกเสียง) */
export const nightAlt = (facts) => [`ไฮไลต์ของคืน ${formatThaiDate(facts.date)}`,
  ...blocksOf(facts).map((b) => `${b.label}: ${[...b.lines.map((l) => l.text), ...b.right].join(' ')}`)].join('\n');

/**
 * @param {Map<string, object>|null} members ใช้เลือกตัวหญิง/ชาย; null = โหลดไม่ได้ ไม่รู้ว่าใครเลือกอะไร → ไม่วาดคน
 * @returns {Promise<{blob:Blob, url:string, name:string}>}
 */
export async function drawNightImage(facts, members) {
  const { star } = facts;
  const { blocks, sheet, k, heights } = nightLayout(facts);
  const cast = members ? starArt(star.ids, members) : [];
  const { canvas, c, real } = await startCard({
    groupName: facts.groupName, brandW: 620, sheet, pics: ['me', ...cast], scene: (c, pics) => people(c, pics, sheet + 60),
  });
  if (real && cast.length > 1) [916, 700].forEach((x, i) => nameTag(c, star.names[i], x, sheet - 74, 34, 208));

  onPic(c, 'ไฮไลต์ของคืน', PAD, 232, { color: '--on-court' });
  onPic(c, formatThaiDate(facts.date), PAD, 324, { weight: 800, px: 92, maxW: 560 });
  numbers(c, [[facts.games, 'เกม'], [facts.people, 'คน']], 398, 54);

  const names = starLines(star.names), one = names.length === 1;
  onPic(c, 'ตัวเด็ดของคืน', PAD, sheet - 230, { color: '--gold', weight: 700 });
  names.forEach((n, i) => onPic(c, n, PAD, sheet - (one ? 148 : 168 - i * 62), { weight: 800, px: one ? 78 : 50, maxW: one ? 580 : 440 }));
  const [main] = blocksOf(facts);
  const base = sheet - (one ? 76 : 44);
  onPic(c, main.right[0], PAD, base, { color: '--gold', weight: 700, px: 44 });
  if (main.sub) onPic(c, main.sub, PAD + c.measureText(main.right[0]).width + 24, base);

  let y = sheet + 6;
  blocks.forEach((b, i) => { rule(c, y); block(c, b, y, heights[i], k); y += heights[i]; });
  return pngOf(canvas, `tobgan-${facts.date}.png`);
}
