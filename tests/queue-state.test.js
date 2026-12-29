// Unit tests: js/queue-state.js — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  gamesPlayedMap, playingMap, buildQueue, checkInOffset, freeCourts, pairHistory, canSelfCheckIn, gameProblem, addableMembers,
} from '../js/queue-state.js';

const T = (min) => 1_700_000_000_000 + min * 60_000; // เวลา ms (นาที)
const E = (id, over = {}) => ({ id, name: id, level: 2, status: 'arrived', gameOffset: 0, waitSince: T(0), ...over });
const G = (id, A, B, status = 'done', court = 1) => ({ id, court, teamA: A, teamB: B, status });

describe('gamesPlayedMap / playingMap', () => {
  const games = [
    G('g1', ['a', 'b'], ['c', 'd']),
    G('g2', ['a', 'c'], ['e', 'f']),
    G('g3', ['b', 'd'], ['e', 'f'], 'playing', 2),
  ];
  it('นับเฉพาะเกมที่ done', () => {
    const m = gamesPlayedMap(games);
    assert.equal(m.get('a'), 2);
    assert.equal(m.get('b'), 1);
    assert.equal(m.get('e'), 1);
    assert.equal(m.get('z'), undefined);
  });
  it('playingMap บอกว่าใครอยู่เกมไหน', () => {
    const m = playingMap(games);
    assert.equal(m.get('b'), 'g3');
    assert.equal(m.get('a'), undefined);
  });
});

describe('buildQueue', () => {
  it('effectiveGames = gameOffset + gamesPlayed', () => {
    const q = buildQueue([E('a', { gameOffset: 2 })], [G('g1', ['a', 'x'], ['y', 'z'])]);
    assert.equal(q.people.get('a').gamesPlayed, 1);
    assert.equal(q.people.get('a').effectiveGames, 3);
  });
  it('entry เก่าที่ไม่มี gameOffset → นับเป็น 0', () => {
    const q = buildQueue([E('a', { gameOffset: undefined })], []);
    assert.equal(q.people.get('a').effectiveGames, 0);
  });
  it('available = มาแล้ว + ไม่ได้อยู่ในเกม; คนพัก/กลับ/ยังไม่มา/ยกเลิก ไม่อยู่', () => {
    const entries = [
      E('a'), E('b'), E('p1'), E('r', { status: 'resting' }), E('l', { status: 'left' }),
      E('s', { status: 'signed' }), E('c', { status: 'cancelled' }),
    ];
    const q = buildQueue(entries, [G('g1', ['p1', 'x'], ['y', 'z'], 'playing')]);
    assert.deepEqual(q.available.map((p) => p.id), ['a', 'b']);
    assert.deepEqual(q.resting.map((p) => p.id), ['r']);
    assert.deepEqual(q.left.map((p) => p.id), ['l']);
    assert.deepEqual(q.notArrived.map((p) => p.id), ['s']);
    assert.equal(q.people.get('p1').busy, true);
    assert.equal(q.people.get('p1').gameId, 'g1');
  });
  it('currentGame ยังไม่ถูกล้าง → ถือว่า busy (กันจัดซ้ำ)', () => {
    const q = buildQueue([E('a', { currentGame: 'g9' })], []);
    assert.equal(q.available.length, 0);
    assert.equal(q.people.get('a').busy, true);
  });
  it('เรียงคิว: เล่นน้อยก่อน → รอนานก่อน', () => {
    const entries = [
      E('late', { waitSince: T(30) }),
      E('early', { waitSince: T(5) }),
      E('many', { waitSince: T(0), gameOffset: 1 }),
      E('pending', { waitSince: null }), // ยังรอเวลา server → ท้ายกลุ่มเดียวกัน
    ];
    const q = buildQueue(entries, []);
    assert.deepEqual(q.available.map((p) => p.id), ['early', 'late', 'pending', 'many']);
  });
  it('รองรับ waitSince แบบ Timestamp-like ({seconds})', () => {
    const q = buildQueue([E('a', { waitSince: { seconds: 200 } }), E('b', { waitSince: { seconds: 100 } })], []);
    assert.deepEqual(q.available.map((p) => p.id), ['b', 'a']);
  });
  it('playing เรียงตามคอร์ท', () => {
    const q = buildQueue([], [G('g2', [], [], 'playing', 2), G('g1', [], [], 'playing', 1), G('g0', [], [], 'done', 1)]);
    assert.deepEqual(q.playing.map((g) => g.id), ['g1', 'g2']);
  });
});

describe('checkInOffset (มาสาย)', () => {
  const games = [
    G('g1', ['a', 'b'], ['c', 'd']),
    G('g2', ['a', 'b'], ['c', 'e']),
  ];
  // a=2, b=2, c=2, d=1, e=1
  it('= ค่าต่ำสุดของ effectiveGames ของคนที่มาแล้ว', () => {
    const entries = [E('a'), E('b'), E('c'), E('d'), E('new', { status: 'signed' })];
    assert.equal(checkInOffset(entries, games, 'new'), 1);
  });
  it('นับคนที่พักด้วย (Q4)', () => {
    const entries = [E('a'), E('b'), E('e', { status: 'resting' }), E('new', { status: 'signed' })];
    assert.equal(checkInOffset(entries, games, 'new'), 1);
  });
  it('ไม่นับคนที่กลับแล้ว / ยังไม่มา / ยกเลิก', () => {
    const entries = [
      E('a'), E('b'),
      E('d', { status: 'left' }), E('e', { status: 'signed' }), E('x', { status: 'cancelled' }),
      E('new', { status: 'signed' }),
    ];
    assert.equal(checkInOffset(entries, games, 'new'), 2);
  });
  it('รวม gameOffset ของคนที่มาสายก่อนหน้า', () => {
    const entries = [E('a', { gameOffset: 3 }), E('b', { gameOffset: 4 }), E('new', { status: 'signed' })];
    assert.equal(checkInOffset(entries, games, 'new'), 5); // a=3+2, b=4+2
  });
  it('ไม่นับตัวเอง / ยังไม่มีใครมา → 0', () => {
    assert.equal(checkInOffset([E('new', { status: 'arrived' })], games, 'new'), 0);
    assert.equal(checkInOffset([], [], 'new'), 0);
  });
  it('คนมาสายได้ offset แล้วไม่แซงคนที่เล่นน้อยสุด', () => {
    const entries = [E('a'), E('b'), E('c'), E('d', { waitSince: T(10) })];
    const offset = checkInOffset(entries, games, 'new');
    const q = buildQueue([...entries, E('new', { gameOffset: offset, waitSince: T(20) })], games);
    // d (1 เกม, รอตั้งแต่ T10) มาก่อน new (offset 1, รอตั้งแต่ T20)
    assert.deepEqual(q.available.map((p) => p.id).slice(0, 2), ['d', 'new']);
  });
});

describe('freeCourts', () => {
  const session = { courts: [{ id: 1, active: true }, { id: 2, active: true }, { id: 3, active: false }] };
  it('คอร์ทที่เปิดและไม่มีเกมกำลังเล่น', () => {
    assert.deepEqual(freeCourts(session, []), [1, 2]);
    assert.deepEqual(freeCourts(session, [G('g1', [], [], 'playing', 1)]), [2]);
    assert.deepEqual(freeCourts(session, [G('g1', [], [], 'done', 1)]), [1, 2]);
  });
  it('ไม่มี session / courts → []', () => {
    assert.deepEqual(freeCourts(null, []), []);
  });
});

describe('pairHistory', () => {
  it('นับคู่ในทีมและคู่แข่ง (key เรียงตัวอักษร)', () => {
    const { partners, opponents } = pairHistory([
      G('g1', ['b', 'a'], ['c', 'd']),
      G('g2', ['a', 'b'], ['c', 'e'], 'playing'),
    ]);
    assert.equal(partners.get('a|b'), 2);
    assert.equal(partners.get('c|d'), 1);
    assert.equal(opponents.get('a|c'), 2);
    assert.equal(opponents.get('b|e'), 1);
    assert.equal(opponents.get('a|b'), undefined);
  });
});

describe('canSelfCheckIn (Q3)', () => {
  const confirmed = new Set(['a']);
  it('confirmed + signed → ได้; waitlist / มาแล้ว / ยกเลิก → ไม่ได้', () => {
    assert.equal(canSelfCheckIn(E('a', { status: 'signed' }), confirmed), true);
    assert.equal(canSelfCheckIn(E('w', { status: 'signed' }), confirmed), false);
    assert.equal(canSelfCheckIn(E('a', { status: 'arrived' }), confirmed), false);
    assert.equal(canSelfCheckIn(E('a', { status: 'cancelled' }), confirmed), false);
    assert.equal(canSelfCheckIn(null, confirmed), false);
  });
});

describe('gameProblem (เริ่มเกม ทั้งมีเน็ตและออฟไลน์)', () => {
  const session = { status: 'open', courts: [{ id: 1, active: true }, { id: 2, active: false }] };
  const four = ['a', 'b', 'c', 'd'].map((id) => ({ name: id, status: 'arrived' }));
  const base = { session, court: 1, courtBusy: false, players: four };
  it('ครบเงื่อนไข → null', () => assert.equal(gameProblem(base), null));
  it('รอบปิด / คอร์ทปิด / คอร์ทไม่ว่าง', () => {
    assert.match(gameProblem({ ...base, session: { ...session, status: 'closed' } }), /รอบนี้ปิดแล้ว/);
    assert.match(gameProblem({ ...base, session: undefined }), /รอบนี้ปิดแล้ว/);
    assert.match(gameProblem({ ...base, court: 2 }), /ปิดอยู่/);
    assert.match(gameProblem({ ...base, courtBusy: true }), /มีเกมอยู่แล้ว/);
    const named = { ...session, courts: session.courts.map((c) => ({ ...c, name: `A${c.id}` })) };
    assert.equal(gameProblem({ ...base, session: named, court: 2 }), 'คอร์ท A2 ปิดอยู่');
    assert.equal(gameProblem({ ...base, session: named, courtBusy: true }), 'คอร์ท A1 มีเกมอยู่แล้ว');
  });
  it('ผู้เล่นไม่พร้อม', () => {
    assert.match(gameProblem({ ...base, players: [undefined, ...four.slice(1)] }), /ไม่พบ/);
    assert.match(gameProblem({ ...base, players: [{ ...four[0], status: 'resting' }, ...four.slice(1)] }), /ไม่ได้อยู่ในคิว/);
    assert.match(gameProblem({ ...base, players: [{ ...four[0], currentGame: 'g9' }, ...four.slice(1)] }), /กำลังเล่นอยู่/);
  });
});

describe('addableMembers (เพิ่มคนหน้างาน)', () => {
  it('เฉพาะคนที่ใช้งานอยู่และยังไม่ได้ลงชื่อ รวมคนที่ยกเลิกแล้ว', () => {
    const M = (id, active = true) => ({ id, name: id, active });
    const entries = [E('a'), E('b', { status: 'signed' }), E('c', { status: 'cancelled' }), E('d', { status: 'left' })];
    assert.deepEqual(addableMembers([M('e'), M('a'), M('b'), M('c'), M('d'), M('x', false)], entries).map((m) => m.id), ['c', 'e']);
  });
});
