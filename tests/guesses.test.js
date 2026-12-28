import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GUESS_MS, guessLeft, canGuess, splitOf, splitText, guessRows, bestGuessLine } from '../js/guesses.js';

const T = 1_000_000_000;
const game = (x = {}) => ({ id: 'g1', teamA: ['a', 'b'], teamB: ['c', 'd'], status: 'playing', startedAt: new Date(T), scoreA: null, scoreB: null, ...x });
const done = (id, a, b, x = {}) => game({ id, status: 'done', scoreA: a, scoreB: b, ...x });
const names = new Map([['m1', 'หนึ่ง'], ['m2', 'สอง'], ['m3', 'สาม'], ['m4', 'สี่']]);
const G = (id, picks) => ({ id, picks });

describe('คนทาย บน/ล่าง', () => {
  it('A อยู่บน; สลับฝั่งแล้วคนทายต้องสลับตาม', () => {
    assert.equal(splitText({ A: 5, B: 3 }), 'บน 5 · ล่าง 3');
    assert.equal(splitText({ A: 5, B: 3 }, true), 'บน 3 · ล่าง 5');
  });
  it('ไม่มีคนทาย = null', () => assert.equal(splitText({ A: 0, B: 0 }), null));
});

describe('ทายผลข้างสนาม', () => {
  it('ทายได้ 5 นาทีแรก', () => {
    assert.equal(guessLeft(game(), T), GUESS_MS);
    assert.equal(guessLeft(game(), T + GUESS_MS - 1), 1);
    assert.equal(guessLeft(game(), T + GUESS_MS), 0);
  });
  it('นาฬิกาเครื่องช้ากว่า → ไม่เกิน 5 นาที', () => assert.equal(guessLeft(game(), T - 60_000), GUESS_MS));
  it('มีสกอร์แล้ว / จบแล้ว / ยังไม่รู้เวลาเริ่ม → ปิดทาย', () => {
    assert.equal(guessLeft(game({ scoreA: 21, scoreB: 5 }), T), 0);
    assert.equal(guessLeft(game({ status: 'done' }), T), 0);
    assert.equal(guessLeft(game({ startedAt: null }), T), 0);
  });
  it('ใครทายได้', () => {
    const e = (x) => ({ id: 'm1', status: 'arrived', isGuest: false, ...x });
    assert.equal(canGuess(e(), game()), true);
    assert.equal(canGuess(e({ status: 'resting' }), game()), true);
    for (const x of [{ status: 'signed' }, { status: 'left' }, { isGuest: true }, { id: 'a' }, { id: 'd' }]) assert.equal(canGuess(e(x), game()), false);
    assert.equal(canGuess(undefined, game()), false);
  });
  it('นับคนแต่ละฝั่ง', () => {
    assert.deepEqual(splitOf([G('m1', { g1: 'A' }), G('m2', { g1: 'B', g2: 'A' }), G('m3', { g1: 'A' }), G('m4')], 'g1'), { A: 2, B: 1 });
  });
  it('อันดับ: ถูกมากสุด แล้วผิดน้อยกว่า; เสมอ/ไม่มีผล/ยังเล่นอยู่ ไม่นับ', () => {
    const games = [done('g1', 21, 5), done('g2', 5, 21), done('g3', 21, 5, { scoreA2: 5, scoreB2: 21 }), done('g4', null, null), game({ id: 'g5' })];
    const rows = guessRows([
      G('m1', { g1: 'A', g2: 'A', g3: 'A', g4: 'A', g5: 'A' }), G('m2', { g1: 'A' }), G('m3', { g1: 'A', g2: 'B' }), G('m4', { g3: 'A' }), G('ลบแล้ว', { g1: 'A' }),
    ], games, names);
    assert.deepEqual(rows.map((r) => [r.id, r.right, r.total]), [['m3', 2, 2], ['m2', 1, 1], ['m1', 1, 2]]);
  });
  it('บรรทัด LINE: ร่วมกันได้, ไม่มีใครถูก = ไม่มีบรรทัด', () => {
    const games = [done('g1', 21, 5)];
    assert.equal(bestGuessLine([G('m1', { g1: 'A' }), G('m2', { g1: 'B' })], games, names), 'ทายแม่นสุด: หนึ่ง (ถูก 1 จาก 1)');
    assert.equal(bestGuessLine(['m1', 'm2', 'm3', 'm4'].map((m) => G(m, { g1: 'A' })), games, names).includes('และอีก 1 คน (ถูก 1 จาก 1)'), true);
    assert.equal(bestGuessLine([G('m2', { g1: 'B' })], games, names), null);
    assert.equal(bestGuessLine([], games, names), null);
  });
  it('เวลาปิดทายตรงกับ firestore.rules', () => {
    const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
    assert.equal(Number(/startedAt \+ duration\.value\((\d+), 'm'\)/.exec(rules)?.[1]) * 60_000, GUESS_MS);
  });
});
