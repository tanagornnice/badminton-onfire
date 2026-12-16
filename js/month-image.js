// วาดรูปสรุปประจำเดือน 1080×1350 (แนวตั้ง) จาก monthFacts — ไม่มีค่าใช้จ่ายในรูป เพราะรูปส่งต่อออกนอกกลุ่มง่าย
import { h } from './dom.js';
import { monthLabel } from './month-summary.js';
import { pngOf } from './save-image.js';

const W = 1080, H = 1350, PAD = 72, SHEET = 596;
const font = (weight, px) => `${weight} ${px}px K2D, sans-serif`;

const loadLogo = () => new Promise((resolve) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => resolve(null);   // ไม่มีโลโก้ก็ยังได้รูป
  img.src = 'icons/icon-192.png';
});

/** ตัวหนังสือบรรทัดเดียว: ย่อได้ถึง 70% แล้วค่อยตัดด้วย … (ตัดทั้งตัวอักษรรวมสระ/วรรณยุกต์) */
function fit(c, text, x, y, maxW, weight, px) {
  let size = px;
  c.font = font(weight, size);
  while (c.measureText(text).width > maxW && size > px * 0.7) { size -= 2; c.font = font(weight, size); }
  let shown = text;
  if (c.measureText(shown).width > maxW) {
    const parts = typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter('th').segment(text)].map((s) => s.segment) : [...text];
    while (parts.length > 1 && c.measureText(`${parts.join('')}…`).width > maxW) parts.pop();
    shown = `${parts.join('')}…`;
  }
  c.fillText(shown, x, y);
}

/** เส้นคอร์ทจาง ๆ บนพื้นเขียว */
function court(c) {
  c.strokeStyle = 'rgba(244,255,248,.14)';
  c.lineWidth = 6;
  c.strokeRect(40, 40, W - 80, H);
  c.beginPath();
  c.moveTo(W - 112, 40); c.lineTo(W - 112, H);
  c.moveTo(40, 412); c.lineTo(W - 40, 412);
  c.moveTo(W / 2, 196); c.lineTo(W / 2, 40);
  c.stroke();
}

/** แถวบนแผ่นขาว: หัวข้อ + ชื่อ (สูงสุด 3) + ตัวเลขใหญ่ขวา */
function award(c, { label, unit, top }, y, height) {
  const names = [...top.names];
  const px = names.length === 1 ? 68 : names.length === 2 ? 52 : 44;
  const step = px * 1.3;
  const total = 30 + names.length * step + (top.more ? 46 : 0) + 12;
  let at = y + (height - total) / 2 + 30;   // เส้นฐานของหัวข้อ
  c.textAlign = 'left';
  c.fillStyle = '#47634f'; c.font = font(500, 34); c.fillText(label, PAD, at);
  c.fillStyle = '#0c2a1a';
  for (const n of names) { at += step; fit(c, n, PAD, at, 640, 700, px); }
  if (top.more) { at += 46; c.fillStyle = '#47634f'; c.font = font(500, 32); c.fillText(`และอีก ${top.more} คน`, PAD, at); }
  c.textAlign = 'right';
  c.fillStyle = '#0b7a41'; c.font = font(800, 132); c.fillText(String(top.value), W - PAD, y + height / 2 + 30);
  c.fillStyle = '#47634f'; c.font = font(500, 34); c.fillText(unit, W - PAD, y + height / 2 + 80);
}

/** @returns {Promise<{blob:Blob, url:string, name:string}>} */
export async function drawMonthImage(facts) {
  const sample = 'กA1';
  const [logo] = await Promise.all([loadLogo(), ...[500, 700, 800].map((w) => document.fonts.load(font(w, 40), sample))]);
  const canvas = h('canvas');
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d');
  c.textBaseline = 'alphabetic';
  c.fillStyle = '#0b7a41'; c.fillRect(0, 0, W, H);
  court(c);

  // หัว: โลโก้ + ชื่อก๊วน
  if (logo) c.drawImage(logo, PAD, 76, 92, 92);
  const left = logo ? PAD + 116 : PAD;
  c.textAlign = 'left'; c.fillStyle = '#fff';
  fit(c, facts.groupName ? `ก๊วน ${facts.groupName}` : 'ตบกัน', left, 137, W - PAD - left, 700, 46);

  c.fillStyle = '#d8f5e4'; c.font = font(500, 42); c.fillText('สรุปประจำเดือน', PAD, 256);
  c.fillStyle = '#fff'; c.font = font(800, 128); c.fillText(monthLabel(facts.month), PAD, 380);

  // ตัวเลขเรียงต่อกัน เว้นช่วงเท่ากัน — ยาวเกินก็ย่อทั้งแถว
  const stats = [[facts.rounds, 'รอบ'], [facts.games, 'เกม'], [facts.people, 'คน']]
    .filter(([n]) => n > 0).map(([n, unit]) => [n.toLocaleString('en-US'), unit]);
  const rowWidth = (px, draw) => stats.reduce((x, [text, unit], i) => {
    const at = x + (i ? 64 : 0);
    c.font = font(800, px);
    const w = c.measureText(text).width;
    if (draw) { c.fillStyle = '#fff'; c.fillText(text, PAD + at, 524); }
    c.font = font(500, 40);
    if (draw) { c.fillStyle = '#d8f5e4'; c.fillText(unit, PAD + at + w + 14, 524); }
    return at + w + 14 + c.measureText(unit).width;
  }, 0);
  let px = 104;
  while (px > 48 && rowWidth(px) > W - PAD * 2) px -= 4;
  rowWidth(px, true);

  // แผ่นขาวล่าง
  c.fillStyle = '#fff';
  c.beginPath(); c.moveTo(0, H); c.lineTo(0, SHEET + 56); c.arcTo(0, SHEET, 56, SHEET, 56);
  c.lineTo(W - 56, SHEET); c.arcTo(W, SHEET, W, SHEET + 56, 56); c.lineTo(W, H); c.closePath(); c.fill();

  const rows = [
    facts.visits ? { label: 'มาบ่อยสุด', unit: 'รอบ', top: facts.visits } : null,
    facts.wins ? { label: 'ชนะเยอะสุด', unit: 'เกม', top: facts.wins } : null,
  ].filter(Boolean);
  const foot = H - 90;
  const height = (foot - SHEET - 20) / Math.max(1, rows.length);
  rows.forEach((r, i) => {
    const y = SHEET + 10 + i * height;
    if (i) { c.fillStyle = '#dbe8df'; c.fillRect(PAD, y, W - PAD * 2, 3); }
    award(c, r, y, height);
  });

  c.fillStyle = '#ff8a1f'; c.fillRect(0, foot, W, H - foot);
  c.fillStyle = '#2a1200'; c.font = font(700, 38);
  c.textAlign = 'left';
  if (facts.shuttles) c.fillText(`ใช้ลูกไป ${facts.shuttles.toLocaleString('en-US')} ลูก`, PAD, foot + 58);
  c.textAlign = 'right';
  c.fillText('จดผลด้วยแอป ตบกัน', W - PAD, foot + 58);
  return pngOf(canvas, `tobgan-${facts.month}.png`);
}
