import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { boardCourts, resultOf, RESULT_MS, boardCols, setsOf, nextRally } from '../js/board.js';

const NOW = 10_000_000;
const G = (id, court, x = {}) => ({ id, court, teamA: ['a', 'b'], teamB: ['c', 'd'], status: 'done', startedAt: NOW - 900_000, endedAt: NOW - 10_000, scoreA: 21, scoreB: 15, ...x });
const S = (...courts) => ({ status: 'open', courts: courts.map(([id, active = true]) => ({ id, active })) });

describe('boardCourts', () => {
  it('เรียงคอร์ท: กำลังเล่น / เพิ่งจบ / ว่าง, ไม่โชว์คอร์ทที่ปิด', () => {
    const games = [G('g1', 2, { status: 'playing', endedAt: null }), G('g2', 1), G('g0', 3, { endedAt: NOW - RESULT_MS })];
    assert.deepEqual(boardCourts(S([3], [1], [2], [4, false]), games, NOW).courts.map((c) => [c.id, c.kind, c.game?.id ?? null]),
      [[1, 'result', 'g2'], [2, 'play', 'g1'], [3, 'free', null]]);
  });
  it('คอร์ทปิดแต่ยังมีเกมเล่นอยู่ = โชว์', () => {
    assert.equal(boardCourts(S([1, false]), [G('g', 1, { status: 'playing', endedAt: null })], NOW).courts.length, 1);
  });
  it('เกมใหม่เริ่มก่อนครบ 1 นาที → เกมใหม่แทนผลทันที', () => {
    const { courts } = boardCourts(S([1]), [G('old', 1), G('new', 1, { status: 'playing', endedAt: null })], NOW);
    assert.deepEqual([courts[0].kind, courts[0].game.id], ['play', 'new']);
  });
  it('จบ 2 เกมติดกัน → ผลของเกมล่าสุด', () => {
    assert.equal(boardCourts(S([1]), [G('x', 1, { endedAt: NOW - 5000 }), G('y', 1, { endedAt: NOW - 20_000 })], NOW).courts[0].game.id, 'x');
  });
  it('บอกว่าต้องวาดใหม่อีกกี่ ms ผลจึงจะหายตรงเวลา', () => {
    assert.equal(boardCourts(S([1], [2]), [G('x', 1), G('y', 2, { endedAt: NOW - 50_000 })], NOW).next, 10_000);
    assert.equal(boardCourts(S([1]), [], NOW).next, null);
  });
  it('นาฬิกาเครื่องช้ากว่า server เล็กน้อย → ยังเห็นผล และไม่ค้างเกิน 1 นาที', () => {
    const { courts, next } = boardCourts(S([1]), [G('x', 1, { endedAt: NOW + 3000 })], NOW);
    assert.equal(courts[0].kind, 'result');
    assert.equal(next, RESULT_MS);
    assert.equal(boardCourts(S([1]), [G('x', 1, { endedAt: NOW + 600_000 })], NOW).courts[0].kind, 'free');
  });
});

describe('resultOf', () => {
  it('แต้มผู้ชนะขึ้นก่อนเสมอ', () => {
    assert.deepEqual(resultOf(G('g', 1)), { title: 'ชนะ', ids: [['a', 'b']], score: '21–15' });
    assert.deepEqual(resultOf(G('g', 1, { scoreA: 15, scoreB: 21, scoreA2: 18, scoreB2: 21 })), { title: 'ชนะ', ids: [['c', 'd']], score: '21–15, 21–18' });
  });
  it('เสมอ / เลือกผู้ชนะอย่างเดียว / ไม่มีผล', () => {
    assert.deepEqual(resultOf(G('g', 1, { scoreA2: 10, scoreB2: 21 })), { title: 'เสมอ', ids: [['a', 'b'], ['c', 'd']], score: '21–15, 10–21' });
    assert.deepEqual(resultOf(G('g', 1, { scoreA: null, scoreB: null, winner: 'B' })), { title: 'ชนะ', ids: [['c', 'd']], score: null });
    assert.deepEqual(resultOf(G('g', 1, { scoreA: null, scoreB: null })), { title: 'จบเกมแล้ว', ids: [['a', 'b'], ['c', 'd']], score: null });
  });
});

it('จำนวนคอลัมน์ตามจำนวนคอร์ท', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].map(boardCols), [1, 1, 2, 3, 2, 3, 3, 4, 4]);
});

it('สกอร์ระหว่างเกม: ทีละเซ็ต [ทีม A, ทีม B], ยังไม่ใส่ = ว่าง', () => {
  const live = (x) => G('g', 1, { status: 'playing', endedAt: null, scoreA: null, scoreB: null, ...x });
  assert.deepEqual(setsOf(live()), []);
  assert.deepEqual(setsOf(live({ scoreA: 21, scoreB: 17 })), [[21, 17]]);
  assert.deepEqual(setsOf(live({ scoreA: 21, scoreB: 17, scoreA2: 9, scoreB2: 11 })), [[21, 17], [9, 11]]);
});

describe('nextRally: สลับคอร์ทที่ตีโต้ให้ดู', () => {
  it('วนครบทุกคอร์ทที่กำลังเล่น', () => {
    assert.deepEqual([null, 1, 3, 4].map((last) => nextRally([1, 3, 4], last)), [1, 3, 4, 1]);
  });
  it('คอร์ทที่เพิ่งตีจบเกมไปแล้ว → คอร์ทถัดไป', () => assert.equal(nextRally([1, 4], 3), 4));
  it('คอร์ทเดียว = คอร์ทเดิม, ไม่มีเกม = ไม่ตี', () => {
    assert.equal(nextRally([2], 2), 2);
    assert.equal(nextRally([], 2), null);
  });
});
