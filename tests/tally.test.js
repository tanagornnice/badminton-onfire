// รัน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { roundTally, withScore, hasTally } from '../js/tally.js';

const G = (id, teamA, teamB, score, over = {}) => ({
  id, teamA, teamB, status: 'done', endedAt: Number(id.slice(1)),
  scoreA: score?.[0] ?? null, scoreB: score?.[1] ?? null, scoreA2: score?.[2] ?? null, scoreB2: score?.[3] ?? null, ...over,
});
const E = (id, over = {}) => ({ id, name: id, status: 'left', arrivedAt: 1, signedAt: 1, isGuest: id.startsWith('guest_'), ...over });

describe('roundTally', () => {
  it('ผลเรียงตามเวลาจบเกม ไม่ใช่ลำดับที่อ่านมา', () => {
    const t = roundTally(['a', 'b', 'c', 'd'].map((id) => E(id)), [
      G('g3', ['a', 'b'], ['c', 'd'], [10, 21]),
      G('g1', ['a', 'b'], ['c', 'd'], [21, 15]),
      G('g2', ['a', 'c'], ['b', 'd'], [21, 18, 15, 21]),
    ]);
    assert.deepEqual(t.people.a, { r: 'WDL', d: 6 - 3 - 11 });
    assert.deepEqual(t.people.d, { r: 'LDW', d: -6 + 3 + 11 });
  });
  it('เกมไม่มีผล = "-" ไม่กระทบผลต่าง; เลือกผู้ชนะโดยไม่มีสกอร์ = นับชนะ', () => {
    const t = roundTally([], [
      G('g1', ['a', 'b'], ['c', 'd'], null),
      G('g2', ['a', 'b'], ['c', 'd'], null, { winner: 'B' }),
    ]);
    assert.deepEqual(t.people.a, { r: '-L', d: 0 });
    assert.deepEqual(t.people.c, { r: '-W', d: 0 });
  });
  it('มา check-in แต่ไม่ได้เล่น = "" ; ไม่มา/ยกเลิก = ไม่มีชื่อ', () => {
    const t = roundTally([E('a'), E('b', { arrivedAt: null, status: 'signed' }), E('c', { status: 'cancelled' })], []);
    assert.deepEqual(t.people, { a: { r: '', d: 0 } });
    assert.deepEqual(t.pairs, {});
  });
  it('ไม่รวมแขก ทั้งรายคนและคู่ แต่คนที่คู่กับแขกยังได้ผล', () => {
    const t = roundTally([E('guest_x'), E('a')], [G('g1', ['a', 'guest_x'], ['c', 'd'], [21, 5])]);
    assert.deepEqual(Object.keys(t.people).sort(), ['a', 'c', 'd']);
    assert.equal(t.people.a.r, 'W');
    assert.deepEqual(t.pairs, {});
  });
  it('คู่นับเฉพาะเกมที่ชนะ ลำดับชื่อในทีมไม่มีผล', () => {
    const t = roundTally([], [
      G('g1', ['b', 'a'], ['c', 'd'], [21, 5]), G('g2', ['c', 'd'], ['a', 'b'], [5, 21]),
      G('g3', ['a', 'b'], ['c', 'd'], [21, 15, 15, 21]),
    ]);
    assert.deepEqual(t.pairs, { 'a|b': 2 });
  });
  it('เกมที่ยังเล่นอยู่ไม่นับ', () => {
    assert.deepEqual(roundTally([], [G('g1', ['a', 'b'], ['c', 'd'], [21, 5], { status: 'playing' })]).people, {});
  });
});

describe('withScore (แก้สกอร์ของรอบที่ปิดแล้ว)', () => {
  const games = [G('g1', ['a', 'b'], ['c', 'd'], [21, 5]), G('g2', ['a', 'b'], ['c', 'd'], [21, 5])];
  it('เปลี่ยนเฉพาะเกมนั้น', () => {
    const t = roundTally([], withScore(games, 'g1', { scoreA: 10, scoreB: 21 }, null));
    assert.equal(t.people.a.r, 'LW');
  });
  it('ลบสกอร์ = เกมไม่มีผล; ลบเซ็ต 2 ทิ้งจริง', () => {
    assert.equal(roundTally([], withScore(games, 'g2', null, null)).people.a.r, 'W-');
    const two = [G('g1', ['a', 'b'], ['c', 'd'], [21, 5, 5, 21], { winner: 'draw' })];
    assert.equal(roundTally([], withScore(two, 'g1', { scoreA: 21, scoreB: 5 }, null)).people.a.r, 'W');
  });
});

describe('hasTally', () => {
  it('ไม่มี / เวอร์ชันอื่น = ต้องคิดใหม่', () => {
    assert.equal(hasTally({}), false);
    assert.equal(hasTally({ tally: { v: 0, people: {}, pairs: {} } }), false);
    assert.equal(hasTally({ tally: roundTally([], []) }), true);
  });
});
