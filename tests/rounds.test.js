// Unit test: js/rounds.js (รอบปัจจุบัน) + js/error-text.js
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { pickLive, dayTag, playDay } from '../js/rounds.js';
import { errorText } from '../js/error-text.js';

const at = (s) => Date.parse(`${s}:00+07:00`);
const S = (id, date, startTime = '17:00') => ({ id, date, startTime });
const NOW = at('2026-12-16T18:00');

describe('pickLive', () => {
  it('รอบวันนี้มาก่อนรอบสัปดาห์หน้าและรอบเก่าที่ลืมปิด', () => {
    assert.deepEqual(pickLive([S('next', '2026-12-23'), S('old', '2026-12-09'), S('now', '2026-12-16')], NOW),
      { id: 'now', date: '2026-12-16', today: true });
  });
  it('วันเดียวกัน 2 รอบ → รอบที่เริ่มแล้วล่าสุด, ยังไม่เริ่มเลย → รอบแรก', () => {
    const two = [S('a', '2026-12-16', '13:00'), S('b', '2026-12-16', '17:00'), S('c', '2026-12-16', '20:00')];
    assert.equal(pickLive(two, NOW).id, 'b');
    assert.equal(pickLive(two, at('2026-12-16T09:00')).id, 'a');
  });
  it('เล่นข้ามเที่ยงคืน → ยังเป็นรอบของคืนนั้น', () => {
    const late = at('2026-12-17T00:30');
    assert.equal(playDay(late), '2026-12-16');
    assert.deepEqual(pickLive([S('x', '2026-12-16', '22:00'), S('n', '2026-12-17')], late), { id: 'x', date: '2026-12-16', today: true });
    assert.equal(playDay(at('2026-12-17T04:00')), '2026-12-17');
  });
  it('ไม่มีวันนี้ → รอบถัดไปที่ใกล้สุด → รอบเก่าล่าสุด → null', () => {
    assert.equal(pickLive([S('f2', '2026-12-30'), S('f1', '2026-12-23'), S('o', '2026-12-09')], NOW).id, 'f1');
    assert.equal(pickLive([S('o1', '2026-12-02'), S('o2', '2026-12-09')], NOW).id, 'o2');
    assert.equal(pickLive([], NOW), null);
  });
});

describe('dayTag', () => {
  it('วันนี้ / พรุ่งนี้ / อีกกี่วัน / ผ่านมาแล้ว', () => {
    assert.deepEqual(['2026-12-16', '2026-12-17', '2026-12-23', '2026-12-09'].map((d) => dayTag(d, NOW)),
      ['วันนี้', 'พรุ่งนี้', 'อีก 7 วัน', 'ผ่านมาแล้ว']);
  });
});

describe('errorText', () => {
  it('ไม่โชว์ข้อความระบบ แต่คงข้อความไทยของแอป', () => {
    assert.equal(errorText({ code: 'permission-denied', message: 'x' }), 'ไม่มีสิทธิ์ทำรายการนี้');
    assert.equal(errorText({ code: 'unavailable' }), 'เน็ตมีปัญหา ลองใหม่อีกครั้ง');
    assert.equal(errorText(new TypeError('Failed to fetch')), 'เน็ตมีปัญหา ลองใหม่อีกครั้ง');
    assert.equal(errorText(new Error('รูปใหญ่เกินไป')), 'รูปใหญ่เกินไป');
    assert.equal(errorText(new Error('Missing or insufficient')), 'ระบบขัดข้อง ลองใหม่อีกครั้ง');
    assert.equal(errorText(undefined), 'ระบบขัดข้อง ลองใหม่อีกครั้ง');
  });
});
