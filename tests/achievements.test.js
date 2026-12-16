// รัน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { achievementsOf, seasonChampions, newBadgeLine, featuredBadge } from '../js/achievements.js';
import { existsSync } from 'node:fs';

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

describe('featuredBadge (เหรียญเด่นหน้าชื่อในหน้าสถิติ)', () => {
  const B = (key, level, levels) => ({ key, level, levels });
  const pick = (...list) => featuredBadge(list)?.key ?? null;
  it('แชมป์ซีซัน → ครบทุกระดับ → คืนไร้พ่าย → ระดับสูงสุด', () => {
    const rounds = B('rounds', 3, 3), wins = B('wins', 2, 3), perfect = B('perfect', 1), champion = B('champion', 1);
    assert.equal(pick(rounds, wins, perfect, champion), 'champion');
    assert.equal(pick(rounds, wins, perfect), 'rounds');
    assert.equal(pick(wins, perfect), 'perfect');
    assert.equal(pick(B('rounds', 1, 3), wins), 'wins');
  });
  it('เท่ากัน → เหรียญที่ได้ยากกว่าก่อน (คู่ซี้ เครื่องร้อน นักล่าชัย ขาประจำ)', () => {
    assert.equal(pick(B('rounds', 1, 3), B('wins', 1, 3), B('streak', 1, 2), B('pair', 1, 2)), 'pair');
    assert.equal(pick(B('rounds', 3, 3), B('streak', 2, 2)), 'streak');
  });
  it('ยังไม่ได้สักเหรียญ = null', () => {
    assert.equal(pick(B('rounds', 0, 3), B('perfect', 0), B('champion', 0)), null);
  });
});

it('จำนวนระดับของแต่ละเหรียญ (ดาวใต้รูป) — ไม่มีระดับ = ไม่มีดาว', () => {
  const levels = Object.fromEntries(achievementsOf('a', [], { today: '2026-12-16' }).map((b) => [b.key, b.levels]));
  assert.deepEqual(levels, { rounds: 3, wins: 3, streak: 2, pair: 2, perfect: undefined, champion: undefined });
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

describe('newBadgeLine (บรรทัดเหรียญใหม่ในสรุป LINE)', () => {
  const names = new Map([['a', 'คนเอ'], ['b', 'คนบี'], ['c', 'คนซี']]);
  const past = (n, people, pairs) => Array.from({ length: n }, (_, i) => ({ id: `r${i}`, ...R(day(i), people, pairs) }));
  const line = (rounds, people, i = 50, pairs) => newBadgeLine(rounds, { id: 'now', ...R(day(i), people, pairs) }, names);

  it('คืนนี้ถึงระดับพอดี = มี; คืนอื่น = null', () => {
    assert.equal(line(past(9, { a: '' }), { a: 'L' }), 'เหรียญใหม่: คนเอ (ขาประจำ 10 รอบ)');
    assert.equal(line(past(8, { a: '' }), { a: 'L' }), null);
    assert.equal(line(past(10, { a: '' }), { a: 'L' }), null);
  });
  it('ได้เหมือนกันรวมชื่อ ได้หลายเหรียญรวมในคนเดียว', () => {
    assert.equal(line(past(9, { a: '', b: '', c: '' }), { a: 'L', b: 'L', c: 'WWW' }),
      'เหรียญใหม่: คนซี (ขาประจำ 10 รอบ, คืนไร้พ่าย) · คนบี, คนเอ (ขาประจำ 10 รอบ)');
  });
  it('คืนไร้พ่ายขึ้นทุกครั้งที่ทำได้ แม้เคยได้แล้ว', () => {
    assert.equal(line(past(2, { a: 'WWWD', b: 'WWW' }), { b: 'LWWW', a: 'WWW' }), 'เหรียญใหม่: คนเอ (คืนไร้พ่าย)');
  });
  it('ชนะติดกัน / คู่ซี้ มีคำอธิบายหน่วย', () => {
    assert.equal(line(past(1, { a: 'LWW' }), { a: 'WWWL' }), 'เหรียญใหม่: คนเอ (เครื่องร้อน 5 เกม)');
    assert.equal(line(past(3, { b: 'WLWLWLWLWLWL', c: 'WLWLWLWLWLWL' }, { 'b|c': 3 }), { b: 'WL', c: 'WL' }, 50, { 'b|c': 1 }),
      'เหรียญใหม่: คนซี, คนบี (คู่ซี้ 10 เกม)');
  });
  it('เปิดสรุปของรอบเก่า: รอบหลังจากนั้นไม่มีผล และรอบเดียวกันในรายการไม่นับซ้ำ', () => {
    const all = past(20, { a: '' });
    assert.equal(newBadgeLine(all, all[9], names), 'เหรียญใหม่: คนเอ (ขาประจำ 10 รอบ)');
    assert.equal(newBadgeLine(all, all[12], names), null);
  });
  it('ไม่รู้ชื่อ = ข้าม', () => {
    assert.equal(line([], { zz: 'WWW' }), null);
  });
});

it('ไม่เคยเล่นเลย → 6 เหรียญ ระดับ 0 ทั้งหมด และมีรูปครบ (ได้แล้ว / ยังไม่ได้)', () => {
  const list = achievementsOf('a', [], { today: '2026-12-16' });
  assert.equal(list.length, 6);
  assert.ok(list.every((b) => b.level === 0 && b.now === 0));
  for (const { key } of list) for (const f of [`${key}.svg`, `${key}-locked.png`]) assert.ok(existsSync(new URL(`../icons/badges/${f}`, import.meta.url)), f);
});
