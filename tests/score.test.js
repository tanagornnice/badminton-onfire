// Unit test: ข้อความหลังจบเกม (js/views/score.js)
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { endedText } from '../js/views/score.js';

const game = { court: 2, teamA: ['a', 'b'], teamB: ['c', 'd'] };
const names = { a: 'ผู้เล่น1', b: 'ผู้เล่น2', c: 'ผู้เล่น3', d: 'ผู้เล่น4' };
const text = (result) => endedText(game, result, (ids) => ids.map((id) => names[id]).join(' + '), 'คอร์ท 6');

describe('endedText: บอกผลหลังจบเกม', () => {
  it('มีสกอร์ = ผู้ชนะ + สกอร์จากมุมของผู้ชนะ', () => {
    assert.equal(text({ score: { scoreA: 21, scoreB: 15 }, winner: null }), 'ผู้เล่น1 + ผู้เล่น2 ชนะ 21–15');
    assert.equal(text({ score: { scoreA: 15, scoreB: 21 }, winner: null }), 'ผู้เล่น3 + ผู้เล่น4 ชนะ 21–15');
    assert.equal(text({ score: { scoreA: 15, scoreB: 21, scoreA2: 19, scoreB2: 21 }, winner: 'B' }), 'ผู้เล่น3 + ผู้เล่น4 ชนะ 21–15, 21–19');
  });
  it('เลือกฝั่งที่ชนะโดยไม่ใส่สกอร์', () => assert.equal(text({ score: null, winner: 'A' }), 'ผู้เล่น1 + ผู้เล่น2 ชนะ'));
  it('เสมอ', () => assert.equal(text({ score: { scoreA: 21, scoreB: 15, scoreA2: 10, scoreB2: 21 }, winner: 'draw' }), 'คอร์ท 6 เสมอ 1–1'));
  it('ไม่รู้ผล', () => assert.equal(text({ score: null, winner: null }), 'จบเกมคอร์ท 6 แล้ว'));
});
