import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { nightFacts } from '../js/highlights.js';
import { nightLayout, starLines } from '../js/night-image.js';
import { FOOT } from '../js/card-canvas.js';

let at = 0;
const G = (a, b, s = [], x = {}) => ({
  id: `g${at += 1}`, teamA: [...a], teamB: [...b], status: 'done', endedAt: at,
  ...Object.fromEntries(['scoreA', 'scoreB', 'scoreA2', 'scoreB2'].map((k, i) => [k, s[i] ?? null])), ...x,
});
const entries = ['a', 'b', 'c', 'd', 'e', 'f', 'guest_1'].map((id) => ({ id, name: id.toUpperCase(), status: 'left', arrivedAt: 1 }));
const facts = (games, x = {}) => nightFacts({ groupName: 'ทดสอบ', session: { date: '2026-12-17' }, entries, games, ...x });

describe('nightFacts', () => {
  it('ไม่มีเกมที่มีผล = ไม่มีรูป', () => {
    assert.equal(facts([]), null);
    assert.equal(facts([G('ab', 'cd'), G('ab', 'cd', [21, 5], { status: 'playing' })]), null);
  });
  it('หัวการ์ด: จำนวนเกมที่จบและคนที่มา', () => {
    const f = facts([G('ab', 'cd', [21, 5]), G('ab', 'cd')]);
    assert.deepEqual([f.groupName, f.date, f.games, f.people], ['ทดสอบ', '2026-12-17', 2, 7]);
  });
  it('ตัวเด็ด: แต้มก่อน แล้วผลต่างสกอร์; เท่ากันหมด = ร่วมกัน', () => {
    assert.deepEqual(facts([G('ab', 'cd', [21, 5]), G('ac', 'bd', [21, 19])]).star, { ids: ['a'], names: ['A'], wins: 2, draws: 0, losses: 0 });
    assert.deepEqual(facts([G('ab', 'cd', [21, 5])]).star.names, ['A', 'B']);
    // ชนะ 1 แพ้ 2 (3 แต้ม) ไม่ชนะ เสมอ 1 ชนะ 1 (4 แต้ม)
    const f = facts([G('ab', 'cd', [21, 1]), G('ef', 'ab', [21, 2]), G('ef', 'cd', [21, 9, 9, 21])]);
    assert.deepEqual(f.star, { ids: ['e', 'f'], names: ['E', 'F'], wins: 1, draws: 1, losses: 0 });
  });
  it('คู่มาแรง: อย่างน้อย 2 เกม ชนะเท่ากันดูแพ้น้อยกว่า', () => {
    assert.equal(facts([G('ab', 'cd', [21, 5])]).pair, null);
    const games = [G('ab', 'cd', [21, 5]), G('ba', 'cd', [21, 5]), G('ab', 'cd', [5, 21]), G('ef', 'cd', [21, 5]), G('fe', 'cd', [21, 5])];
    assert.deepEqual(facts(games).pair, { pairs: [['E', 'F']], wins: 2, games: 2 });   // ab ก็ชนะ 2 แต่แพ้ 1
  });
  it('คู่มาแรงเท่ากัน = ขึ้นทั้งคู่, แขกนับด้วย', () => {
    const f = facts([G('ab', 'cd', [21, 5]), G('ab', 'cd', [21, 5]), G(['e', 'guest_1'], 'cd', [21, 5]), G(['guest_1', 'e'], 'cd', [21, 5])]);
    assert.deepEqual(f.pair, { pairs: [['A', 'B'], ['E', 'GUEST_1']], wins: 2, games: 2 });
  });
  it('เกมสูสี: ห่างเฉลี่ยต่อเซ็ตน้อยสุด, แต้มผู้ชนะขึ้นก่อน', () => {
    const f = facts([G('ab', 'cd', [21, 5, 5, 21]), G('ab', 'ef', [20, 22]), G('ab', 'cd', [21, 18, 21, 18])]);
    assert.deepEqual(f.close, { title: 'ชนะ', teams: [['E', 'F'], ['A', 'B']], sets: ['22–20'] });
    assert.deepEqual(facts([G('ab', 'cd', [21, 19, 19, 21])]).close, { title: 'เสมอ', teams: [['A', 'B'], ['C', 'D']], sets: ['21–19', '19–21'] });
  });
  it('เกมสูสีห่างเท่ากัน → แต้มรวมเยอะกว่า', () => {
    assert.deepEqual(facts([G('ab', 'cd', [25, 23]), G('ef', 'cd', [21, 19])]).close.sets, ['25–23']);
  });
  it('มีแต่ผู้ชนะ ไม่มีสกอร์ → ไม่มีช่องเกมสูสี', () => {
    const f = facts([G('ab', 'cd', [], { winner: 'A' })]);
    assert.equal(f.close, null);
    assert.equal(f.star.wins, 1);
  });
  it('ล้างตา: ชื่อไม่ซ้ำ, ไม่มี = null', () => {
    const games = [G('ab', 'cd', [21, 5])];
    assert.equal(facts(games).revenged, null);
    assert.deepEqual(facts(games, { revenged: new Map([['x', ['a']], ['y', ['a', 'b']]]) }).revenged, ['A', 'B']);
  });
});

describe('การ์ดไฮไลต์', () => {
  const win = { winner: 'A' };
  const nights = {
    'ครบทุกช่อง': facts([G('ab', 'cd', [21, 5]), G('ab', 'cd', [21, 19, 19, 21]), G('ab', 'cd', [21, 9])], { revenged: new Map([['x', ['a']]]) }),
    'ไม่มีใครล้างตา': facts([G('ab', 'cd', [21, 5]), G('ab', 'cd', [21, 9])]),
    'คู่มาแรงอย่างเดียว': facts([G('ab', 'cd', [], win), G('ab', 'cd', [], win)]),
    'กดแค่ผู้ชนะ ไม่มีคู่ซ้ำ': facts([G('ab', 'cd', [], win)]),
  };
  const all = Object.values(nights).map(nightLayout);
  it('ตัวเด็ดอยู่บนภาพแล้ว ไม่ขึ้นซ้ำข้างล่าง', () => {
    assert.deepEqual(all.map((l) => l.blocks.map((b) => b.label)), [['คู่มาแรง', 'เกมสูสีที่สุด', 'ล้างตาสำเร็จ'], ['คู่มาแรง', 'เกมสูสีที่สุด'], ['คู่มาแรง'], []]);
  });
  it('ช่องข้างล่างไม่ล้นทับแถบล่าง', () => {
    for (const { heights, sheet } of all) assert.ok(sheet + heights.reduce((t, x) => t + x, 0) <= FOOT, String(heights));
  });
  it('คืนที่มีช่องน้อย ภาพสูงขึ้นแทนการเหลือที่ว่าง', () => {
    const tops = all.map((l) => l.sheet);
    assert.deepEqual(tops, [...tops].sort((x, y) => x - y));
    assert.ok(tops[3] > tops[0] + 200);
  });
  it('ได้ร่วมกัน: 2 คนขึ้นชื่อครบ มากกว่านั้นบอกจำนวน', () => {
    assert.deepEqual(starLines(['A']), ['A']);
    assert.deepEqual(starLines(['A', 'B']), ['A', 'B']);
    assert.deepEqual(starLines(['A', 'B', 'C']), ['A', 'และอีก 2 คน']);
  });
});
