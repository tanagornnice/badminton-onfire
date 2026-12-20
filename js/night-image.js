// วาดการ์ดไฮไลต์ของคืนจาก nightFacts (js/highlights.js; โครงรูปอยู่ที่ card-canvas.js)
import { formatThaiDate } from './line-text.js';
import { token } from './colors.js';
import { pngOf } from './save-image.js';
import { W, PAD, FOOT, font, fit, rule, startCard } from './card-canvas.js';

const MAX_LINES = 2;   // ได้ร่วมกันหลายคน/หลายคู่: ขึ้นกี่บรรทัด
const LABEL = 34, NAME = 50, SMALL = 38, LINE = 1.42;
const GROW = 1.6;     // คืนที่มีช่องน้อย: ขยายตัวหนังสือได้ถึงกี่เท่า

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

/** k = ขยายกี่เท่า */
function block(c, b, y, height, k) {
  // ขวา: ตัวใหญ่ (สกอร์ 2 เซ็ต = 2 บรรทัด) + คำอธิบาย
  const bigPx = (b.right.length > 1 ? 60 : 76) * k;
  c.font = font(800, bigPx);
  const rightW = Math.max(0, ...b.right.map((t) => c.measureText(t).width));
  const tall = b.right.length * bigPx * 1.05 + (b.sub ? 46 * k : 0);
  let ry = y + (height - tall) / 2 + bigPx * 0.82;
  c.textAlign = 'right'; c.fillStyle = token('--court');
  for (const t of b.right) { c.fillText(t, W - PAD, ry); ry += bigPx * 1.05; }
  if (b.sub) { c.fillStyle = token('--muted'); c.font = font(500, LABEL * k); c.fillText(b.sub, W - PAD, ry - bigPx * 1.05 + 50 * k); }

  const maxW = W - PAD * 2 - (rightW ? rightW + 40 : 0);
  let at = y + (height - heightOf(b) * k) / 2 + LABEL * k;
  c.textAlign = 'left';
  c.fillStyle = token('--muted'); c.font = font(500, LABEL * k); c.fillText(b.label, PAD, at);
  let shrink = 1;   // บรรทัดบนต้องย่อ → บรรทัดรองย่อตาม ไม่ให้ใหญ่กว่า
  for (const l of b.lines) {
    at += l.px * LINE * k;
    c.fillStyle = l.soft ? token('--muted') : token('--text');
    const px = l.px * k * shrink;
    shrink *= fit(c, l.text, PAD, at, maxW, l.weight, px, Math.min(px, l.px * 0.7)) / px;
  }
}

/** ข้อความแทนรูป (อ่านออกเสียง) */
export const nightAlt = (facts) => [`ไฮไลต์ของคืน ${formatThaiDate(facts.date)}`,
  ...blocksOf(facts).map((b) => `${b.label}: ${[...b.lines.map((l) => l.text), ...b.right].join(' ')}`)].join('\n');

/** @returns {Promise<{blob:Blob, url:string, name:string}>} */
export async function drawNightImage(facts) {
  const { canvas, c, sheet } = await startCard({
    groupName: facts.groupName, title: 'ไฮไลต์ของคืน', big: formatThaiDate(facts.date), compact: true,
    stats: [[facts.games, 'เกม'], [facts.people, 'คน']],
  });
  const blocks = blocksOf(facts);
  const room = FOOT - sheet - 20;
  const natural = blocks.reduce((t, b) => t + heightOf(b), 0);
  const k = Math.max(1, Math.min(GROW, (room * 0.8) / natural));
  const spare = (room - natural * k) / blocks.length;
  let y = sheet + 10;
  blocks.forEach((b, i) => {
    const height = heightOf(b) * k + spare;
    if (i) rule(c, y);
    block(c, b, y, height, k);
    y += height;
  });
  return pngOf(canvas, `tobgan-${facts.date}.png`);
}
