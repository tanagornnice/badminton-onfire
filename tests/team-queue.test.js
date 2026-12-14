// Unit tests: js/team-queue.js — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_STREAK, pairTeams, teamOf, courtHolders, teamQueue, suggestTeamGames,
  teamState, teamGamesPlayed, swapPlayers, applyTeamPicks, gameTeamIds, teamStateRank,
} from '../js/team-queue.js';

const T = (id, a, b) => ({ id, players: [a, b] });
// เกมที่จบแล้วของทีม: winner 'A'|'B', t = ลำดับเวลา (ms)
const G = (id, court, ta, tb, winner, t) => ({
  id, court, status: 'done', teamA: [`${ta}a`, `${ta}b`], teamB: [`${tb}a`, `${tb}b`],
  teamAId: ta, teamBId: tb, winner, endedAt: t,
});
const P = (id, o = {}) => [id, { id, status: 'arrived', busy: false, waitMs: 0, level: 1, ...o }];
const peopleOf = (teams, over = {}) => new Map(
  teams.flatMap((t) => t.players.map((id) => P(id, over[id] || {}))),
);

describe('pairTeams', () => {
  it('5 คน [3,3,2,1,1] → 2 ทีม ผลรวมต่างกัน ≤ 1, leftover คนกลาง', () => {
    const ps = [
      { id: 'a', level: 3 }, { id: 'b', level: 3 }, { id: 'c', level: 2 },
      { id: 'd', level: 1 }, { id: 'e', level: 1 },
    ];
    const { teams, leftover } = pairTeams(ps);
    assert.equal(teams.length, 2);
    assert.deepEqual(leftover, ['c']);
    const lv = Object.fromEntries(ps.map((p) => [p.id, p.level]));
    const sums = teams.map((t) => lv[t.players[0]] + lv[t.players[1]]);
    assert.ok(Math.abs(sums[0] - sums[1]) <= 1);
  });
  it('คนที่มีทีมแล้วไม่ถูกจับซ้ำ และ id ไม่ชนของเดิม', () => {
    const existing = [T('t1', 'a', 'b'), T('t3', 'c', 'd')];
    const ps = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, level: 2 }));
    const { teams, leftover } = pairTeams(ps, existing);
    assert.deepEqual(teams.map((t) => t.players.slice().sort()), [['e', 'f']]);
    assert.deepEqual(leftover, []);
    assert.ok(!['t1', 't3'].includes(teams[0].id));
    assert.match(teams[0].id, /^t\d+$/);
  });
  it('level หายไป/ไม่ใช่ตัวเลข = 0 และไม่พัง', () => {
    const { teams } = pairTeams([{ id: 'a' }, { id: 'b', level: NaN }]);
    assert.equal(teams.length, 1);
  });
  it('คนเดียว → leftover', () => {
    assert.deepEqual(pairTeams([{ id: 'a', level: 1 }]), { teams: [], leftover: ['a'] });
  });
});

describe('teamOf', () => {
  it('หาทีมของคน / ไม่มี = null', () => {
    const teams = [T('t1', 'a', 'b')];
    assert.equal(teamOf(teams, 'b').id, 't1');
    assert.equal(teamOf(teams, 'z'), null);
  });
});

describe('courtHolders', () => {
  const teams = [T('A', 'Aa', 'Ab'), T('B', 'Ba', 'Bb'), T('C', 'Ca', 'Cb')];
  it('courtHolders draw → no holder', () => {
    const g = { ...G('g1', 1, 'A', 'B', 'draw', 1), scoreA: 15, scoreB: 12, scoreA2: 10, scoreB2: 15 };
    assert.equal(courtHolders([g], teams).has(1), false);
  });
  it('ชนะเกมล่าสุด → holder streak 1', () => {
    const h = courtHolders([G('g1', 1, 'A', 'B', 'A', 1)], teams);
    assert.deepEqual(h.get(1), { teamId: 'A', streak: 1 });
  });
  it('A แพ้ C → holder C streak 1', () => {
    const h = courtHolders([G('g1', 1, 'A', 'B', 'A', 1), G('g2', 1, 'A', 'C', 'B', 2)], teams);
    assert.deepEqual(h.get(1), { teamId: 'C', streak: 1 });
  });
  it('ครบ MAX_STREAK → ไม่มี holder', () => {
    assert.equal(MAX_STREAK, 2);
    const h = courtHolders([
      G('g1', 1, 'A', 'B', 'A', 1), G('g2', 1, 'A', 'C', 'B', 2), G('g3', 1, 'A', 'C', 'A', 3),
    ], teams);
    assert.equal(h.has(1), false);
    const h2 = courtHolders([G('g1', 1, 'A', 'B', 'A', 1), G('g2', 1, 'A', 'C', 'A', 2)], teams);
    assert.equal(h2.has(1), false);
  });
  it('ยกเลิกเกมล่าสุด (ลบออก) → กลับเป็นผู้ครองของเกมก่อนหน้า', () => {
    const g1 = G('g1', 1, 'A', 'B', 'A', 1);
    const g2 = G('g2', 1, 'A', 'C', 'B', 2);
    assert.equal(courtHolders([g1, g2], teams).get(1).teamId, 'C');
    assert.equal(courtHolders([g1], teams).get(1).teamId, 'A');
  });
  it('เกมไม่มี teamAId → ไม่มี holder (แม้เกมก่อนหน้ามี)', () => {
    const old = { id: 'o', court: 1, status: 'done', teamA: ['x', 'y'], teamB: ['z', 'w'], endedAt: 5 };
    assert.equal(courtHolders([old], teams).has(1), false);
    assert.equal(courtHolders([G('g1', 1, 'A', 'B', 'A', 1), old], teams).has(1), false);
  });
  it('ทีมที่ถูกแยกแล้ว (ไม่อยู่ใน teams) → ไม่มี holder', () => {
    const h = courtHolders([G('g1', 1, 'A', 'B', 'A', 1)], [T('B', 'Ba', 'Bb')]);
    assert.equal(h.has(1), false);
  });
  it('ไม่รู้ผู้ชนะ / ข้ามเกม playing / แยกตามคอร์ท / เรียงด้วย endedAt (Timestamp-like)', () => {
    const noWin = G('g0', 1, 'A', 'B', undefined, 1);
    assert.equal(courtHolders([noWin], teams).has(1), false);
    const playing = { ...G('gp', 1, 'B', 'C', undefined, 9), status: 'playing' };
    const ts = (s) => ({ seconds: s, nanoseconds: 0 });
    const gs = [G('g2', 2, 'B', 'C', 'A', ts(5)), G('g1', 1, 'A', 'B', 'B', ts(4)), playing];
    const h = courtHolders(gs, teams);
    assert.equal(h.get(1).teamId, 'B');
    assert.equal(h.get(2).teamId, 'B');
  });
  it('เรียงตาม endedAt ไม่ใช่ลำดับใน array', () => {
    const h = courtHolders([G('g2', 1, 'A', 'C', 'B', 2), G('g1', 1, 'A', 'B', 'A', 1)], teams);
    assert.equal(h.get(1).teamId, 'C');
  });
});

describe('teamQueue', () => {
  const teams = [T('A', 'Aa', 'Ab'), T('B', 'Ba', 'Bb'), T('C', 'Ca', 'Cb'), T('D', 'Da', 'Db')];
  it('holder มีคนพัก → ไม่อยู่ใน holders และไม่อยู่ใน waiting', () => {
    const people = peopleOf(teams, { Ab: { status: 'resting' } });
    const tq = teamQueue(teams, people, [G('g1', 1, 'A', 'B', 'A', 1)]);
    assert.equal(tq.holders.size, 0);
    assert.ok(!tq.waiting.some((t) => t.id === 'A'));
  });
  it('holder พร้อม → อยู่ใน holders (มี team, streak) ไม่อยู่ใน waiting', () => {
    const people = peopleOf(teams);
    const tq = teamQueue(teams, people, [G('g1', 1, 'A', 'B', 'A', 1)]);
    assert.equal(tq.holders.get(1).team.id, 'A');
    assert.equal(tq.holders.get(1).streak, 1);
    assert.deepEqual(tq.waiting.map((t) => t.id), ['C', 'D', 'B']); // B เล่นมา 1 เกม → ท้ายสุด
  });
  it('ทีมที่คนใดคนหนึ่ง busy/ยังไม่มา ไม่อยู่ใน waiting', () => {
    const people = peopleOf(teams, { Ba: { busy: true }, Ca: { status: 'signed' }, Da: { status: 'left' } });
    const tq = teamQueue(teams, people, []);
    assert.deepEqual(tq.waiting.map((t) => t.id), ['A']);
  });
  it('waiting เรียง เล่นน้อยก่อน แล้วรอนานก่อน แล้ว id', () => {
    const people = peopleOf(teams, {
      Aa: { waitMs: 500 }, Ab: { waitMs: 100 },   // A: รอตั้งแต่ 500
      Ba: { waitMs: 300 }, Bb: { waitMs: 900 },   // B: max 900 → รอนานกว่า? ไม่ใช่
      Ca: { waitMs: 100 }, Cb: { waitMs: 100 },   // C: max 100
      Da: { waitMs: 100 }, Db: { waitMs: 100 },   // D: max 100 (เสมอกับ C → id)
    });
    // D เล่นมา 2 เกม (นอกคอร์ทที่ครอง), C เล่น 1 เกม, A/B 0 เกม
    const games = [
      G('g1', 3, 'C', 'D', 'A', 1), G('g2', 3, 'D', 'X', 'B', 2),
    ];
    const tq = teamQueue(teams, people, games);
    // A,B 0 เกม: waitMs max A=500 < B=900 → A ก่อน B; C 1 เกม; D 2 เกม
    assert.deepEqual(tq.waiting.map((t) => t.id), ['A', 'B', 'C', 'D']);
  });
  it('เสมอทุกอย่าง → เรียงตาม id', () => {
    const tq = teamQueue(teams, peopleOf(teams), []);
    assert.deepEqual(tq.waiting.map((t) => t.id), ['A', 'B', 'C', 'D']);
  });
  it('unpaired = คน arrived ที่ไม่มีทีม', () => {
    const people = peopleOf([T('A', 'Aa', 'Ab')]);
    people.set(...P('z1'));
    people.set(...P('z2', { status: 'resting' }));
    people.set(...P('z3', { status: 'signed' }));
    const tq = teamQueue([T('A', 'Aa', 'Ab')], people, []);
    assert.deepEqual(tq.unpaired, ['z1']);
  });
});

describe('suggestTeamGames', () => {
  const teams = [T('A', 'Aa', 'Ab'), T('B', 'Ba', 'Bb'), T('C', 'Ca', 'Cb'), T('D', 'Da', 'Db')];
  it('2 คอร์ทว่าง + 4 ทีมรอ → 2 ข้อเสนอ ทีมไม่ซ้ำ', () => {
    const tq = teamQueue(teams, peopleOf(teams), []);
    const s = suggestTeamGames([1, 2], tq);
    assert.equal(s.length, 2);
    assert.deepEqual(s.map((x) => [x.court, x.teamA.id, x.teamB.id, x.holder]), [
      [1, 'A', 'B', false], [2, 'C', 'D', false],
    ]);
    const ids = s.flatMap((x) => [x.teamA.id, x.teamB.id]);
    assert.equal(new Set(ids).size, 4);
  });
  it('3 ทีมรอ + คอร์ท 1 มี holder → holder vs ทีมแรก, คอร์ท 2: 2 ทีมถัดไป', () => {
    const tq2 = teamQueue(teams, peopleOf(teams), [G('g1', 1, 'A', 'X', 'A', 1)]);
    const s = suggestTeamGames([1, 2], tq2);
    assert.deepEqual(s.map((x) => [x.court, x.teamA.id, x.teamB.id, x.holder]), [
      [1, 'A', 'B', true], [2, 'C', 'D', false],
    ]);
  });
  it('holder มีคนพัก → คอร์ท 1 ไม่มีผู้ครอง ข้อเสนอเป็น 2 ทีมแรกในคิว (holder:false)', () => {
    const people = peopleOf(teams, { Ab: { status: 'resting' } });
    const tq = teamQueue(teams, people, [G('g1', 1, 'A', 'X', 'A', 1)]);
    const s = suggestTeamGames([1], tq);
    assert.equal(s.length, 1);
    assert.deepEqual([s[0].court, s[0].teamA.id, s[0].teamB.id, s[0].holder], [1, 'B', 'C', false]);
  });
  it('ทีมไม่พอ → ไม่มีรายการของคอร์ทนั้น', () => {
    const three = teams.slice(0, 3);
    const tq = teamQueue(three, peopleOf(three), []);
    const s = suggestTeamGames([1, 2], tq);
    assert.equal(s.length, 1);
    assert.equal(s[0].court, 1);
    assert.deepEqual(suggestTeamGames([1], teamQueue([], new Map(), [])), []);
  });
  it('holder แต่ไม่มีทีมรอ → ไม่เสนอ', () => {
    const two = teams.slice(0, 1);
    const tq = teamQueue(two, peopleOf(two), [G('g1', 1, 'A', 'X', 'A', 1)]);
    assert.deepEqual(suggestTeamGames([1], tq), []);
  });
});

describe('teamState / teamGamesPlayed', () => {
  const teams = [T('A', 'Aa', 'Ab'), T('B', 'Ba', 'Bb'), T('C', 'Ca', 'Cb'), T('D', 'Da', 'Db')];
  const done = [G('g1', 1, 'A', 'B', 'A', 1)];

  it('ครองคอร์ท / รอคิว / ไม่พร้อม', () => {
    const tq = teamQueue(teams, peopleOf(teams, { Db: { status: 'resting' } }), done);
    assert.deepEqual(teamState(teams[0], tq, done), { kind: 'holder', court: 1, streak: 1 });
    assert.equal(teamState(teams[1], tq, done).kind, 'waiting');
    assert.deepEqual(teamState(teams[2], tq, done), { kind: 'waiting', pos: 1 }); // C เล่นน้อยกว่า B
    assert.deepEqual(teamState(teams[3], tq, done), { kind: 'unready' });
  });

  it('มีคนในทีมอยู่ในเกมที่กำลังเล่น → playing', () => {
    const games = [...done, { id: 'g2', court: 2, status: 'playing', teamA: ['Ca', 'Cb'], teamB: ['Ba', 'Bb'] }];
    const tq = teamQueue(teams, peopleOf(teams, { Ca: { busy: true }, Cb: { busy: true }, Ba: { busy: true }, Bb: { busy: true } }), games);
    assert.deepEqual(teamState(teams[2], tq, games), { kind: 'playing', court: 2 });
  });

  it('นับเกมที่จบแล้วตาม id ทีม', () => {
    const games = [...done, G('g2', 1, 'A', 'C', 'B', 2), { id: 'g3', court: 2, status: 'playing', teamAId: 'A', teamBId: 'D' }];
    assert.equal(teamGamesPlayed('A', games), 2);
    assert.equal(teamGamesPlayed('B', games), 1);
    assert.equal(teamGamesPlayed('D', games), 0);
  });
});

describe('swapPlayers', () => {
  const teams = [T('t1', 'a', 'b'), T('t2', 'c', 'd')];

  it('สลับคนระหว่าง 2 ทีม (ไม่แก้ของเดิม)', () => {
    const out = swapPlayers(teams, 'b', 'c');
    assert.deepEqual(out, [T('t1', 'a', 'c'), T('t2', 'b', 'd')]);
    assert.deepEqual(teams, [T('t1', 'a', 'b'), T('t2', 'c', 'd')]);
  });

  it('คนในทีม ↔ คนไม่มีทีม (ลำดับไหนก็ได้)', () => {
    assert.deepEqual(swapPlayers(teams, 'a', 'x'), [T('t1', 'x', 'b'), T('t2', 'c', 'd')]);
    assert.deepEqual(swapPlayers(teams, 'x', 'd'), [T('t1', 'a', 'b'), T('t2', 'c', 'x')]);
  });

  it('ทีมเดียวกัน / ไม่มีทีมทั้งคู่ / คนเดียวกัน → ชุดเดิม', () => {
    assert.equal(swapPlayers(teams, 'a', 'b'), teams);
    assert.equal(swapPlayers(teams, 'x', 'y'), teams);
    assert.equal(swapPlayers(teams, 'a', 'a'), teams);
  });
});

describe('applyTeamPicks', () => {
  const teams = ['A', 'B', 'C', 'D', 'E', 'F'].map((x) => T(x, `${x}a`, `${x}b`));
  // A ครองคอร์ท 1; คิวรอ: C, D, E, F, B (B เล่นแล้ว 1 เกม)
  const done = [G('g1', 1, 'A', 'B', 'A', 1)];
  const tq = teamQueue(teams, peopleOf(teams), done);
  const sugs = suggestTeamGames([1, 2], tq);
  const ids = (r) => [r.court, r.teamA.id, r.teamB.id];

  it('ไม่มี pick → เหมือนข้อเสนอเดิม, options ไม่รวมทีมของคอร์ทอื่น', () => {
    const out = applyTeamPicks(sugs, tq);
    assert.deepEqual(out.map(ids), sugs.map((s) => [s.court, s.teamA.id, s.teamB.id]));
    const used2 = [out[1].teamA.id, out[1].teamB.id];
    assert.ok(out[0].options.every((t) => !used2.includes(t.id) && t.id !== 'A'));
    assert.ok(out[0].options.some((t) => t.id === out[0].teamB.id));
    assert.equal(out[0].chosen, false);
  });

  it('pick ทีมที่คอร์ทอื่นใช้อยู่ → คอร์ทนั้นเติมทีมถัดไปแทน ไม่มีทีมซ้ำ', () => {
    const base = applyTeamPicks(sugs, tq);
    const stolen = base[1].teamA.id;
    const out = applyTeamPicks(sugs, tq, new Map([[1, stolen]]));
    assert.equal(out[0].teamB.id, stolen);
    assert.equal(out[0].chosen, true);
    const all = out.flatMap((r) => [r.teamA.id, r.teamB.id]);
    assert.equal(new Set(all).size, all.length);
    assert.equal(out.length, 2);
  });

  it('pick ไม่ถูกต้อง (ไม่อยู่ในคิว / = teamA) ถูกข้าม', () => {
    const out = applyTeamPicks(sugs, tq, new Map([[1, 'zzz'], [2, sugs[1].teamA.id]]));
    assert.deepEqual(out.map(ids), sugs.map((s) => [s.court, s.teamA.id, s.teamB.id]));
    assert.ok(out.every((r) => !r.chosen));
  });
});

describe('pairTeams usedIds (ห้ามใช้ id ทีมซ้ำในรอบ)', () => {
  it('usedIds [t1,t2] ไม่มีทีมอยู่ → id ใหม่เริ่มที่ t3', () => {
    const { teams } = pairTeams([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }], [], ['t1', 't2']);
    assert.deepEqual(teams.map((t) => t.id), ['t3', 't4']);
  });

  it('แยกทีมผู้ครองคอร์ท แล้วจับคู่ใหม่ → ไม่ได้ id เดิม, ไม่ครองคอร์ท, 0 เกม', () => {
    const games = [G('g1', 1, 't1', 't2', 'A', 1)];
    assert.deepEqual(gameTeamIds(games), ['t1', 't2']);
    // แยก t1 ออก เหลือ t2 แล้วจับ t1a + คนใหม่ x
    const remaining = [T('t2', 't2a', 't2b')];
    const [nt] = pairTeams([{ id: 't1a' }, { id: 'x' }], remaining, gameTeamIds(games)).teams;
    assert.equal(nt.id, 't3');
    const teams = [...remaining, nt];
    assert.equal(courtHolders(games, teams).size, 0);
    const tq = teamQueue(teams, peopleOf(teams), games);
    assert.equal(tq.holders.size, 0);
    assert.equal(teamGamesPlayed(nt.id, games), 0);
    assert.deepEqual(teamState(nt, tq, games).kind, 'waiting');
  });
});

describe('teamQueue freeCourtIds (ผู้ครองต้องอยู่คอร์ทที่ว่าง)', () => {
  const teams = ['A', 'B', 'C'].map((x) => T(x, `${x}a`, `${x}b`));
  const done = [G('g1', 1, 'A', 'B', 'A', 1)];

  it('null = เหมือนเดิม (A ครองคอร์ท 1)', () => {
    const tq = teamQueue(teams, peopleOf(teams), done, null);
    assert.equal(tq.holders.get(1)?.team.id, 'A');
  });

  it('คอร์ทของผู้ครองปิดอยู่ (ไม่อยู่ใน free) → ไม่มีผู้ครอง, A อยู่ในคิวรอ', () => {
    const tq = teamQueue(teams, peopleOf(teams), done, [2]);
    assert.equal(tq.holders.size, 0);
    assert.ok(tq.waiting.some((t) => t.id === 'A'));
  });

  it('คอร์ทของผู้ครองมีเกมทีมอื่นเล่นอยู่ → ไม่มีผู้ครอง, A อยู่ในคิวรอ', () => {
    const more = ['D', 'E'].map((x) => T(x, `${x}a`, `${x}b`));
    const all = [...teams, ...more];
    const games = [...done, { id: 'g2', court: 1, status: 'playing', teamA: ['Da', 'Db'], teamB: ['Ea', 'Eb'], teamAId: 'D', teamBId: 'E' }];
    const busy = { Da: { busy: true }, Db: { busy: true }, Ea: { busy: true }, Eb: { busy: true } };
    const tq = teamQueue(all, peopleOf(all, busy), games, []); // คอร์ท 1 ไม่ว่าง
    assert.equal(tq.holders.size, 0);
    assert.ok(tq.waiting.some((t) => t.id === 'A'));
    assert.ok(!tq.waiting.some((t) => t.id === 'D'));
  });
});

describe('suggestTeamGames: คอร์ทที่มีผู้ครองได้ก่อน', () => {
  it('คอร์ท 1 ว่างไม่มีผู้ครอง, คอร์ท 2 มีผู้ครอง, ทีมรอ 2 ทีม → คอร์ท 2 = ผู้ครอง vs waiting[0], คอร์ท 1 ไม่ได้', () => {
    const teams = ['H', 'X', 'Y'].map((x) => T(x, `${x}a`, `${x}b`));
    const tq = teamQueue(teams, peopleOf(teams), [G('g1', 2, 'H', 'Z', 'A', 1)], [1, 2]);
    assert.equal(tq.holders.get(2)?.team.id, 'H');
    assert.equal(tq.waiting.length, 2);
    const out = suggestTeamGames([1, 2], tq);
    assert.equal(out.length, 1);
    assert.equal(out[0].court, 2);
    assert.equal(out[0].holder, true);
    assert.equal(out[0].teamA.id, 'H');
    assert.equal(out[0].teamB.id, tq.waiting[0].id);
  });

  it('ผลลัพธ์เรียงตามคอร์ท', () => {
    const teams = ['H', 'W', 'X', 'Y', 'Z2'].map((x) => T(x, `${x}a`, `${x}b`));
    const tq = teamQueue(teams, peopleOf(teams), [G('g1', 2, 'H', 'Q', 'A', 1)], [1, 2]);
    const out = suggestTeamGames([1, 2], tq);
    assert.deepEqual(out.map((s) => s.court), [1, 2]);
    assert.equal(out[1].teamA.id, 'H');
  });
});

describe('teamStateRank (เรียงรายการทีมหน้า admin)', () => {
  it('กำลังเล่น → ครองคอร์ท → รอคิวตามลำดับ → ไม่พร้อม', () => {
    const r = [
      { kind: 'unready' }, { kind: 'waiting', pos: 2 }, { kind: 'holder', court: 1, streak: 1 },
      { kind: 'waiting', pos: 1 }, { kind: 'playing', court: 2 }, { kind: 'playing', court: 1 },
    ].map((st, i) => ({ i, k: teamStateRank(st) }))
      .sort((a, b) => a.k - b.k).map((x) => x.i);
    assert.deepEqual(r, [5, 4, 2, 3, 1, 0]);
  });
});
