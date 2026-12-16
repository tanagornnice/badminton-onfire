// Unit test: js/partners.js — คู่ที่เข้าขา / คู่บ่อยสุด / คู่ปรับ
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { partnerStats, partnersOf, bestPairs } from '../js/partners.js';

const G = (a, b, winner, over = {}) => ({ status: 'done', teamA: a, teamB: b, winner, ...over });
const names = new Map([['a', 'ก'], ['b', 'ข'], ['c', 'ค'], ['d', 'ง'], ['e', 'จ']]);
const times = (n, g) => Array.from({ length: n }, () => g);

describe('partnersOf', () => {
  it('คู่ที่เข้าขา / คู่บ่อยสุด / คู่ปรับ', () => {
    const st = partnerStats([
      ...times(3, G(['a', 'b'], ['c', 'd'], 'A')),   // a+b 3 เกม ชนะ 3
      ...times(4, G(['a', 'c'], ['b', 'e'], 'B')),   // a+c 4 เกม แพ้ 4
    ]);
    assert.deepEqual(partnersOf(st, 'a', names), {
      best: { id: 'b', name: 'ข', wins: 3, scored: 3, games: 3 },
      most: { id: 'c', name: 'ค', games: 4 },
      rival: { id: 'b', name: 'ข', losses: 4, scored: 4 },
    });
  });
  it('ไม่ถึงเกณฑ์ → null (คู่ < 3 เกมที่มีผล, แพ้ < 2, ไม่เคยชนะด้วยกัน)', () => {
    const st = partnerStats([...times(2, G(['a', 'b'], ['c', 'd'], 'A')), G(['a', 'b'], ['c', 'd'], null), G(['a', 'e'], ['c', 'd'], 'B')]);
    const r = partnersOf(st, 'a', names);
    assert.equal(r.best, null);
    assert.equal(r.rival, null);
    assert.deepEqual(r.most, { id: 'b', name: 'ข', games: 3 });
    assert.equal(partnersOf(partnerStats(times(3, G(['a', 'b'], ['c', 'd'], 'B'))), 'a', names).best, null);
  });
  it('เสมอนับเป็นเกมที่มีผล แต่ไม่ใช่ชนะหรือแพ้', () => {
    const draw = G(['a', 'b'], ['c', 'd'], 'draw', { scoreA: 21, scoreB: 10, scoreA2: 10, scoreB2: 21 });
    const st = partnerStats([...times(2, G(['a', 'b'], ['c', 'd'], 'A')), draw]);
    assert.deepEqual(partnersOf(st, 'a', names).best, { id: 'b', name: 'ข', wins: 2, scored: 3, games: 3 });
  });
  it('ไม่นับแขกและเกมที่ยังไม่จบ; คนไม่มีเกม → ว่าง', () => {
    const st = partnerStats([...times(3, G(['a', 'guest_1'], ['guest_2', 'd'], 'B')), { ...G(['a', 'b'], ['c', 'd'], 'A'), status: 'playing' }]);
    const r = partnersOf(st, 'a', names);
    assert.equal(r.best, null);
    assert.equal(r.most, null);
    assert.equal(r.rival.id, 'd');
    assert.deepEqual(partnersOf(st, 'zz', names), { best: null, most: null, rival: null });
  });
  it('%ชนะเท่ากัน → ชนะมากกว่าก่อน', () => {
    const st = partnerStats([...times(3, G(['a', 'b'], ['d', 'e'], 'A')), ...times(5, G(['a', 'c'], ['d', 'e'], 'A'))]);
    assert.equal(partnersOf(st, 'a', names).best.id, 'c');
  });
});

describe('bestPairs', () => {
  it('3 คู่ที่ %ชนะสูงสุด นับคู่ละครั้ง ไม่ว่าลำดับชื่อ', () => {
    const st = partnerStats([
      ...times(2, G(['a', 'b'], ['c', 'd'], 'A')), G(['b', 'a'], ['c', 'd'], 'B'),
      ...times(3, G(['c', 'e'], ['a', 'd'], 'A')),
    ]);
    assert.deepEqual(bestPairs(st, names), [
      { ids: ['c', 'e'], names: ['ค', 'จ'], wins: 3, scored: 3 },
      { ids: ['a', 'b'], names: ['ก', 'ข'], wins: 2, scored: 3 },
    ]);   // ค+ง ชนะ 1 จาก 3 = ไม่ถึงครึ่ง ไม่นับว่าเข้าขา
  });
  it('ไม่มีคู่ถึงเกณฑ์ → ว่าง', () => assert.deepEqual(bestPairs(partnerStats([G(['a', 'b'], ['c', 'd'], 'A')]), names), []));
});
