// วาดรูปสรุปประจำเดือนจาก monthFacts (โครงรูปอยู่ที่ card-canvas.js)
import { monthLabel } from './month-summary.js';
import { token } from './colors.js';
import { pngOf } from './save-image.js';
import { W, PAD, FOOT, font, fit, rule, startCard } from './card-canvas.js';

/** แถวบนแผ่นขาว: หัวข้อ + ชื่อ (สูงสุด 3) + ตัวเลขใหญ่ขวา */
function award(c, { label, unit, top }, y, height) {
  const names = [...top.names];
  const px = names.length === 1 ? 68 : names.length === 2 ? 52 : 44;
  const step = px * 1.3;
  const total = 30 + names.length * step + (top.more ? 46 : 0) + 12;
  let at = y + (height - total) / 2 + 30;   // เส้นฐานของหัวข้อ
  c.textAlign = 'left';
  c.fillStyle = token('--muted'); c.font = font(500, 34); c.fillText(label, PAD, at);
  c.fillStyle = token('--text');
  for (const n of names) { at += step; fit(c, n, PAD, at, 640, 700, px); }
  if (top.more) { at += 46; c.fillStyle = token('--muted'); c.font = font(500, 32); c.fillText(`และอีก ${top.more} คน`, PAD, at); }
  c.textAlign = 'right';
  c.fillStyle = token('--court'); c.font = font(800, 132); c.fillText(String(top.value), W - PAD, y + height / 2 + 30);
  c.fillStyle = token('--muted'); c.font = font(500, 34); c.fillText(unit, W - PAD, y + height / 2 + 80);
}

/** @returns {Promise<{blob:Blob, url:string, name:string}>} */
export async function drawMonthImage(facts) {
  const { canvas, c, sheet } = await startCard({
    groupName: facts.groupName, title: 'สรุปประจำเดือน', big: monthLabel(facts.month),
    stats: [[facts.rounds, 'รอบ'], [facts.games, 'เกม'], [facts.people, 'คน']],
    note: facts.shuttles ? `ใช้ลูกไป ${facts.shuttles.toLocaleString('en-US')} ลูก` : '',
  });
  const rows = [
    facts.visits ? { label: 'มาบ่อยสุด', unit: 'รอบ', top: facts.visits } : null,
    facts.wins ? { label: 'ชนะเยอะสุด', unit: 'เกม', top: facts.wins } : null,
  ].filter(Boolean);
  const height = (FOOT - sheet - 20) / Math.max(1, rows.length);
  rows.forEach((r, i) => {
    const y = sheet + 10 + i * height;
    if (i) rule(c, y);
    award(c, r, y, height);
  });
  return pngOf(canvas, `tobgan-${facts.month}.png`);
}
