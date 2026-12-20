// โครงรูปที่ส่งต่อได้ 1080×1350 (แนวตั้ง) ใช้ร่วมกัน: สรุปประจำเดือน, ไฮไลต์ของคืน
// ไม่มีค่าใช้จ่ายในรูป เพราะรูปส่งต่อออกนอกกลุ่มง่าย
import { h } from './dom.js';
import { token } from './colors.js';

export const W = 1080, H = 1350, PAD = 72, FOOT = H - 90;
export const font = (weight, px) => `${weight} ${px}px K2D, sans-serif`;

const loadLogo = () => new Promise((resolve) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => resolve(null);   // ไม่มีโลโก้ก็ยังได้รูป
  img.src = 'icons/icon-192.png';
});

/** ตัวหนังสือบรรทัดเดียว: ย่อได้ถึง min (ปกติ 70%) แล้วค่อยตัดด้วย … (ตัดทั้งตัวอักษรรวมสระ/วรรณยุกต์) → ขนาดที่ใช้จริง */
export function fit(c, text, x, y, maxW, weight, px, min = px * 0.7) {
  let size = px;
  c.font = font(weight, size);
  while (c.measureText(text).width > maxW && size > min) { size -= 2; c.font = font(weight, size); }
  let shown = text;
  if (c.measureText(shown).width > maxW) {
    const parts = typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter('th').segment(text)].map((s) => s.segment) : [...text];
    while (parts.length > 1 && c.measureText(`${parts.join('')}…`).width > maxW) parts.pop();
    shown = `${parts.join('')}…`;
  }
  c.fillText(shown, x, y);
  return size;
}

/** เส้นคอร์ทจาง ๆ บนพื้นเขียว */
function court(c) {
  c.strokeStyle = token('--court-line');
  c.globalAlpha = 0.14;
  c.lineWidth = 6;
  c.strokeRect(40, 40, W - 80, H);
  c.beginPath();
  c.moveTo(W - 112, 40); c.lineTo(W - 112, H);
  c.moveTo(40, 412); c.lineTo(W - 40, 412);
  c.moveTo(W / 2, 196); c.lineTo(W / 2, 40);
  c.stroke();
  c.globalAlpha = 1;
}

/**
 * พื้นเขียว + หัว (โลโก้ ชื่อก๊วน หัวข้อ ตัวใหญ่ ตัวเลข) + แผ่นขาว + แถบส้มล่าง — เนื้อหาวาดต่อบนแผ่นขาวช่วง sheet..FOOT
 * @param {{groupName?:string, title:string, big:string, stats:Array<[number,string]>, compact?:boolean, note?:string}} head
 *   compact = หัวเตี้ยลง เหลือที่ให้แผ่นขาวมากขึ้น
 * @returns {Promise<{canvas, c, sheet:number}>} sheet = แผ่นขาวเริ่มที่ y เท่าไร
 */
export async function startCard({ groupName, title, big, stats, compact = false, note = '' }) {
  const L = compact ? { sheet: 548, title: 240, big: 348, bigPx: 104, base: 474, statPx: 88 }
    : { sheet: 596, title: 256, big: 380, bigPx: 128, base: 524, statPx: 104 };
  const { sheet, base } = L;
  const sample = 'กA1';
  const [logo] = await Promise.all([loadLogo(), ...[500, 700, 800].map((w) => document.fonts.load(font(w, 40), sample))]);
  const canvas = h('canvas');
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d');
  c.textBaseline = 'alphabetic';
  c.fillStyle = token('--court'); c.fillRect(0, 0, W, H);
  court(c);

  // หัว: โลโก้ + ชื่อก๊วน
  if (logo) c.drawImage(logo, PAD, 76, 92, 92);
  const left = logo ? PAD + 116 : PAD;
  c.textAlign = 'left'; c.fillStyle = token('--on-dark');
  fit(c, groupName ? `ก๊วน ${groupName}` : 'ตบกัน', left, 137, W - PAD - left, 700, 46);

  c.fillStyle = token('--on-court'); c.font = font(500, 42); c.fillText(title, PAD, L.title);
  c.fillStyle = token('--on-dark'); c.font = font(800, L.bigPx); c.fillText(big, PAD, L.big);

  // ตัวเลขเรียงต่อกัน เว้นช่วงเท่ากัน — ยาวเกินก็ย่อทั้งแถว
  const shown = stats.filter(([n]) => n > 0).map(([n, unit]) => [n.toLocaleString('en-US'), unit]);
  const rowWidth = (px, draw) => shown.reduce((x, [text, unit], i) => {
    const at = x + (i ? 64 : 0);
    c.font = font(800, px);
    const w = c.measureText(text).width;
    if (draw) { c.fillStyle = token('--on-dark'); c.fillText(text, PAD + at, base); }
    c.font = font(500, 40);
    if (draw) { c.fillStyle = token('--on-court'); c.fillText(unit, PAD + at + w + 14, base); }
    return at + w + 14 + c.measureText(unit).width;
  }, 0);
  let px = L.statPx;
  while (px > 48 && rowWidth(px) > W - PAD * 2) px -= 4;
  rowWidth(px, true);

  // แผ่นขาวล่าง
  c.fillStyle = token('--card');
  c.beginPath(); c.moveTo(0, H); c.lineTo(0, sheet + 56); c.arcTo(0, sheet, 56, sheet, 56);
  c.lineTo(W - 56, sheet); c.arcTo(W, sheet, W, sheet + 56, 56); c.lineTo(W, H); c.closePath(); c.fill();

  // แถบส้ม
  c.fillStyle = token('--me'); c.fillRect(0, FOOT, W, H - FOOT);
  c.fillStyle = token('--me-ink'); c.font = font(700, 38);
  c.textAlign = 'left';
  if (note) c.fillText(note, PAD, FOOT + 58);
  c.textAlign = 'right';
  c.fillText('จดผลด้วยแอป ตบกัน', W - PAD, FOOT + 58);
  return { canvas, c, sheet };
}

/** เส้นคั่นระหว่างแถวบนแผ่นขาว */
export function rule(c, y) { c.fillStyle = token('--line'); c.fillRect(PAD, y, W - PAD * 2, 3); }
