// รัน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { achievementsOf, seasonChampions } from '../js/achievements.js';
import { ICONS } from '../js/icons.js';

const day = (i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
/** รอบ: people = { id: 'WWL' หรือ ['WWL', ผลต่าง] } */
const R = (date, people, pairs = {}, startTime = '17:00') => ({
  date, startTime,
  tally: { v: 1, pairs, people: Object.fromEntries(Object.entries(people).map(([id, x]) => [id, { r: [x].flat()[0], d: [x].flat()[1] ?? 0 }])) },
});
const get = (rounds, key, opts = {}) => achievementsOf('a', rounds, { today: '2026-12-16', ...opts }).find((b) => b.key === key);

describe('เหรียญแบบมีระดับ', () => {
  const rounds = (n, r) => Array.from({ length: n }, (_, i) => R(day(i), { a: r, b: 'L' }));
  it('มาเล่น 9 รอบ = ยังไม่ได้, 10 รอบ = ระดับแรก พร้อมวันที่ถึง', () => {
    assert.deepEqual((({ level, now, next, date }) => ({ level, now, next, date }))(get(rounds(9, ''), 'rounds')), { level: 0, now: 9, next: 10, date: null });
    const b = get(rounds(12, ''), 'rounds');
    assert.deepEqual([b.level, b.goal, b.now, b.next, b.date], [1, 10, 12, 50, day(9)]);
  });
  it('ครบระดับสูงสุด → next null', () => {
    const b = get(rounds(101, ''), 'rounds');
    assert.deepEqual([b.level, b.goal, b.next, b.date], [3, 100, null, day(99)]);
  });
  it('รอบที่ไม่ได้มาไม่นับ', () => {
    assert.equal(get([R(day(0), { b: 'W' }), R(day(1), { a: 'L' })], 'rounds').now, 1);
  });
  it('ชนะครบนับทุกรอบรวมกัน', () => {
    const b = get(rounds(5, 'WLW'), 'wins');
    assert.deepEqual([b.level, b.now, b.date], [1, 10, day(4)]);
  });
});

describe('ชนะติดกัน', () => {
  it('นับข้ามรอบ ข้ามเกมที่ไม่มีผล', () => {
    const b = get([R(day(0), { a: 'LWW-' }), R(day(3), { a: 'WWW' })], 'streak');
    assert.deepEqual([b.level, b.now, b.date], [1, 5, day(3)]);
  });
  it('เสมอหรือแพ้ = เริ่มใหม่ และแสดงสถิติสูงสุด ไม่ใช่ปัจจุบัน', () => {
    assert.equal(get([R(day(0), { a: 'WWWDWWL' })], 'streak').now, 3);
  });
  it('เรียงตามวันและเวลาเริ่มเอง ไม่ขึ้นกับลำดับที่ส่งมา', () => {
    const b = get([R(day(1), { a: 'WWW' }), R(day(0), { a: 'WWL' }, {}, '20:00'), R(day(0), { a: 'WW' }, {}, '09:00')], 'streak');
    assert.equal(b.now, 4);
  });
});

describe('คู่ซี้', () => {
  it('นับแยกแต่ละคู่ แสดงคู่ที่ชนะด้วยกันมากสุด', () => {
    const b = get([R(day(0), { a: 'W' }, { 'a|b': 6, 'a|c': 5, 'b|c': 30 }), R(day(1), { a: 'W' }, { 'a|b': 4 })], 'pair');
    assert.deepEqual([b.level, b.now, b.mate, b.date], [1, 10, 'b', day(1)]);
  });
  it('ยังไม่เคยชนะกับใคร', () => {
    const b = get([R(day(0), { a: 'L' })], 'pair');
    assert.deepEqual([b.level, b.now, b.mate], [0, 0, null]);
  });
});

describe('คืนไร้พ่าย', () => {
  it('ชนะทุกเกม อย่างน้อย 3 เกม', () => {
    const b = get([R(day(0), { a: 'WWW' }), R(day(1), { a: 'WW' }), R(day(2), { a: 'WWWL' }), R(day(3), { a: 'WWW-' }), R(day(4), { a: 'WWWW' })], 'perfect');
    assert.deepEqual([b.level, b.now, b.date], [1, 2, day(4)]);
  });
});

describe('แชมป์ซีซัน', () => {
  const seasons = [{ name: 'หนึ่ง', from: '2026-01-01' }, { name: 'สอง', from: '2026-02-01' }, { name: 'สาม', from: '2026-12-20' }];
  it('เฉพาะซีซันที่จบแล้ว จัดอันดับ แต้ม → ผลต่าง', () => {
    const rounds = [R('2026-01-05', { a: ['WD', 1], b: ['W', 9], c: ['LL', -10] }), R('2026-02-01', { a: ['L', -5], b: ['W', 5] })];
    assert.deepEqual(seasonChampions(rounds, seasons, '2026-12-16'), [{ name: 'หนึ่ง', date: '2026-01-31', ids: ['a'] }]);
    const b = get(rounds, 'champion', { seasons });
    assert.deepEqual([b.level, b.now, b.seasons, b.date], [1, 1, ['หนึ่ง'], '2026-01-31']);
  });
  it('แต้มเท่ากัน ดูผลต่าง; เท่ากันทุกข้อ = แชมป์ร่วม', () => {
    assert.deepEqual(seasonChampions([R('2026-01-05', { a: ['W', 3], b: ['W', 9] })], seasons, '2026-12-16')[0].ids, ['b']);
    assert.deepEqual(seasonChampions([R('2026-01-05', { a: ['W', 9], b: ['W', 9] })], seasons, '2026-12-16')[0].ids, ['a', 'b']);
  });
  it('ไม่มีใครได้แต้ม / ไม่มีรอบ / วันที่ซีซันใหม่เริ่มในอนาคต = ไม่มีแชมป์', () => {
    assert.deepEqual(seasonChampions([R('2026-01-05', { a: 'L-', b: '' })], seasons, '2026-12-16'), []);
    assert.deepEqual(seasonChampions([R('2026-01-05', { a: 'W' })], seasons, '2026-01-31'), []);
  });
});

it('ไม่เคยเล่นเลย → 6 เหรียญ ระดับ 0 ทั้งหมด และไอคอนมีจริง', () => {
  const list = achievementsOf('a', [], { today: '2026-12-16' });
  assert.equal(list.length, 6);
  assert.ok(list.every((b) => b.level === 0 && b.now === 0 && ICONS[b.icon]));
});
