// Unit tests: js/pairing.js — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { suggestNextGame, rankGames, pickWindow, bestSplit, scoreSplit, pairingOf, isLocked, liveLocks, mateOf, MAX_WINDOW } from '../js/pairing.js';
import { buildQueue, checkInOffset, freeCourts, pairHistory } from '../js/queue-state.js';

const T = (min) => 1_700_000_000_000 + min * 60_000;
const E = (id, over = {}) => ({ id, name: id, level: 2, status: 'arrived', gameOffset: 0, waitSince: T(0), ...over });
const G = (id, A, B, status = 'done', court = 1) => ({ id, court, teamA: A, teamB: B, status });
const ids = (g) => [...g.teamA, ...g.teamB].map((p) => p.id).sort();
const avail = (entries, games = []) => buildQueue(entries, games).available;
const emptyHistory = { partners: new Map(), opponents: new Map() };

describe('suggestNextGame — ตาม spec ข้อ 6', () => {
  it('< 4 คน → null', () => {
    assert.equal(suggestNextGame(avail([E('a'), E('b'), E('c')])), null);
    assert.equal(suggestNextGame([]), null);
  });
  it('4 คนพอดี → ได้เกม 2 vs 2', () => {
    const g = suggestNextGame(avail([E('a'), E('b'), E('c'), E('d')]));
    assert.equal(g.teamA.length, 2);
    assert.equal(g.teamB.length, 2);
    assert.deepEqual(ids(g), ['a', 'b', 'c', 'd']);
  });
  it('คนเล่นน้อยได้ก่อนเสมอ (แม้ระดับมือจะบาลานซ์แย่กว่า)', () => {
    // low1..3 เล่น 0 เกม (ระดับต่างกันมาก), คนอื่นเล่น 1 เกม
    const entries = [
      E('low1', { level: 3 }), E('low2', { level: 3 }), E('low3', { level: 3 }),
      E('x1', { gameOffset: 1, level: 1 }), E('x2', { gameOffset: 1, level: 1 }),
      E('x3', { gameOffset: 1, level: 3 }), E('x4', { gameOffset: 1, level: 1 }),
    ];
    const g = suggestNextGame(avail(entries));
    for (const id of ['low1', 'low2', 'low3']) assert.ok(ids(g).includes(id), `${id} ต้องได้เล่น`);
  });
  it('เล่นเท่ากัน → คนรอนานกว่าได้ก่อน (เมื่อคะแนนเท่ากัน)', () => {
    const entries = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => E(id, { waitSince: T(i) }));
    assert.deepEqual(ids(suggestNextGame(avail(entries))), ['a', 'b', 'c', 'd']);
  });
  it('บาลานซ์: 3,1 vs 2,2 ดีกว่า 3,3 vs 1,1', () => {
    const four = [E('a', { level: 3 }), E('b', { level: 3 }), E('c', { level: 1 }), E('d', { level: 1 })];
    const bad = scoreSplit([four[0], four[1]], [four[2], four[3]], emptyHistory);
    const good = scoreSplit([four[0], four[2]], [four[1], four[3]], emptyHistory);
    assert.ok(good.score < bad.score);
    const best = bestSplit(four, emptyHistory);
    assert.equal(best.levelDiff, 0);
    // กรณีตาม spec ตรง ๆ: 3,1 vs 2,2
    const g = suggestNextGame(avail([E('s', { level: 3 }), E('n1', { level: 2 }), E('n2', { level: 2 }), E('b', { level: 1 })]));
    assert.equal(g.levelDiff, 0);
    const teamWithS = g.teamA.some((p) => p.id === 's') ? g.teamA : g.teamB;
    assert.deepEqual(teamWithS.map((p) => p.id).sort(), ['b', 's']);
  });
  it('เลือกชุดคนใน window ที่บาลานซ์ดีกว่า เมื่อจำนวนเกมเสมอกัน', () => {
    // a,b,c,d รอนานสุดแต่ระดับ 3,3,3,1 (ต่าง 2); มี e ระดับ 3 รอถัดมา → a,b,c,e ต่าง 0
    const entries = [
      E('a', { level: 3, waitSince: T(0) }), E('b', { level: 3, waitSince: T(1) }),
      E('c', { level: 3, waitSince: T(2) }), E('d', { level: 1, waitSince: T(3) }),
      E('e', { level: 3, waitSince: T(4) }),
    ];
    const g = suggestNextGame(avail(entries));
    assert.equal(g.levelDiff, 0);
    assert.deepEqual(ids(g), ['a', 'b', 'c', 'e']);
  });
  it('เลี่ยงคู่ซ้ำเมื่อเงื่อนไขอื่นเท่ากัน', () => {
    const entries = [E('a'), E('b'), E('c'), E('d')];
    const games = [G('g1', ['a', 'b'], ['c', 'd'])];
    const g = suggestNextGame(avail(entries), games);
    const pairs = [g.teamA, g.teamB].map((t) => t.map((p) => p.id).sort().join('|')).sort();
    assert.notDeepEqual(pairs, ['a|b', 'c|d']);
    assert.equal(g.repeatPart, 0);
  });
  it('คู่ซ้ำแย่กว่าเจอกันซ้ำ (น้ำหนัก 3 vs 1)', () => {
    const four = [E('a'), E('b'), E('c'), E('d')];
    const history = pairHistory([G('g1', ['a', 'b'], ['c', 'd']), G('g2', ['a', 'c'], ['b', 'd'])]);
    const best = bestSplit(four, history);
    // เหลือแบบ a,d | b,c ที่ไม่มีคู่ซ้ำ
    assert.equal(best.repeatPart, 0);
    assert.deepEqual(best.teamA.map((p) => p.id).sort(), ['a', 'd']);
  });
  it('คนมาสายด้วย gameOffset ไม่แซงคิว', () => {
    // a..d เล่นแล้ว 2 เกม, e..h เล่น 1 เกม; late มาตอนนี้ → offset = 1 แต่รอทีหลัง
    const base = [
      ...['a', 'b', 'c', 'd'].map((id) => E(id, { gameOffset: 2, waitSince: T(1) })),
      ...['e', 'f', 'g', 'h'].map((id) => E(id, { gameOffset: 1, waitSince: T(5) })),
    ];
    const offset = checkInOffset(base, [], 'late');
    assert.equal(offset, 1);
    const g = suggestNextGame(avail([...base, E('late', { gameOffset: offset, waitSince: T(10) })]));
    assert.deepEqual(ids(g), ['e', 'f', 'g', 'h']);
  });
  it('คนมาสายที่ไม่มี offset (0) จะแซง — ยืนยันว่า offset จำเป็น', () => {
    const base = ['e', 'f', 'g', 'h'].map((id) => E(id, { gameOffset: 1, waitSince: T(5) }));
    const g = suggestNextGame(avail([...base, E('late', { gameOffset: 0, waitSince: T(10) })]));
    assert.ok(ids(g).includes('late'));
  });
  it('มีเหตุผลอ่านได้ใน reason', () => {
    const g = suggestNextGame(avail([E('a'), E('b'), E('c'), E('d')]));
    assert.equal(g.reason, 'ระดับมือเท่ากัน');
  });
});

describe('pickWindow / rankGames', () => {
  it('window ไม่เกิน 8 คน และต้องมีคนที่เล่นน้อยกว่าเส้นเสมอ', () => {
    const entries = [E('m', { gameOffset: 0 }), ...Array.from({ length: 12 }, (_, i) => E(`t${i}`, { gameOffset: 1, waitSince: T(i) }))];
    const { mandatory, candidates } = pickWindow(avail(entries).map((p) => [p]));
    assert.deepEqual(mandatory.map(([p]) => p.id), ['m']);
    assert.equal(candidates.length, MAX_WINDOW);
    for (const r of rankGames(avail(entries))) assert.ok(ids(r).includes('m'));
  });
  it('rankGames: อันดับถัดไป (เสนอใหม่) เป็นชุดหรือการแบ่งทีมที่ต่างไป', () => {
    const entries = ['a', 'b', 'c', 'd', 'e'].map((id, i) => E(id, { waitSince: T(i) }));
    const ranked = rankGames(avail(entries));
    assert.equal(ranked.length, 15); // C(5,4) ชุด × 3 แบบแบ่งทีม
    const teams = (r) => [r.teamA, r.teamB].map((t) => t.map((p) => p.id).sort().join('+')).sort().join(' vs ');
    assert.equal(new Set(ranked.map(teams)).size, 15); // ไม่ซ้ำกันเลย
    for (let i = 1; i < ranked.length; i++) assert.ok(ranked[i - 1].score <= ranked[i].score);
  });
  it('rankGames: มีแค่ 4 คน → เสนอใหม่ได้การแบ่งทีมแบบอื่น', () => {
    const ranked = rankGames(avail([E('a', { level: 3 }), E('b', { level: 1 }), E('c', { level: 2 }), E('d', { level: 2 })]));
    assert.equal(ranked.length, 3);
    assert.equal(ranked[0].levelDiff, 0);
    assert.ok(ranked[1].levelDiff > 0);
  });
});

// ---------- ล็อกคู่ + วิธีจัดคู่ ----------
const lock = (a, b) => ({ a, b });
const side = (g, id) => [g.teamA, g.teamB].find((t) => t.some((p) => p.id === id))?.map((p) => p.id).sort().join('+');
const line = (list, over = () => ({})) => list.map((id, i) => E(id, { waitSince: T(i), ...over(id, i) }));

describe('คู่ล็อก', () => {
  it('ลงพร้อมกันและอยู่ฝั่งเดียวกันทุกข้อเสนอ แม้สลับฝั่งแล้วสูสีกว่า', () => {
    const entries = line(['a', 'b', 'c', 'd', 'e', 'f'], (id) => ({ level: { a: 3, b: 3, c: 1, d: 1 }[id] ?? 2 }));
    const ranked = rankGames(avail(entries), [], { locks: [lock('a', 'b')] });
    for (const r of ranked) {
      assert.equal(ids(r).includes('a'), ids(r).includes('b'));
      if (ids(r).includes('a')) assert.equal(side(r, 'a'), 'a+b');
    }
    assert.ok(ranked.some((r) => ids(r).includes('a')));
    assert.ok(ranked.every((r) => !r.released));
  });
  it('ลำดับของคู่ = คนที่เล่นมากกว่า: คู่ไม่แซงคนที่เล่นน้อยกว่าอีกคนในคู่', () => {
    const entries = line(['a', 'b', 'c', 'd', 'e', 'f'], (id) => ({ gameOffset: id === 'b' ? 2 : 1 }));
    const g = suggestNextGame(avail(entries), [], { locks: [lock('a', 'b')] });
    assert.deepEqual(ids(g), ['c', 'd', 'e', 'f']);
  });
  it('เล่นเท่ากัน ลำดับของคู่ = คนที่มารอทีหลัง', () => {
    const entries = line(['a', 'c', 'd', 'e', 'f', 'b']);
    assert.deepEqual(ids(suggestNextGame(avail(entries), [], { locks: [lock('a', 'b')] })), ['c', 'd', 'e', 'f']);
  });
  it('คู่ล็อกเล่นด้วยกันมาแล้วไม่นับเป็นคู่ซ้ำ', () => {
    const games = [G('g1', ['a', 'b'], ['c', 'd']), G('g2', ['a', 'b'], ['e', 'f'])];
    const q = avail(line(['a', 'b', 'c', 'e'], (id) => ({ gameOffset: id === 'c' || id === 'e' ? 1 : 0 })), games);
    const g = suggestNextGame(q, games, { locks: [lock('a', 'b')] });
    assert.equal(side(g, 'a'), 'a+b');
    assert.equal(g.repeatPart, 0);
    const h = pairHistory(games);
    const [a, b, c, e] = ['a', 'b', 'c', 'e'].map((id) => q.find((p) => p.id === id));
    assert.equal(scoreSplit([a, b], [c, e], h).repeatPart, 2);
    assert.equal(scoreSplit([a, b], [c, e], h, { locks: [lock('a', 'b')] }).repeatPart, 0);
  });
  it('คนหนึ่งพัก กลับบ้าน ยังไม่มา กำลังเล่น หรือไม่อยู่ในรอบแล้ว → อีกคนถูกจัดตามปกติ', () => {
    for (const status of ['resting', 'left', 'signed', null]) {
      const entries = line(['a', 'c', 'd', 'e']).concat(status ? [E('b', { status })] : []);
      const g = suggestNextGame(avail(entries), [], { locks: [lock('a', 'b')] });
      assert.deepEqual([ids(g), g.released], [['a', 'c', 'd', 'e'], undefined], String(status));
    }
    const games = [G('g1', ['b', 'x'], ['y', 'z'], 'playing')];
    const entries = line(['a', 'c', 'd', 'e', 'b', 'x', 'y', 'z']);
    assert.deepEqual(ids(suggestNextGame(avail(entries, games), games, { locks: [lock('a', 'b')] })), ['a', 'c', 'd', 'e']);
  });
  it('ใช้คู่ล็อกแล้วคนที่เล่นน้อยกว่าจะโดนข้าม → ไม่ใช้คู่ล็อกเกมนี้ และบอกว่าใครเล่นมากกว่า', () => {
    const entries = line(['a', 'c', 'd', 'e', 'b'], (id) => ({ gameOffset: id === 'b' ? 2 : 1 }));
    const g = suggestNextGame(avail(entries), [], { locks: [lock('a', 'b')] });
    assert.deepEqual(ids(g), ['a', 'c', 'd', 'e']);
    assert.deepEqual(g.released, { a: 'a', b: 'b', more: ['b'] });
  });
  it('คู่ที่เล่นเท่ากันแต่มากกว่าคนอื่น → เหตุผลคือทั้งคู่', () => {
    const entries = line(['a', 'b', 'c', 'd', 'e'], (id) => ({ gameOffset: id === 'a' || id === 'b' ? 1 : 0 }));
    const g = suggestNextGame(avail(entries), [], { locks: [lock('a', 'b')] });
    for (const id of ['c', 'd', 'e']) assert.ok(ids(g).includes(id));
    assert.deepEqual(g.released.more.sort(), ['a', 'b']);
  });
  it('มีคนอื่นที่เล่นเท่ากันมาแทนได้ → คู่ล็อกรอต่อ ไม่ต้องแยกกัน', () => {
    const entries = line(['a', 'b', 'c', 'd', 'e', 'f'], (id) => ({ gameOffset: 'abf'.includes(id) ? 1 : 0 }));
    const g = suggestNextGame(avail(entries), [], { locks: [lock('a', 'b')] });
    assert.deepEqual([ids(g), g.released], [['c', 'd', 'e', 'f'], undefined]);
  });
  it('ล็อกหลายคู่: คู่พบคู่ได้, ถ้าต้องแยกก็แยกคู่เดียว (คู่ที่อยู่ท้ายคิว)', () => {
    const locks = [lock('a', 'b'), lock('c', 'd')];
    const g = suggestNextGame(avail(line(['a', 'b', 'c', 'd'])), [], { locks });
    assert.deepEqual([side(g, 'a'), side(g, 'c')], ['a+b', 'c+d']);
    const five = avail(line(['a', 'b', 'c', 'd', 'e'], (id) => ({ gameOffset: id === 'e' ? 0 : 1 })));
    for (const r of rankGames(five, [], { locks })) {
      assert.ok(ids(r).includes('e'));
      assert.equal(side(r, 'a'), 'a+b');
      assert.deepEqual([r.released.a, r.released.b], ['c', 'd']);
    }
  });
});

describe('วิธีจัดคู่ "มือใกล้กัน"', () => {
  const entries = line(['a', 'b', 'c', 'd', 'e', 'f'], (id, i) => ({ level: [3, 1, 3, 1, 3, 3][i] }));
  const gap = (g) => { const l = [...g.teamA, ...g.teamB].map((p) => p.level); return Math.max(...l) - Math.min(...l); };
  it('เลือก 4 คนที่ระดับใกล้กัน ก่อนคู่ที่ผลรวมเท่ากันแต่มือห่าง', () => {
    assert.equal(gap(suggestNextGame(avail(entries))), 2);
    const g = suggestNextGame(avail(entries), [], { style: 'near' });
    assert.deepEqual([gap(g), g.levelDiff, ids(g)], [0, 0, ['a', 'c', 'e', 'f']]);
  });
  it('คนเล่นน้อยยังได้ลงก่อนเสมอ', () => {
    const q = avail(entries.map((e) => ({ ...e, gameOffset: e.id === 'b' ? 0 : 1 })));
    for (const r of rankGames(q, [], { style: 'near' })) assert.ok(ids(r).includes('b'));
  });
});

describe('pairingOf / isLocked / liveLocks / mateOf', () => {
  it('อ่านจากรอบ; ไม่มีค่า = สูสี ไม่มีคู่ล็อก; โหมดทีมไม่ใช้ทั้งสองอย่าง', () => {
    assert.deepEqual(pairingOf({}), { style: 'even', locks: [] });
    const s = { pairStyle: 'near', pairLocks: [lock('a', 'b')] };
    assert.deepEqual(pairingOf(s), { style: 'near', locks: [lock('a', 'b')] });
    assert.deepEqual(pairingOf({ ...s, queueMode: 'rotate' }).style, 'near');
    assert.deepEqual(pairingOf({ ...s, queueMode: 'teams' }), { style: 'even', locks: [] });
    assert.equal(pairingOf({ pairStyle: 'อื่น' }).style, 'even');
  });
  it('ฝั่งนี้เป็นคู่ล็อกไหม (ไม่สนลำดับ)', () => {
    const locks = [lock('a', 'b')];
    assert.deepEqual([['a', 'b'], ['b', 'a'], ['a', 'c']].map((t) => isLocked(locks, t)), [true, true, false]);
  });
  it('คนที่ยกเลิกหรือถูกลบออกจากรอบ → คู่นั้นไม่นับแล้ว อีกคนไปล็อกกับคนอื่นได้', () => {
    const locks = [lock('a', 'b'), lock('c', 'd')];
    const people = buildQueue(line(['a', 'c', 'd']), []).people;
    assert.deepEqual(liveLocks(locks, people), [lock('c', 'd')]);
    assert.deepEqual(['a', 'c', 'd'].map((id) => mateOf(liveLocks(locks, people), id)), [null, 'd', 'c']);
  });
});

// ---------- จำลองหน้างาน (เกณฑ์ Done ของ Week 2) ----------
function simulate({ people, courts = 2, totalGames = 15, duration = (n) => 10 + ((n * 7) % 6), arrivals = [], pairing }) {
  const session = { courts: Array.from({ length: courts }, (_, i) => ({ id: i + 1, active: true })) };
  let entries = people.map((p) => ({ ...p }));
  const games = [];
  const ends = new Map(); // gameId → เวลาจบ (นาที)
  let now = 0;
  let created = 0;
  const pending = [...arrivals]; // { at: เกมที่ n ถูกสร้าง, entry }
  for (;;) {
    // คนมาสาย: check-in เมื่อสร้างเกมไปแล้วตามจำนวนที่กำหนด
    while (pending.length && created >= pending[0].at) {
      const { entry } = pending.shift();
      const offset = checkInOffset(entries, games, entry.id);
      entries.push({ ...entry, status: 'arrived', gameOffset: offset, waitSince: T(now) });
    }
    // เติมทุกคอร์ทว่าง
    for (const court of freeCourts(session, games)) {
      if (created >= totalGames) break;
      const g = suggestNextGame(buildQueue(entries, games).available, games, pairing);
      if (!g) break;
      const id = `g${++created}`;
      games.push({ id, court, teamA: g.teamA.map((p) => p.id), teamB: g.teamB.map((p) => p.id), status: 'playing' });
      ends.set(id, now + duration(created));
    }
    const playing = games.filter((g) => g.status === 'playing');
    if (!playing.length) break;
    // จบเกมที่จบเร็วสุด → 4 คนกลับเข้าคิว (waitSince = ตอนจบ)
    const next = playing.reduce((a, b) => (ends.get(a.id) <= ends.get(b.id) ? a : b));
    now = ends.get(next.id);
    next.status = 'done';
    const four = new Set([...next.teamA, ...next.teamB]);
    entries = entries.map((e) => (four.has(e.id) ? { ...e, waitSince: T(now) } : e));
  }
  return { entries, games, q: buildQueue(entries, games) };
}

describe('จำลอง: 10 คน 2 คอร์ท 15 เกม (เกณฑ์ Done)', () => {
  const levels = [1, 1, 2, 2, 2, 2, 3, 3, 3, 1];
  const people = levels.map((level, i) => E(`p${i + 1}`, { level, waitSince: T(0) + i }));
  const { games, q } = simulate({ people });

  it('สร้างครบ 15 เกม และไม่มีใครถูกจัดลง 2 คอร์ทพร้อมกัน', () => {
    assert.equal(games.length, 15);
    assert.ok(games.every((g) => g.status === 'done'));
    assert.ok(games.every((g) => new Set([...g.teamA, ...g.teamB]).size === 4));
  });
  it('คนเล่นมากสุด − น้อยสุด ≤ 1 เกม', () => {
    const counts = [...q.people.values()].map((p) => p.gamesPlayed);
    assert.equal(counts.reduce((a, b) => a + b, 0), 60);
    assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, `counts=${counts}`);
  });
  it('ระหว่างทาง (นับเกมที่เริ่มแล้ว) ส่วนต่างไม่เกิน 2', () => {
    // ระหว่างทางอาจห่าง 2 ได้ชั่วคราว: คนที่เล่นน้อยสุดยังติดเกมอยู่ จึงจัดลงคอร์ทที่ว่างไม่ได้
    for (let n = 1; n <= games.length; n++) {
      const started = games.slice(0, n).map((g) => ({ ...g, status: 'done' }));
      const counts = buildQueue(people, started);
      const c = [...counts.people.values()].map((p) => p.gamesPlayed);
      assert.ok(Math.max(...c) - Math.min(...c) <= 2, `หลังเกม ${n}: ${c}`);
    }
  });
  it('บาลานซ์ระดับมือมาก่อนเลี่ยงคู่ซ้ำ (ตามลำดับ ③ > ④ ใน spec)', () => {
    // ทุกเกมต้องใช้การแบ่งทีมที่ levelDiff ต่ำสุดในบรรดา 3 แบบของ 4 คนนั้น
    const lvl = Object.fromEntries(people.map((p) => [p.id, p.level]));
    for (const g of games) {
      const [a, b] = g.teamA; const [c, d] = g.teamB;
      const diff = (x, y, z, w) => Math.abs(lvl[x] + lvl[y] - lvl[z] - lvl[w]);
      const chosen = diff(a, b, c, d);
      assert.ok(chosen <= Math.min(diff(a, c, b, d), diff(a, d, b, c)), g.id);
    }
  });
});

describe('จำลอง: ล็อกคู่ทั้งคืน', () => {
  const people = (n) => Array.from({ length: n }, (_, i) => E(`p${i + 1}`, { level: [1, 2, 3, 2][i % 4], waitSince: T(0) + i }));
  const together = (games, { a, b }) => games.filter((g) => [g.teamA, g.teamB].some((t) => t.includes(a) && t.includes(b))).length;
  for (const style of ['even', 'near']) {
    it(`12 คน 2 คอร์ท ล็อก 2 คู่ (${style}): เล่นด้วยกันทุกเกม และทุกคนได้เล่นเท่ากัน`, () => {
      const locks = [lock('p1', 'p6'), lock('p3', 'p11')];
      const { games, q } = simulate({ people: people(12), totalGames: 18, pairing: { style, locks } });
      const played = [...q.people.values()].map((p) => p.gamesPlayed);
      assert.equal(games.length, 18);
      assert.ok(Math.max(...played) - Math.min(...played) <= 1, `${played}`);
      for (const l of locks) assert.deepEqual([q.people.get(l.a).gamesPlayed, q.people.get(l.b).gamesPlayed], Array(2).fill(together(games, l)));
    });
  }
  it('5 คน 1 คอร์ท ล็อก 2 คู่ (คนไม่พอ): ยังจัดได้ทุกเกม และทุกคนได้เล่นเท่ากัน', () => {
    const { games, q } = simulate({ people: people(5), courts: 1, totalGames: 15, pairing: { locks: [lock('p1', 'p2'), lock('p3', 'p4')] } });
    const played = [...q.people.values()].map((p) => p.gamesPlayed);
    assert.equal(games.length, 15);
    assert.ok(Math.max(...played) - Math.min(...played) <= 1, `${played}`);
  });
});

describe('จำลอง: มาสาย 2 คน (หลังเกมที่ 6)', () => {
  const people = Array.from({ length: 8 }, (_, i) => E(`p${i + 1}`, { level: (i % 3) + 1, waitSince: T(0) + i }));
  const arrivals = [
    { at: 6, entry: E('late1', { level: 2, status: 'signed' }) },
    { at: 6, entry: E('late2', { level: 3, status: 'signed' }) },
  ];
  const { q } = simulate({ people, arrivals, totalGames: 16 });
  it('effectiveGames ของทุกคนห่างกันไม่เกิน 1 และคนมาสายได้เล่นจริง', () => {
    const all = [...q.people.values()];
    const eff = all.map((p) => p.effectiveGames);
    assert.ok(Math.max(...eff) - Math.min(...eff) <= 1, `eff=${eff}`);
    assert.ok(q.people.get('late1').gamesPlayed > 0);
    assert.ok(q.people.get('late2').gamesPlayed > 0);
    assert.ok(q.people.get('late1').gameOffset > 0);
  });
});
