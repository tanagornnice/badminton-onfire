// Unit tests: js/shuttle.js (ตัวนับลูกขนไก่) — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  SHUTTLE_MAX, shuttleCount, canDecrement, canIncrement, shuttleLastText, prefillShuttleCount,
} from '../js/shuttle.js';

describe('shuttleCount', () => {
  it('shuttleCount missing → 0, ค่าไม่ถูกต้อง → 0', () => {
    assert.equal(shuttleCount({}), 0);
    assert.equal(shuttleCount({ shuttlesUsed: 3 }), 3);
    assert.equal(shuttleCount({ shuttlesUsed: -1 }), 0);
    assert.equal(shuttleCount({ shuttlesUsed: '3' }), 0);
    assert.equal(shuttleCount({ shuttlesUsed: 1.5 }), 0);
    assert.equal(shuttleCount(null), 0);
  });
});

describe('canDecrement / canIncrement', () => {
  it('0 ลดไม่ได้, 1 ลดได้, เพดาน 1000 เพิ่มไม่ได้', () => {
    assert.equal(SHUTTLE_MAX, 1000);
    assert.equal(canDecrement({ shuttlesUsed: 0 }), false);
    assert.equal(canDecrement({}), false);
    assert.equal(canDecrement({ shuttlesUsed: 1 }), true);
    assert.equal(canIncrement({ shuttlesUsed: 999 }), true);
    assert.equal(canIncrement({ shuttlesUsed: 1000 }), false);
  });
});

describe('shuttleLastText', () => {
  const now = Date.UTC(2026, 11, 14, 13, 0, 0);
  it('+1 เมื่อสักครู่ / −1 กี่นาทีก่อน', () => {
    assert.equal(shuttleLastText({ name: 'ผู้เล่น3', delta: 1, at: now - 30_000 }, now), 'ล่าสุด: ผู้เล่น3 +1 · เมื่อสักครู่');
    assert.equal(shuttleLastText({ name: 'ผู้เล่น3', delta: -1, at: now - 5 * 60_000 }, now), 'ล่าสุด: ผู้เล่น3 −1 · 5 นาทีก่อน');
  });
  it('เกิน 1 ชม. → เวลา HH:MM (เวลาไทย)', () => {
    assert.equal(shuttleLastText({ name: 'ผู้เล่น1', delta: 1, at: now - 2 * 3600_000 }, now), 'ล่าสุด: ผู้เล่น1 +1 · 18:00');
  });
  it('at ยังเป็น null (รอเวลา server) → เมื่อสักครู่; ไม่มี last → null', () => {
    assert.equal(shuttleLastText({ name: 'ผู้เล่น1', delta: 1, at: null }, now), 'ล่าสุด: ผู้เล่น1 +1 · เมื่อสักครู่');
    assert.equal(shuttleLastText(null, now), null);
  });
});

describe('prefillShuttleCount', () => {
  it('prefill keeps typed value', () => {
    assert.equal(prefillShuttleCount('8', { shuttlesUsed: 12 }), '8');
    assert.equal(prefillShuttleCount('', { shuttlesUsed: 12 }), '12');
    assert.equal(prefillShuttleCount('', {}), '');
    assert.equal(prefillShuttleCount('  ', { shuttlesUsed: 2 }), '2');
  });
});
