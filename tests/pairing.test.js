// Unit tests: js/pairing.js — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { suggestNextGame, rankGames, pickWindow, bestSplit, scoreSplit, MAX_WINDOW } from '../js/pairing.js';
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
    const { mandatory, candidates } = pickWindow(avail(entries));
    assert.deepEqual(mandatory.map((p) => p.id), ['m']);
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

// ---------- จำลองหน้างาน (เกณฑ์ Done ของ Week 2) ----------
function simulate({ people, courts = 2, totalGames = 15, duration = (n) => 10 + ((n * 7) % 6), arrivals = [] }) {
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
      const g = suggestNextGame(buildQueue(entries, games).available, games);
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
