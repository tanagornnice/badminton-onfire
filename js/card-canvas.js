// โครงรูปที่ส่งต่อได้ 1080×1350 (แนวตั้ง) ใช้ร่วมกัน: สรุปประจำเดือน, ไฮไลต์ของคืน
// บน = สนามจริงกับผู้เล่น จางลงเป็นพื้นเข้ม, ล่าง = ข้อมูล
// ไม่มีค่าใช้จ่ายในรูป เพราะรูปส่งต่อออกนอกกลุ่มง่าย และไม่มีเสื้อส้ม เพราะทุกคนเห็นรูปเดียวกัน
import { h } from './dom.js';
import { token } from './colors.js';
import { artUrl } from './art.js';

export const W = 1080, H = 1350, PAD = 72, FOOT = H - 90;
export const font = (weight, px) => `${weight} ${px}px K2D, sans-serif`;
const PIC_WAIT = 8000;   // เน็ตช้า: รอภาพคนได้นานเท่านี้ แล้วทำรูปแบบไม่มีคน

const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error(`โหลดภาพไม่ได้: ${src}`));
  img.src = src;
});
const loadLogo = () => loadImage('icons/icon-192.png').catch(() => null);   // ไม่มีโลโก้ก็ยังได้รูป

/** ภาพฉากและคนครบทุกภาพ หรือ null = ทำรูปแบบไม่มีคน (ไม่มีทางเห็นคนแค่บางคน) */
async function loadPics(names) {
  const late = new Promise((resolve) => { setTimeout(resolve, PIC_WAIT, null); });
  return Promise.race([Promise.all(names.map((n) => loadImage(artUrl(n)))), late]).catch(() => null);
}

/** ข้อความที่พอดี maxW: ย่อได้ถึง min แล้วค่อยตัดด้วย … (ตัดทั้งตัวอักษรรวมสระ/วรรณยุกต์) — ตั้ง c.font ให้ด้วย */
function shape(c, text, maxW, weight, px, min) {
  let size = px;
  c.font = font(weight, size);
  while (c.measureText(text).width > maxW && size > min) { size -= 2; c.font = font(weight, size); }
  let shown = text;
  if (c.measureText(shown).width > maxW) {
    const parts = typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter('th').segment(text)].map((s) => s.segment) : [...text];
    while (parts.length > 1 && c.measureText(`${parts.join('')}…`).width > maxW) parts.pop();
    shown = `${parts.join('')}…`;
  }
  return { shown, size };
}

/** ตัวหนังสือบรรทัดเดียว ไม่เกิน maxW (ย่อได้ถึง min ปกติ 70%) → ขนาดที่ใช้จริง */
export function fit(c, text, x, y, maxW, weight, px, min = px * 0.7) {
  const { shown, size } = shape(c, text, maxW, weight, px, min);
  c.fillText(shown, x, y);
  return size;
}

/** ตัวหนังสือบนภาพ: มีเงารอง อ่านออกแม้พื้นสว่าง → ขนาดที่ใช้จริง */
export function onPic(c, text, x, y, { color = '--on-dark', weight = 500, px = 40, maxW = W - PAD * 2 } = {}) {
  c.shadowColor = token('--shade-text'); c.shadowBlur = 18; c.shadowOffsetY = 2;
  c.textAlign = 'left'; c.fillStyle = token(color);
  const size = fit(c, text, x, y, maxW, weight, px);
  c.shadowColor = 'transparent';
  return size;
}

/** ตัวเลข + หน่วย ต่อกันเป็นแถว (0 = ไม่ขึ้น) */
export function numbers(c, list, y, px) {
  let x = PAD;
  for (const [n, unit] of list) {
    if (!(n > 0)) continue;
    const text = n.toLocaleString('en-US');
    onPic(c, text, x, y, { weight: 800, px }); x += c.measureText(text).width + 12;
    onPic(c, unit, x, y, { color: '--on-court', px: 38 }); x += c.measureText(unit).width + 40;
  }
}

/** ป้ายชื่อใต้คน แบบเดียวกับในสนาม; x = กึ่งกลาง */
export function nameTag(c, text, x, y, px, maxW) {
  const { shown, size } = shape(c, text, maxW - 40, 700, px, px * 0.7);
  const w = c.measureText(shown).width + 40, tall = px * 1.55;
  c.fillStyle = token('--card'); c.beginPath(); c.roundRect(x - w / 2, y, w, tall, 14); c.fill();
  c.textAlign = 'center'; c.fillStyle = token('--court-ink'); c.fillText(shown, x, y + tall / 2 + size * 0.31);
}

function shade(c, [x0, y0, x1, y1], stops) {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([at, color]) => g.addColorStop(at, token(color)));
  c.fillStyle = g; c.fillRect(0, 0, W, H);
}

/** เส้นคอร์ทจาง ๆ ด้านขวาแทนภาพสนาม ไม่ทับตัวหนังสือด้านซ้าย */
function court(c) {
  c.strokeStyle = token('--court-line');
  c.globalAlpha = 0.14;
  c.lineWidth = 6;
  c.strokeRect(720, 40, W - 760, H);
  c.beginPath();
  c.moveTo(W - 112, 40); c.lineTo(W - 112, H);
  c.moveTo(720, 412); c.lineTo(W - 40, 412);
  c.stroke();
  c.globalAlpha = 1;
}

/**
 * ภาพ + หัว (โลโก้ ชื่อก๊วน) + พื้นเข้มตั้งแต่ sheet ลงไป + แถบส้มล่าง — ข้อมูลวาดต่อในช่วง sheet..FOOT
 * @param {{groupName?:string, brandW:number, note?:string, sheet:number, pics:string[], scene:(c, pics:HTMLImageElement[]) => void}} opts
 *   pics = ชื่อภาพที่ต้องมีครบจึงวาด scene, brandW = ที่ของชื่อก๊วนก่อนชนคน
 * @returns {Promise<{canvas, c, real:boolean}>} real = วาดภาพได้ (false = ภาพมาไม่ครบ เป็นเส้นคอร์ทแทน)
 */
export async function startCard({ groupName, brandW, note = '', sheet, pics, scene }) {
  const [logo, images] = await Promise.all([loadLogo(), loadPics(pics), ...[500, 700, 800].map((w) => document.fonts.load(font(w, 40), 'กA1'))]);
  const canvas = h('canvas');
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d');
  c.textBaseline = 'alphabetic';
  c.imageSmoothingQuality = 'high';
  c.fillStyle = token('--night'); c.fillRect(0, 0, W, H);
  if (images) {
    scene(c, images);
    shade(c, [0, sheet - 190, 0, sheet + 20], [[0, '--shade-off'], [0.75, '--shade-hi'], [1, '--night']]);
  } else court(c);
  c.fillStyle = token('--night'); c.fillRect(0, sheet + 20, W, H);

  if (logo) c.drawImage(logo, PAD, 64, 84, 84);
  const left = logo ? 106 : 0;
  onPic(c, groupName ? `ก๊วน ${groupName}` : 'ตบกัน', PAD + left, 121, { weight: 700, px: 44, maxW: brandW - left });

  c.fillStyle = token('--me'); c.fillRect(0, FOOT, W, H - FOOT);
  c.fillStyle = token('--me-ink'); c.font = font(700, 38);
  c.textAlign = 'left';
  if (note) c.fillText(note, PAD, FOOT + 58);
  c.textAlign = 'right';
  c.fillText('จดผลด้วยแอป ตบกัน', W - PAD, FOOT + 58);
  return { canvas, c, real: Boolean(images) };
}

/** เงาทับภาพทางซ้าย ให้อ่านตัวหนังสือออก — เรียกใน scene ก่อนวางคน; ends = มืดเต็ม → กลาง → หมด (สัดส่วนความกว้าง) */
export const shadeLeft = (c, mid, end) => shade(c, [0, 0, W, 0], [[0, '--shade-hi'], [mid, '--shade-mid'], [end, '--shade-off']]);

/** เส้นคั่นระหว่างแถว */
export function rule(c, y) { c.fillStyle = token('--board-line'); c.fillRect(PAD, y, W - PAD * 2, 2); }
