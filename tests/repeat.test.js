// Unit test: js/repeat.js — เปิดรอบซ้ำสัปดาห์ถัดไป
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { nextWeek, repeatSources, repeatForm, sameRound } from '../js/repeat.js';

const S = (id, date, extra = {}) => ({ id, date, startTime: '17:00', endTime: '19:00', venue: 'สนาม', capacity: 12, status: 'closed', courts: [{ id: 1, active: true }, { id: 2, active: false }], ...extra });

describe('nextWeek', () => {
  it('สัปดาห์ถัดไป ข้ามเดือน/ปีได้', () => {
    assert.equal(nextWeek('2026-12-16', '2026-12-16'), '2026-12-23');
    assert.equal(nextWeek('2026-12-30', '2026-12-31'), '2027-01-06');
  });
  it('เว้นหลายสัปดาห์ → ไม่ได้วันที่ผ่านมาแล้ว และยังเป็นวันเดิมของสัปดาห์', () => {
    assert.equal(nextWeek('2026-12-02', '2026-12-17'), '2026-12-23');
    assert.equal(nextWeek('2026-12-02', '2026-12-16'), '2026-12-16');
  });
  it('รอบต้นแบบยังไม่ถึงวัน → สัปดาห์ถัดจากรอบนั้น', () => {
    assert.equal(nextWeek('2026-12-23', '2026-12-16'), '2026-12-30');
  });
});

describe('repeatSources', () => {
  const ids = (list, today) => repeatSources(list, today).map((s) => s.id);
  it('เล่นวันเดียวต่อสัปดาห์ → รอบล่าสุดรอบเดียว', () => {
    assert.deepEqual(ids([S('old', '2026-12-09'), S('new', '2026-12-16')], '2026-12-17'), ['new']);
  });
  it('เล่น 2 วันต่อสัปดาห์ → ให้เลือก; วันที่เลิกเล่นนานแล้วไม่เสนอ', () => {
    assert.deepEqual(ids([S('wed', '2026-12-16'), S('sat', '2026-12-12'), S('mon', '2026-11-30')], '2026-12-17'), ['wed', 'sat']);
  });
  it('เปิดของสัปดาห์หน้าไว้แล้ว → ยังใช้รอบที่ผ่านมาเป็นต้นแบบ (แล้วไปเจอรอบที่เปิดไว้)', () => {
    const open = S('next', '2026-12-23', { status: 'open' });
    const list = [open, S('now', '2026-12-16')];
    const [source] = repeatSources(list, '2026-12-17');
    assert.equal(source.id, 'now');
    assert.equal(sameRound(list, repeatForm(source, '2026-12-17')), open);
  });
  it('มีแต่รอบที่ยังไม่ถึงวัน / ไม่มีรอบเลย', () => {
    assert.deepEqual(ids([S('f', '2026-12-20')], '2026-12-17'), ['f']);
    assert.deepEqual(ids([], '2026-12-17'), []);
  });
});

describe('repeatForm / sameRound', () => {
  it('คัดลอกเฉพาะค่าตั้งต้น', () => {
    const f = repeatForm(S('a', '2026-12-16', { queueMode: 'teams', teams: [{}], perHead: 90, shuttlesUsed: 5 }), '2026-12-16');
    assert.deepEqual(f, { date: '2026-12-23', startTime: '17:00', endTime: '19:00', venue: 'สนาม', courts: 2, courtNames: ['', ''], capacity: 12, queueMode: 'teams' });
  });
  it('วิธีจัดคู่ตามไปด้วย แต่คู่ที่ล็อกไว้หมดไปกับรอบเดิม', () => {
    const f = repeatForm(S('a', '2026-12-16', { pairStyle: 'near', pairLocks: [{ a: 'm1', b: 'm2' }] }), '2026-12-16');
    assert.equal(f.pairStyle, 'near');
    assert.ok(!('pairLocks' in f));
    assert.ok(!('pairStyle' in repeatForm(S('a', '2026-12-16', { pairStyle: 'even' }), '2026-12-16')));
  });
  it('ชื่อคอร์ทตามไปด้วย', () => {
    const f = repeatForm(S('a', '2026-12-16', { courts: [{ id: 1, active: true, name: '5' }, { id: 2, active: false, name: '6' }] }), '2026-12-16');
    assert.deepEqual(f.courtNames, ['5', '6']);
  });
  it('รอบที่ปิดแล้วหรือคนละเวลาไม่นับว่าซ้ำ', () => {
    const f = repeatForm(S('a', '2026-12-16'), '2026-12-16');
    assert.equal(sameRound([S('x', '2026-12-23'), S('y', '2026-12-23', { status: 'open', startTime: '20:00' })], f), null);
  });
});
