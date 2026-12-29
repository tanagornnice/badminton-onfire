// วาดรูปสรุปประจำเดือนจาก monthFacts (โครงรูปอยู่ที่ card-canvas.js)
import { monthLabel } from './month-summary.js';
import { token } from './colors.js';
import { pngOf } from './save-image.js';
import { monthCast } from './figure.js';
import { W, PAD, FOOT, font, fit, numbers, nameTag, onPic, rule, shadeLeft, startCard } from './card-canvas.js';

const HALL = [1567, 988];                                       // ฉากหลัง (px ต้นฉบับ)
const POSES = { 1: [348, 676, 158, 588], 3: [324, 410, 155, 372] };   // กว้าง, สูง, จุดยืนจากมุมซ้ายบน

/** ขนาดชื่อ (สูงสุด 3 คน + "และอีก n คน") และความสูงที่ใช้ */
function sizeOf({ names, more }) {
  const px = [66, 52, more ? 38 : 44][names.length - 1];
  return { px, step: px * 1.3, total: 42 + names.length * px * 1.3 + (more ? 44 : 0) };
}

/** แถวข้อมูล: หัวข้อ + ชื่อ + ตัวเลขใหญ่ขวา */
function award(c, { label, unit, top }, y, height) {
  const { px, step, total } = sizeOf(top);
  let at = y + (height - total) / 2 + 30;   // เส้นฐานของหัวข้อ
  c.textAlign = 'left';
  c.fillStyle = token('--on-court'); c.font = font(500, 34); c.fillText(label, PAD, at);
  c.fillStyle = token('--on-dark');
  for (const n of top.names) { at += step; fit(c, n, PAD, at, 640, 700, px); }
  if (top.more) { at += 44; c.fillStyle = token('--on-court'); c.font = font(500, 32); c.fillText(`และอีก ${top.more} คน`, PAD, at); }
  c.textAlign = 'right';
  c.fillStyle = token('--gold'); c.font = font(800, 124); c.fillText(String(top.value), W - PAD, y + height / 2 + 26);
  c.fillStyle = token('--on-court'); c.font = font(500, 34); c.fillText(unit, W - PAD, y + height / 2 + 76);
}

/**
 * @param {Map<string, object>} members ใช้เลือกตัวหญิง/ชาย
 * @returns {Promise<{blob:Blob, url:string, name:string}>}
 */
export async function drawMonthImage(facts, members) {
  const rows = [
    facts.wins ? { label: 'ชนะเยอะสุด', unit: 'เกม', top: facts.wins } : null,
    facts.visits ? { label: 'มาบ่อยสุด', unit: 'รอบ', top: facts.visits } : null,
  ].filter(Boolean);
  const sheet = rows.length > 1 ? 736 : 880;
  const cast = monthCast(facts, members);
  const spots = cast.length > 1 ? [700, 944] : [800];
  const feet = sheet - 96;
  const { canvas, c, real } = await startCard({
    groupName: facts.groupName, brandW: 480, sheet, note: facts.shuttles ? `ใช้ลูกไป ${facts.shuttles.toLocaleString('en-US')} ลูก` : '',
    pics: ['pod', ...cast.map((p) => p.art)],
    scene(c, [hall, ...people]) {
      const s = Math.max(0.86, (sheet + 60) / HALL[1]);
      c.drawImage(hall, W - HALL[0] * s, sheet + 60 - HALL[1] * s, HALL[0] * s, HALL[1] * s);
      shadeLeft(c, 0.4, 0.68);
      people.forEach((img, i) => {
        const [w, tall, x, y] = POSES[cast[i].art[4]];
        c.drawImage(img, spots[i] - x, feet - y, w, tall);
      });
    },
  });
  if (real) cast.forEach((p, i) => nameTag(c, p.name, spots[i], feet + 14, 38, cast.length > 1 ? 232 : 420));
  onPic(c, 'สรุปประจำเดือน', PAD, 244, { color: '--on-court', px: 42 });
  onPic(c, monthLabel(facts.month), PAD, 342, { weight: 800, px: 98, maxW: 470 });
  [[facts.rounds, 'รอบ'], [facts.games, 'เกม'], [facts.people, 'คน']].filter(([n]) => n > 0).forEach((x, i) => numbers(c, [x], 446 + i * 88, 76));

  // แถวสูงตามจำนวนชื่อ ที่เหลือแบ่งเท่ากัน
  const totals = rows.map((r) => sizeOf(r.top).total);
  const spare = (FOOT - sheet - 18 - totals.reduce((t, x) => t + x, 0)) / rows.length;
  let y = sheet + 10;
  rows.forEach((r, i) => { rule(c, y); award(c, r, y, totals[i] + spare); y += totals[i] + spare; });
  return pngOf(canvas, `tobgan-${facts.month}.png`);
}
