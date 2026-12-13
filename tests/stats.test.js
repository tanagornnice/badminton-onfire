// Unit tests: js/stats.js — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseScore, isValidScore, gameWinner, resultWinner, playerStats, statsRows, sessionsInRange, SCORE_MAX,
} from '../js/stats.js';

const G = (id, A, B, score = null, status = 'done') => ({
  id, court: 1, teamA: A, teamB: B, status,
  ...(score ? { scoreA: score[0], scoreB: score[1] } : {}),
});

describe('parseScore', () => {
  it('ว่างทั้งคู่ = ข้ามสกอร์ (ok, score null)', () => {
    assert.deepEqual(parseScore('', ''), { ok: true, score: null });
    assert.deepEqual(parseScore('  ', undefined), { ok: true, score: null });
  });
  it('ตัวเลขถูกต้อง → แปลงเป็น int', () => {
    assert.deepEqual(parseScore('21', ' 18 '), { ok: true, score: { scoreA: 21, scoreB: 18 } });
    assert.deepEqual(parseScore(15, 21), { ok: true, score: { scoreA: 15, scoreB: 21 } });
    assert.deepEqual(parseScore('0', '21'), { ok: true, score: { scoreA: 0, scoreB: 21 } });
  });
  it('กรอกช่องเดียว → error', () => {
    assert.equal(parseScore('21', '').ok, false);
    assert.equal(parseScore('', '5').ok, false);
  });
  it('เสมอ → error', () => {
    const r = parseScore('20', '20');
    assert.equal(r.ok, false);
    assert.match(r.error, /เสมอ/);
  });
  it('ไม่ใช่จำนวนเต็ม / ติดลบ / เกินเพดาน → error', () => {
    for (const [a, b] of [['21.5', '10'], ['-1', '21'], ['abc', '21'], ['21', String(SCORE_MAX + 1)], ['1e1', '21']]) {
      assert.equal(parseScore(a, b).ok, false, `${a}-${b}`);
    }
  });
  it('เพดานพอดียังผ่าน', () => {
    assert.equal(parseScore(String(SCORE_MAX), '0').ok, true);
  });
});

describe('isValidScore / gameWinner', () => {
  it('ไม่มีสกอร์ → winner null', () => {
    assert.equal(isValidScore(G('g', ['a', 'b'], ['c', 'd'])), false);
    assert.equal(gameWinner(G('g', ['a', 'b'], ['c', 'd'])), null);
  });
  it('scoreA/scoreB = null → ไม่มีสกอร์', () => {
    assert.equal(gameWinner({ ...G('g', ['a', 'b'], ['c', 'd']), scoreA: null, scoreB: null }), null);
  });
  it('ทีมที่แต้มมากกว่าชนะ', () => {
    assert.equal(gameWinner(G('g', ['a', 'b'], ['c', 'd'], [21, 18])), 'A');
    assert.equal(gameWinner(G('g', ['a', 'b'], ['c', 'd'], [19, 21])), 'B');
  });
  it('ข้อมูลเสียหาย (เสมอ/ไม่ใช่ตัวเลข) → ไม่นับ', () => {
    assert.equal(gameWinner(G('g', ['a', 'b'], ['c', 'd'], [21, 21])), null);
    assert.equal(gameWinner({ ...G('g', ['a', 'b'], ['c', 'd']), scoreA: '21', scoreB: 5 }), null);
  });
});

describe('resultWinner', () => {
  it('สกอร์ถูกต้อง → ผู้ชนะจากสกอร์', () => {
    assert.equal(resultWinner({ scoreA: 21, scoreB: 15 }), 'A');
    assert.equal(resultWinner({ scoreA: 15, scoreB: 21 }), 'B');
  });
  it('ไม่มีสกอร์ → ใช้ winner', () => {
    assert.equal(resultWinner({ winner: 'B' }), 'B');
    assert.equal(resultWinner({ winner: 'A' }), 'A');
  });
  it('ไม่มีทั้งคู่ / winner ไม่ใช่ A|B → null', () => {
    assert.equal(resultWinner({}), null);
    assert.equal(resultWinner({ winner: 'X' }), null);
  });
  it('gameWinner เดิมยังคิดจากสกอร์อย่างเดียว', () => {
    assert.equal(gameWinner({ winner: 'A' }), null);
  });
});

describe('playerStats จาก winner (ไม่มีสกอร์)', () => {
  const s = playerStats([{ status: 'done', teamA: ['a', 'b'], teamB: ['c', 'd'], winner: 'A' }]);
  it('นับชนะ/แพ้/scored แต่ไม่บวกแต้ม', () => {
    assert.deepEqual(
      { w: s.get('a').wins, n: s.get('a').scored, pf: s.get('a').pointsFor, pa: s.get('a').pointsAgainst },
      { w: 1, n: 1, pf: 0, pa: 0 },
    );
    assert.deepEqual({ l: s.get('c').losses, n: s.get('c').scored, pf: s.get('c').pointsFor }, { l: 1, n: 1, pf: 0 });
  });
});

describe('playerStats', () => {
  const games = [
    G('g1', ['a', 'b'], ['c', 'd'], [21, 18]),
    G('g2', ['a', 'c'], ['b', 'd'], [15, 21]),
    G('g3', ['a', 'd'], ['b', 'c']),                     // ไม่มีสกอร์
    G('g4', ['a', 'b'], ['c', 'd'], [21, 10], 'playing'), // ยังไม่จบ → ไม่นับ
  ];
  const s = playerStats(games);

  it('นับเกมที่ done ทั้งหมด (รวมเกมไม่มีสกอร์)', () => {
    assert.equal(s.get('a').games, 3);
    assert.equal(s.get('d').games, 3);
  });
  it('ชนะ/แพ้ นับเฉพาะเกมที่มีสกอร์', () => {
    assert.deepEqual(
      { w: s.get('a').wins, l: s.get('a').losses, n: s.get('a').scored },
      { w: 1, l: 1, n: 2 },
    );
    assert.deepEqual({ w: s.get('b').wins, l: s.get('b').losses }, { w: 2, l: 0 });
    assert.deepEqual({ w: s.get('c').wins, l: s.get('c').losses }, { w: 0, l: 2 });
  });
  it('แต้มได้–เสีย', () => {
    // a: g1 ได้ 21 เสีย 18, g2 ได้ 15 เสีย 21
    assert.equal(s.get('a').pointsFor, 36);
    assert.equal(s.get('a').pointsAgainst, 39);
    // b: g1 21/18, g2 21/15
    assert.equal(s.get('b').pointsFor, 42);
    assert.equal(s.get('b').pointsAgainst, 33);
  });
  it('excludeGuests ตัดคนที่ id ขึ้นต้น guest_', () => {
    const m = playerStats([G('g1', ['a', 'guest_x'], ['c', 'd'], [21, 5])], { excludeGuests: true });
    assert.equal(m.has('guest_x'), false);
    assert.equal(m.get('a').wins, 1);
  });
  it('ไม่ excludeGuests → แขกอยู่ในผล', () => {
    const m = playerStats([G('g1', ['a', 'guest_x'], ['c', 'd'], [21, 5])]);
    assert.equal(m.get('guest_x').wins, 1);
  });
  it('ไม่มีเกม → Map ว่าง', () => {
    assert.equal(playerStats([]).size, 0);
  });
});

describe('statsRows', () => {
  it('ใส่ชื่อ + %ชนะ + ส่วนต่างแต้ม แล้วเรียง ชนะ → %ชนะ → เกม → ชื่อ', () => {
    const games = [
      G('g1', ['a', 'b'], ['c', 'd'], [21, 18]),
      G('g2', ['a', 'c'], ['b', 'd'], [15, 21]),
      G('g3', ['a', 'd'], ['b', 'c']),
    ];
    // a กับ d เสมอกันทุกเกณฑ์ → ตัดสินด้วยชื่อ (ก มาก่อน ข)
    const names = new Map([['a', 'กอล์ฟ'], ['b', 'บี'], ['c', 'ซี'], ['d', 'ขวัญ']]);
    const rows = statsRows(playerStats(games), names);
    assert.deepEqual(rows.map((r) => r.id), ['b', 'a', 'd', 'c']);
    const b = rows[0];
    assert.equal(b.name, 'บี');
    assert.equal(b.winRate, 100);
    assert.equal(b.diff, 9);
    assert.equal(rows.find((r) => r.id === 'c').winRate, 0);
  });
  it('ยังไม่มีเกมที่มีสกอร์ → winRate null และอยู่ท้าย', () => {
    const games = [G('g1', ['a', 'b'], ['c', 'd'], [21, 18]), G('g2', ['e', 'f'], ['g', 'h'])];
    const rows = statsRows(playerStats(games), new Map());
    const e = rows.find((r) => r.id === 'e');
    assert.equal(e.winRate, null);
    assert.equal(rows.at(-1).winRate, null);
  });
  it('ไม่รู้ชื่อ → ใช้ id แทน', () => {
    const rows = statsRows(playerStats([G('g1', ['a', 'b'], ['c', 'd'], [21, 1])]), new Map());
    assert.equal(rows.find((r) => r.id === 'a').name, 'a');
  });
  it('%ชนะ ปัดเป็นจำนวนเต็ม', () => {
    const games = [
      G('g1', ['a', 'b'], ['c', 'd'], [21, 1]),
      G('g2', ['a', 'c'], ['b', 'd'], [1, 21]),
      G('g3', ['a', 'd'], ['b', 'c'], [21, 1]),
    ];
    const a = statsRows(playerStats(games), new Map()).find((r) => r.id === 'a');
    assert.equal(a.winRate, 67);
  });
});

describe('sessionsInRange', () => {
  const S = [
    { id: 'nov', date: '2026-11-28', startTime: '17:00' },
    { id: 'd1', date: '2026-12-06', startTime: '17:00' },
    { id: 'd2a', date: '2026-12-13', startTime: '09:00' },
    { id: 'd2b', date: '2026-12-13', startTime: '17:00' },
    { id: 'jan', date: '2027-01-03', startTime: '17:00' },
    { id: 'bad', date: null },
    { id: 'nodate' },
  ];
  it('month = เฉพาะเดือนเดียวกับวันนี้ เรียงใหม่ → เก่า (วันเดียวกันดูเวลา)', () => {
    assert.deepEqual(sessionsInRange(S, 'month', '2026-12-13').map((s) => s.id), ['d2b', 'd2a', 'd1']);
  });
  it('all = ทุกรอบที่มีวันที่ถูกต้อง', () => {
    assert.deepEqual(sessionsInRange(S, 'all', '2026-12-13').map((s) => s.id), ['jan', 'd2b', 'd2a', 'd1', 'nov']);
  });
  it('เดือนที่ไม่มีรอบ → ว่าง', () => {
    assert.deepEqual(sessionsInRange(S, 'month', '2026-10-01'), []);
  });
});
