// Unit tests: js/roster.js (เวลาเกม/เวลารอ) — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatElapsed, isStaleGame, rosterLead } from '../js/roster.js';

const MIN = 60000;

describe('formatElapsed (เวลาเกม/เวลารอ, 2026-12-14)', () => {
  it('ค่าติดลบ/ไม่ใช่ตัวเลข → 0 นาที', () => {
    assert.equal(formatElapsed(-5), '0 นาที');
    assert.equal(formatElapsed(NaN), '0 นาที');
    assert.equal(formatElapsed(Infinity), '0 นาที');
  });
  it('ต่ำกว่า 1 ชม. → N นาที', () => {
    assert.equal(formatElapsed(0), '0 นาที');
    assert.equal(formatElapsed(12 * MIN + 59000), '12 นาที');
    assert.equal(formatElapsed(59 * MIN), '59 นาที');
  });
  it('ตั้งแต่ 1 ชม. → H ชม. M นาที (ลงตัวไม่มีนาที)', () => {
    assert.equal(formatElapsed(60 * MIN), '1 ชม.');
    assert.equal(formatElapsed(125 * MIN), '2 ชม. 5 นาที');
  });
  it('ตั้งแต่ 1 วัน → นานกว่า 1 วัน', () => {
    assert.equal(formatElapsed(24 * 60 * MIN), 'นานกว่า 1 วัน');
    assert.equal(formatElapsed(18751 * MIN), 'นานกว่า 1 วัน');
  });
});

describe('isStaleGame (เกมนานผิดปกติ ≥ 3 ชม.)', () => {
  it('ขอบ 3 ชม.', () => {
    assert.equal(isStaleGame(179 * MIN), false);
    assert.equal(isStaleGame(180 * MIN), true);
  });
  it('ค่าที่ไม่ใช่ตัวเลข → false', () => {
    assert.equal(isStaleGame(NaN), false);
    assert.equal(isStaleGame(Infinity), false);
  });
});

describe('rosterLead (ตัวเลขใหญ่บนหน้าลงชื่อ)', () => {
  const signed = (n) => Array.from({ length: n }, (_, i) => ({ id: `e${i}`, status: 'signed', signedAt: i }));
  const open = { status: 'open', capacity: 16 };
  it('ว่าง / เต็ม / มีสำรอง / ปิด', () => {
    assert.deepEqual(rosterLead(open, signed(12)), { big: '12/16', text: 'ลงชื่อแล้ว ว่างอีก 4 ที่' });
    assert.deepEqual(rosterLead(open, signed(16)), { big: '16/16', text: 'เต็มแล้ว ลงชื่อเป็นสำรองได้' });
    assert.deepEqual(rosterLead(open, signed(18)), { big: '16/16', text: 'เต็มแล้ว มีสำรอง 2 คน' });
    assert.deepEqual(rosterLead({ ...open, status: 'closed' }, signed(12)), { big: '12/16', text: 'รอบนี้ปิดแล้ว' });
  });
  it('รายชื่อยังไม่โหลด → ไม่โชว์ 0 ผิด ๆ', () => {
    assert.deepEqual(rosterLead(open, null), { big: '–/16', text: 'กำลังโหลดรายชื่อ…' });
  });
  it('คนที่ยกเลิกไม่นับ', () => {
    assert.equal(rosterLead(open, [...signed(3), { id: 'x', status: 'cancelled', signedAt: 9 }]).big, '3/16');
  });
});
