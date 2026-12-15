// Unit tests: js/roster.js (เวลาเกม/เวลารอ) — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatElapsed, isStaleGame, welcomeHeadline } from '../js/roster.js';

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

describe('welcomeHeadline (การ์ดต้อนรับก่อนเข้าสู่ระบบ LINE)', () => {
  const signed = (n) => Array.from({ length: n }, (_, i) => ({ id: `e${i}`, status: 'signed', signedAt: i }));
  const open = { status: 'open', capacity: 16 };
  it('ว่าง / เต็ม / ปิด / ยังไม่โหลด', () => {
    assert.equal(welcomeHeadline(open, signed(12)), 'ว่าง 4 ที่ · ลงแล้ว 12/16');
    assert.equal(welcomeHeadline(open, signed(16)), 'เต็มแล้ว · ลงชื่อเข้ารายชื่อสำรองได้');
    assert.equal(welcomeHeadline({ ...open, status: 'closed' }, signed(12)), 'รอบนี้ปิดแล้ว');
    assert.equal(welcomeHeadline({ ...open, status: 'closed' }, null), 'รอบนี้ปิดแล้ว');
    assert.equal(welcomeHeadline(open, null), null);
  });
  it('คนที่ยกเลิกไม่นับ', () => {
    assert.equal(welcomeHeadline(open, [...signed(3), { id: 'x', status: 'cancelled', signedAt: 9 }]), 'ว่าง 13 ที่ · ลงแล้ว 3/16');
  });
});
