// Unit tests: js/stats.js — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseScore, isValidScore, gameWinner, resultWinner, playerStats, statsRows, rankLead, sessionsInRange, statsFromOf, SCORE_MAX,
  parseSets, hasSet2, gameResult, sessionResultLine, shuttleUsageLine,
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
  it('ใส่ชื่อ + แต้ม + ผลต่างสกอร์ แล้วเรียง แต้ม → ผลต่าง → ชนะ → เกม → ชื่อ', () => {
    const games = [
      G('g1', ['a', 'b'], ['c', 'd'], [21, 18]),
      G('g2', ['a', 'c'], ['b', 'd'], [15, 21]),
      G('g3', ['a', 'd'], ['b', 'c']),
    ];
    const names = new Map([['a', 'กอล์ฟ'], ['b', 'บี'], ['c', 'ซี'], ['d', 'ขวัญ']]);
    const rows = statsRows(playerStats(games), names);
    // a: 21-18, 15-21 = −3 / d: 18-21, 21-15 = +3 → แต้มเท่ากัน ผลต่างดีกว่ามาก่อน
    assert.deepEqual(rows.map((r) => r.id), ['b', 'd', 'a', 'c']);
    assert.deepEqual(rows.map((r) => r.points), [6, 3, 3, 0]);
    const b = rows[0];
    assert.equal(b.name, 'บี');
    assert.equal(b.winRate, 100);
    assert.equal(b.diff, 9);
    assert.equal(rows.find((r) => r.id === 'c').winRate, 0);
  });
  it('ชนะ 3 เสมอ 1 แพ้ 0 — %ชนะ ไม่มีผลกับอันดับ (2026-12-16)', () => {
    // x: ชนะ 2 แพ้ 2 = 6 / y: ชนะ 1 = 3 (100%) / z: ชนะ 1 เสมอ 1 = 4 → x, z, y
    const games = [
      G('g1', ['x', 'p'], ['q', 'r'], [21, 10]), G('g2', ['x', 'p'], ['q', 'r'], [21, 10]),
      G('g3', ['x', 'p'], ['q', 'r'], [10, 21]), G('g4', ['x', 'p'], ['q', 'r'], [10, 21]),
      G('g5', ['y', 's'], ['t', 'u'], [21, 10]),
      G('g6', ['z', 'v'], ['w', 'k'], [21, 10]),
      { ...G('g7', ['z', 'v'], ['w', 'k'], [15, 12]), scoreA2: 10, scoreB2: 15 },
    ];
    const ids = statsRows(playerStats(games), new Map()).map((r) => r.id).filter((id) => ['x', 'y', 'z'].includes(id));
    assert.deepEqual(ids, ['x', 'z', 'y']);
  });
  it('แต้มและผลต่างเท่ากันหมด → ตัดสินด้วยชื่อ', () => {
    const names = new Map([['a', 'ขวัญ'], ['b', 'กอล์ฟ']]);
    const rows = statsRows(playerStats([G('g1', ['a', 'b'], ['c', 'd'], [21, 18])]), names);
    assert.deepEqual(rows.slice(0, 2).map((r) => r.id), ['b', 'a']);
  });
  it('ยังไม่มีเกมที่มีสกอร์ → แต้ม null และอยู่ท้าย แม้คนอื่นแพ้จนผลต่างติดลบ', () => {
    const games = [G('g1', ['a', 'b'], ['c', 'd'], [21, 18]), G('g2', ['e', 'f'], ['g', 'h'])];
    const rows = statsRows(playerStats(games), new Map());
    const e = rows.find((r) => r.id === 'e');
    assert.equal(e.winRate, null);
    assert.equal(e.points, null);
    assert.ok(rows.slice(0, 4).every((r) => r.points != null));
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
  it('รีเซ็ตสถิติ (from) → นับเฉพาะรอบตั้งแต่วันนั้น รวมวันนั้นด้วย', () => {
    assert.deepEqual(sessionsInRange(S, 'all', '2026-12-13', '2026-12-13').map((s) => s.id), ['jan', 'd2b', 'd2a']);
    assert.deepEqual(sessionsInRange(S, 'month', '2026-12-13', '2026-12-07').map((s) => s.id), ['d2b', 'd2a']);
    assert.deepEqual(sessionsInRange(S, 'month', '2026-12-13', '2026-12-14'), []);
    assert.equal(sessionsInRange(S, 'all', '2026-12-13', null).length, 5);
  });
  it('ซีซันเก่า (to) → ไม่รวมวันเริ่มของซีซันถัดไป', () => {
    assert.deepEqual(sessionsInRange(S, 'all', '2026-12-13', '2026-12-01', '2026-12-13').map((s) => s.id), ['d1']);
    assert.deepEqual(sessionsInRange(S, 'all', '2026-12-13', null, '2026-12-06').map((s) => s.id), ['nov']);
  });
  it('statsFromOf: ไม่มี/ผิดรูปแบบ → null (นับทั้งหมด)', () => {
    assert.equal(statsFromOf({ statsFrom: '2026-12-16' }), '2026-12-16');
    for (const c of [null, {}, { statsFrom: null }, { statsFrom: '' }, { statsFrom: '16/12/2026' }]) assert.equal(statsFromOf(c), null);
  });
});

// ── 2 เซ็ต + เสมอ (2026-12-14) ──
describe('parseSets', () => {
  it('parseSets one set', () => {
    assert.deepEqual(parseSets(['15', '12'], null), { ok: true, score: { scoreA: 15, scoreB: 12 } });
  });
  it('parseSets two sets', () => {
    assert.deepEqual(parseSets(['15', '12'], ['10', '15']),
      { ok: true, score: { scoreA: 15, scoreB: 12, scoreA2: 10, scoreB2: 15 } });
  });
  it('parseSets blank set2 ignored', () => {
    assert.deepEqual(parseSets(['15', '12'], ['', '']), { ok: true, score: { scoreA: 15, scoreB: 12 } });
  });
  it('parseSets ไม่มีสกอร์ทั้งคู่ = null', () => {
    assert.deepEqual(parseSets(['', ''], ['', '']), { ok: true, score: null });
  });
  it('parseSets set2 without set1', () => {
    assert.deepEqual(parseSets(['', ''], ['15', '10']), { ok: false, error: 'กรอกเซ็ตที่ 1 ก่อน' });
  });
  it('parseSets set2 tie', () => {
    const r = parseSets(['15', '12'], ['14', '14']);
    assert.equal(r.ok, false);
    assert.ok(r.error.startsWith('เซ็ตที่ 2: '), r.error);
  });
  it('parseSets set1 error ส่งต่อ', () => {
    assert.equal(parseSets(['15', '15'], null).ok, false);
  });
});

describe('gameResult / hasSet2', () => {
  it('เซ็ตเดียว / 2 เซ็ต / ไม่มีสกอร์', () => {
    assert.equal(gameResult({ scoreA: 15, scoreB: 12 }), 'A');
    assert.equal(gameResult({ scoreA: 15, scoreB: 12, scoreA2: 10, scoreB2: 15 }), 'draw');
    assert.equal(gameResult({ scoreA: 15, scoreB: 12, scoreA2: 15, scoreB2: 9 }), 'A');
    assert.equal(gameResult({ scoreA: 3, scoreB: 15, scoreA2: 8, scoreB2: 15 }), 'B');
    assert.equal(gameResult({ winner: 'B' }), 'B');
    assert.equal(gameResult({}), null);
  });
  it('เซ็ต 2 ไม่ถูกต้อง (null/เท่ากัน) → ไม่นับเซ็ต 2', () => {
    assert.equal(hasSet2({ scoreA: 15, scoreB: 12, scoreA2: null, scoreB2: null }), false);
    assert.equal(hasSet2({ scoreA: 15, scoreB: 12, scoreA2: 9, scoreB2: 9 }), false);
    assert.equal(hasSet2({ scoreA: 15, scoreB: 12, scoreA2: 9, scoreB2: 15 }), true);
    assert.equal(gameResult({ scoreA: 15, scoreB: 12, scoreA2: null, scoreB2: null }), 'A');
  });
  it('resultWinner draw is null', () => {
    assert.equal(resultWinner({ scoreA: 15, scoreB: 12, scoreA2: 10, scoreB2: 15, winner: 'draw' }), null);
  });
});

describe('playerStats เสมอ', () => {
  const G2 = (id, s) => ({ ...G(id, ['p1', 'p2'], ['p3', 'p4'], [s[0], s[1]]), scoreA2: s[2], scoreB2: s[3] });
  it('playerStats draw', () => {
    const st = playerStats([G2('g1', [15, 12, 10, 15])]);
    assert.deepEqual(st.get('p1'), { games: 1, scored: 1, wins: 0, losses: 0, draws: 1, pointsFor: 25, pointsAgainst: 27 });
    assert.deepEqual(st.get('p3'), { games: 1, scored: 1, wins: 0, losses: 0, draws: 1, pointsFor: 27, pointsAgainst: 25 });
  });
  it('legacy game unchanged', () => {
    const st = playerStats([G('g1', ['p1', 'p2'], ['p3', 'p4'], [21, 18])]);
    assert.deepEqual(st.get('p1'), { games: 1, scored: 1, wins: 1, losses: 0, draws: 0, pointsFor: 21, pointsAgainst: 18 });
  });
  it('statsRows winRate counts draws', () => {
    const st = playerStats([
      G('g1', ['p1', 'p2'], ['p3', 'p4'], [21, 18]),
      G2('g2', [15, 12, 10, 15]),
    ]);
    const r = statsRows(st, new Map()).find((x) => x.id === 'p1');
    assert.equal(r.winRate, 50);
  });
});

describe('sessionResultLine (สรุปผลเล่นท้ายข้อความเก็บเงิน, 2026-12-14)', () => {
  const names = new Map([['p1', 'ผู้เล่น1'], ['p2', 'ผู้เล่น2'], ['p3', 'ผู้เล่น3'], ['p4', 'ผู้เล่น4'], ['p5', 'ผู้เล่น5']]);
  const W = (id, A, B, winner) => ({ id, court: 1, teamA: A, teamB: B, status: 'done', winner });
  it('ไม่มีเกมจบ → null', () => {
    assert.equal(sessionResultLine([], names), null);
    assert.equal(sessionResultLine([{ ...W('g', ['p1', 'p2'], ['p3', 'p4'], 'A'), status: 'playing' }], names), null);
  });
  it('ไม่มีผลแพ้ชนะ → บอกแค่จำนวนเกม', () => {
    assert.equal(sessionResultLine([W('g1', ['p1', 'p2'], ['p3', 'p4'], null)], names), 'เล่น 1 เกม');
  });
  it('คนชนะมากสุด (เสมอกันได้หลายคน)', () => {
    const games = [
      W('g1', ['p1', 'p2'], ['p3', 'p4'], 'A'),
      W('g2', ['p1', 'p3'], ['p2', 'p5'], 'A'),
      W('g3', ['p2', 'p4'], ['p1', 'p5'], 'A'),
    ];
    assert.equal(sessionResultLine(games, names), 'เล่น 3 เกม · ชนะเยอะสุด: ผู้เล่น1, ผู้เล่น2 (2)');
  });
  it('ชื่อหายไป → ใช้ id; มากกว่า 3 คน → "และอีก N คน"', () => {
    const games = [W('g1', ['p1', 'p2'], ['p3', 'p4'], 'A'), W('g2', ['p3', 'p4'], ['p5', 'x9'], 'A')];
    assert.equal(sessionResultLine(games, names), 'เล่น 2 เกม · ชนะเยอะสุด: ผู้เล่น1, ผู้เล่น2, ผู้เล่น3 และอีก 1 คน (1)');
  });
});

describe('shuttleUsageLine (ยอดลูกต่อช่วงเวลา, 2026-12-14)', () => {
  const closed = (shuttleCount) => ({ status: 'closed', shuttleCount });
  it('ไม่มีรอบปิดที่มีจำนวนลูก → null', () => {
    assert.equal(shuttleUsageLine([]), null);
    assert.equal(shuttleUsageLine([{ status: 'open', shuttleCount: 5 }]), null);
    assert.equal(shuttleUsageLine([closed(null), closed(undefined)]), null);
  });
  it('รวมเฉพาะรอบปิด + เฉลี่ยทศนิยม 1 ตำแหน่ง', () => {
    assert.equal(shuttleUsageLine([closed(10), closed(7), { status: 'open', shuttleCount: 99 }]),
      'ใช้ลูก 17 ลูก (จาก 2 รอบที่ปิดแล้ว) · เฉลี่ย 8.5 ลูก/รอบ');
  });
  it('เฉลี่ยลงตัวไม่มีทศนิยม', () => {
    assert.equal(shuttleUsageLine([closed(10), closed(12)]), 'ใช้ลูก 22 ลูก (จาก 2 รอบที่ปิดแล้ว) · เฉลี่ย 11 ลูก/รอบ');
  });
  it('นับรอบที่ใช้ 0 ลูก แต่ข้ามค่าที่ไม่ใช่ตัวเลข/ติดลบ', () => {
    assert.equal(shuttleUsageLine([closed(0), closed(9), closed('x'), closed(-3)]),
      'ใช้ลูก 9 ลูก (จาก 2 รอบที่ปิดแล้ว) · เฉลี่ย 4.5 ลูก/รอบ');
  });
  it('จำนวนมากใส่คอมมา', () => {
    assert.equal(shuttleUsageLine([closed(600), closed(600)]), 'ใช้ลูก 1,200 ลูก (จาก 2 รอบที่ปิดแล้ว) · เฉลี่ย 600 ลูก/รอบ');
  });
});

describe('rankLead (อันดับของฉันบนหัวหน้าสถิติ)', () => {
  const row = (id, x) => ({ id, name: id, games: 3, wins: 0, draws: 0, losses: 0, points: null, diff: 0, ...x });
  const rows = [row('ก', { wins: 3, points: 9, diff: 12 }), row('ข', { wins: 1, draws: 1, losses: 1, points: 4, diff: -2 }), row('ค', { games: 2 })];
  it('มีผลแพ้ชนะ → แต้ม + อันดับ + ผลต่าง', () => {
    assert.deepEqual(rankLead(rows, 'ข'), { big: 4, title: 'ข อยู่อันดับ 2 จาก 3 คน', sub: 'ชนะ 1 · เสมอ 1 · แพ้ 1 · ผลต่าง −2' });
    assert.equal(rankLead(rows, 'ก').sub, 'ชนะ 3 · แพ้ 0 · ผลต่าง +12');
  });
  it('เล่นแล้วแต่ไม่มีผล → ไม่บอกอันดับ', () => {
    assert.deepEqual(rankLead(rows, 'ค'), { big: null, title: 'ค เล่นแล้ว 2 เกม', sub: 'ยังไม่มีเกมที่บันทึกผลแพ้ชนะ' });
  });
  it('ยังไม่มีเกม / ไม่รู้ว่าคือใคร', () => {
    assert.equal(rankLead(rows, 'ง').title, 'คุณยังไม่มีเกมในช่วงนี้');
    assert.equal(rankLead(rows, null), null);
    assert.equal(rankLead([], 'ก').title, 'ยังไม่มีเกมที่จบในช่วงนี้');
    assert.equal(rankLead([], null).title, 'ยังไม่มีเกมที่จบในช่วงนี้');
  });
});
