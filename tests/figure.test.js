// Unit test: ตัวในสนาม (หญิง/ชาย) และ 3 อันดับแรกบนหัวหน้าสถิติ
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FIGURES, figureOf, podium, podiumArt, meArt } from '../js/figure.js';

const rows = (...ids) => ids.map((id, i) => ({ id, points: 30 - i * 3 }));
const members = new Map([['a', { figure: 'f' }], ['b', { figure: 'm' }], ['c', {}], ['d', { figure: 'f' }]]);

describe('figureOf', () => {
  it('ใช้ตัวที่เจ้าของเลือก', () => {
    assert.equal(figureOf({ figure: 'f' }), 'f');
    assert.equal(figureOf({ figure: 'm' }), 'm');
  });
  it('ยังไม่เลือก แขก หรือค่าแปลก = ตัวมาตรฐาน', () => {
    for (const m of [undefined, null, {}, { figure: '' }, { figure: 'toString' }]) assert.equal(figureOf(m), 'm');
  });
  it('ตัวเลือกตรงกับ firestore.rules', () => {
    const rule = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8').match(/get\('figure', ''\) in \[([^\]]*)\]/);
    assert.deepEqual(rule?.[1].match(/\w+/g), Object.keys(FIGURES));
  });
});

describe('podium', () => {
  it('ไม่มีใคร = ว่าง', () => assert.deepEqual(podium([], 'a', members), []));
  it('คนเดียว / สองคน ได้เท่าที่มี', () => {
    assert.deepEqual(podium(rows('a'), null, members), [{ place: 1, id: 'a', figure: 'f', me: false }]);
    assert.deepEqual(podium(rows('a', 'b'), null, members).map((p) => p.id), ['a', 'b']);
  });
  it('ไม่เกิน 3 คน และฉันอยู่อันดับ 3 = คนที่ 3 คือฉัน', () => {
    const p = podium(rows('a', 'b', 'c', 'd'), 'c', members);
    assert.deepEqual(p.map((x) => [x.place, x.figure, x.me]), [[1, 'f', false], [2, 'm', false], [3, 'm', true]]);
  });
  it('ฉันอยู่นอก 3 อันดับ = ไม่มีใครเป็นฉัน', () => {
    assert.ok(podium(rows('a', 'b', 'c', 'd'), 'd', members).every((p) => !p.me));
  });
  it('คนที่ยังไม่มีแต้มไม่ขึ้น', () => {
    assert.deepEqual(podium([{ id: 'a', points: 3 }, { id: 'b', points: 0 }, { id: 'c', points: null }], null, members).map((p) => p.id), ['a']);
  });
});

describe('ภาพที่ใช้', () => {
  it('ส้ม = ฉันเท่านั้น คนอื่นขาว อันดับ 3 น้ำเงิน', () => {
    const people = podium(rows('a', 'b', 'c'), 'a', members);
    assert.deepEqual(people.map(podiumArt), ['pod-1-f-o', 'pod-2-m-w', 'pod-3-m-n']);
    assert.equal(podiumArt({ place: 3, figure: 'f', me: true }), 'pod-3-f-o');
  });
  it('โปรไฟล์ฉัน = ส้ม ของเพื่อน = ขาว', () => {
    assert.equal(meArt('f', true), 'me-f-o');
    assert.equal(meArt('m', false), 'me-m-w');
  });
});
