import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createStories } from '../js/stories.js';
import { roundTally } from '../js/tally.js';

const names = (id) => `[${id}]`;
let at = 0;
/** r: 'A' | 'B' | 'draw' | null (ไม่มีผล) */
const G = (a, b, r, x = {}) => {
  at += 1;
  const score = { A: { scoreA: 21, scoreB: 9 }, B: { scoreA: 9, scoreB: 21 }, draw: { scoreA: 21, scoreB: 9, scoreA2: 9, scoreB2: 21 } }[r] ?? {};
  return { id: `g${at}`, teamA: a, teamB: b, status: 'done', endedAt: at, ...score, ...x };
};
const times = (n, f) => Array.from({ length: n }, f);
const round = (date, games, x = {}) => ({ id: `s${date}`, date, startTime: '17:00', status: 'closed', tally: roundTally([], games), ...x });
const NOW = { id: 'now', date: '2026-12-17', startTime: '17:00' };
const story = (past, tonight, a, b) => {
  const s = createStories(past, NOW, tonight).storyOf(a, b, names);
  return s && { kind: s.kind, text: s.parts.join(' ') };
};

describe('เรื่องเล่าของเกม', () => {
  const lost = (n) => times(n, (_, i) => G(['a', `x${i}`], ['b', `y${i}`], 'B'));

  it('ล้างตา: แพ้คนเดิมติดกัน 3 เกม (2 เกม = ยังไม่ขึ้น) อยู่ฝั่งไหนก็ได้', () => {
    assert.equal(story([round('2026-12-10', lost(2))], [], ['a', 'c'], ['b', 'd']), null);
    const past = [round('2026-12-10', lost(3))];
    assert.deepEqual(story(past, [], ['a', 'c'], ['b', 'd']), { kind: 'revenge', text: '[a] ขอแก้มือ [b] หลังแพ้มา 3 เกมติด' });
    assert.equal(story(past, [], ['b', 'd'], ['c', 'a']).text, '[a] ขอแก้มือ [b] หลังแพ้มา 3 เกมติด');
    assert.equal(story(past, [], ['a', 'b'], ['c', 'd']), null);   // อยู่ทีมเดียวกัน
  });
  it('นับข้ามรอบรวมคืนนี้ และเรียงตามวันที่ ไม่ใช่ลำดับที่ส่งมา', () => {
    const win = G(['a', 'c'], ['b', 'd'], 'A');
    const past = [round('2026-12-10', lost(2)), round('2026-12-03', [win])];
    assert.match(story(past, lost(1), ['a', 'c'], ['b', 'd']).text, /3 เกมติด/);
  });
  it('ชนะหรือเสมอ = เริ่มนับใหม่, ไม่มีผล = ข้าม', () => {
    for (const [r, want] of [['A', null], ['draw', null], [null, 'revenge']]) {
      const s = story([round('2026-12-10', [...lost(3), G(['a', 'm'], ['b', 'n'], r)])], [], ['a', 'c'], ['b', 'd']);
      assert.equal(s?.kind ?? null, want);
    }
  });
  it('หลายคนพร้อมกัน → เอาที่แพ้ติดกันนานสุด', () => {
    const past = [round('2026-12-10', [...lost(3), ...times(4, (_, i) => G(['c', `p${i}`], ['d', `q${i}`], 'B'))])];
    assert.equal(story(past, [], ['a', 'c'], ['b', 'd']).text, '[c] ขอแก้มือ [d] หลังแพ้มา 4 เกมติด');
  });
  it('คู่แรง: ชนะด้วยกันติดกัน 3 เกม และล้างตามาก่อน', () => {
    const hot = times(3, (_, i) => G(['e', 'f'], [`x${i}`, `y${i}`], 'A'));
    assert.deepEqual(story([round('2026-12-10', hot)], [], ['g', 'h'], ['f', 'e']), { kind: 'hot', text: '[f] + [e] ชนะมา 3 เกมติด' });
    assert.equal(story([round('2026-12-10', hot)], [G(['e', 'f'], ['g', 'h'], 'B')], ['e', 'f'], ['g', 'h']), null);
    assert.equal(story([round('2026-12-10', [...hot, ...lost(3)])], [], ['a', 'c'], ['b', 'd']).kind, 'revenge');
  });
  it('ลุ้นเหรียญเครื่องร้อน: ชนะมา 4 หรือ 9 เกมติด และยังไม่เคยได้ระดับนั้น', () => {
    const wins = (n) => times(n, (_, i) => G(['a', `x${i}`], [`y${i}`, `z${i}`], 'A'));
    const s = (games) => story([round('2026-12-10', games)], [], ['a', 'c'], ['b', 'd']);
    assert.equal(s(wins(3)), null);
    assert.deepEqual(s(wins(4)), { kind: 'badge', text: '[a] ชนะอีกเกมเดียว ได้เหรียญเครื่องร้อน' });
    assert.equal(s(wins(5)), null);
    assert.equal(s([...wins(5), ...lost(1), ...wins(4)]), null);   // เคยได้แล้ว
    assert.equal(s(wins(9)).text, '[a] ชนะอีกเกมเดียว ได้เหรียญเครื่องร้อน 10 เกม');
  });
  it('คู่ใหม่: ไม่เคยคู่กัน และเล่นมาแล้วคนละ 10 เกม', () => {
    const played = (n) => times(n, (_, i) => G(['a', `x${i}`], ['b', `y${i}`], i % 2 ? 'A' : 'B'));
    assert.equal(story([round('2026-12-10', played(9))], [], ['a', 'b'], ['c', 'd']), null);
    const past = [round('2026-12-10', played(10))];
    assert.deepEqual(story(past, [], ['a', 'b'], ['c', 'd']), { kind: 'new', text: '[a] + [b] คู่กันครั้งแรก' });
    assert.equal(story(past, [G(['a', 'b'], ['c', 'd'], null)], ['a', 'b'], ['c', 'd']), null);
  });
  it('แขกไม่อยู่ในเรื่องเล่า', () => {
    const past = [round('2026-12-10', [...times(3, () => G(['a', 'guest_1'], ['guest_2', 'c'], 'B')), ...times(12, (_, i) => G(['guest_1', `m${i}`], ['guest_2', `n${i}`], i % 2 ? 'A' : 'B'))])];
    assert.equal(story(past, [], ['e', 'a'], ['guest_2', 'f']), null);
    assert.equal(story(past, [], ['guest_1', 'guest_2'], ['e', 'f']), null);
    assert.equal(story([round('2026-12-10', times(4, () => G(['a', 'guest_1'], ['e', 'f'], 'A')))], [], ['a', 'guest_1'], ['x', 'y']).kind, 'badge');   // ไม่ใช่คู่แรง
  });
  it('ไม่นับรอบนี้เองและรอบที่เล่นทีหลัง', () => {
    assert.equal(story([round('2026-12-17', lost(3), { id: 'now' }), round('2026-12-24', lost(3))], [], ['a', 'c'], ['b', 'd']), null);
  });
  it('เกมที่กำลังเล่นไม่นับ', () => {
    const tonight = [...lost(2), { ...lost(1)[0], status: 'playing' }];
    assert.equal(story([], tonight, ['a', 'c'], ['b', 'd']), null);
  });
});

describe('ล้างตาสำเร็จ', () => {
  it('เฉพาะเกมคืนนี้ที่ชนะคนที่เคยแพ้ติดกัน 3 เกม ณ ตอนนั้น', () => {
    const past = [round('2026-12-10', times(3, (_, i) => G(['a', `x${i}`], ['b', `y${i}`], 'B')))];
    const back = G(['c', 'a'], ['b', 'd'], 'A');
    const again = G(['c', 'a'], ['b', 'd'], 'A');
    const s = createStories(past, NOW, [again, back]);   // ลำดับที่ส่งมาไม่สำคัญ
    assert.deepEqual([...s.revenged], [[back.id, ['a']]]);
    assert.equal(createStories(past, NOW, [G(['a', 'c'], ['b', 'd'], 'draw')]).revenged.size, 0);
  });
  it('แพ้ทั้งคู่ของอีกฝั่งมา → ชื่อไม่ซ้ำ', () => {
    const past = [round('2026-12-10', times(3, () => G(['a', 'c'], ['b', 'd'], 'B')))];
    const g = G(['a', 'c'], ['b', 'd'], 'A');
    assert.deepEqual(createStories(past, NOW, [g]).revenged.get(g.id), ['a', 'c']);
  });
});
