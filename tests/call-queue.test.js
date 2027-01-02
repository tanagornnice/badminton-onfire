// Unit test: js/call-queue.js — เกมไหนต้องเรียก เรียกก่อนหลังยังไง เตือนคู่ถัดไปเมื่อไร — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createCallQueue, nextUp, WARN } from '../js/call-queue.js';
import { buildQueue } from '../js/queue-state.js';

const T0 = 1_800_000_000_000;
const MIN = 60_000;
const game = (id, court, at = T0, more = {}) => ({ id, court, status: 'playing', startedAt: at, teamA: ['a' + id, 'b' + id], teamB: ['c' + id, 'd' + id], ...more });
/** คิวที่เปิดหน้ามานานแล้ว ไม่มีเกมค้าง */
const queue = (games = []) => { const q = createCallQueue(T0 - 10 * MIN); q.update(games, { live: false, now: T0 }); return q; };
const live = { live: true, now: T0 };
const order = (q, now = T0) => { const out = []; for (let j; (j = q.next(now)) && out.length < 9;) { out.push(j === WARN ? 'เตือน' : j.game.id); q.done(j, true); } return out; };

describe('เกมที่ต้องเรียก', () => {
  it('เกมที่เริ่มหลังเปิดหน้า = เรียก แล้วเตือนคู่ถัดไป', () => {
    const q = queue();
    q.update([game('g1', 1)], live);
    assert.deepEqual(order(q), ['g1', 'เตือน']);
  });
  it('เกมที่เล่นอยู่ก่อนเปิดหน้า = ไม่เรียก แม้ข้อมูลมาใหม่', () => {
    const q = queue([game('g1', 1)]);
    q.update([game('g1', 1)], live);
    assert.deepEqual(order(q), []);
  });
  it('เปิดหน้าตอนเน็ตช้า: เกมที่เริ่มก่อนเปิดหน้ามาถึงทีหลัง = ไม่เรียก', () => {
    const q = createCallQueue(T0);
    q.update([], { live: false, now: T0 });
    q.update([game('g1', 1, T0 - MIN)], { live: true, now: T0 + 5000 });
    assert.deepEqual(order(q), []);
  });
  it('นาฬิกาเครื่องเร็วกว่า server เล็กน้อย = ยังเรียก', () => {
    const q = createCallQueue(T0);
    q.update([game('g1', 1, T0 - 20_000)], { live: true, now: T0 + 5000 });
    assert.deepEqual(order(q)[0], 'g1');
  });
  it('เน็ตหลุดแล้วกลับมา: เรียกเฉพาะเกมที่เริ่มไม่เกิน 2 นาที', () => {
    const q = queue();
    q.update([game('g1', 1, T0 - 2 * MIN - 1), game('g2', 2, T0 - 2 * MIN)], live);
    assert.deepEqual(order(q), ['g2', 'เตือน']);
  });
  it('เวลาเริ่มยังไม่กลับจาก server = นับว่าเพิ่งเริ่ม', () => {
    const q = queue();
    q.update([game('g1', 1, null)], live);
    assert.equal(order(q)[0], 'g1');
  });
  it('เริ่มตอนปิดเสียงอยู่ = ไม่เรียกย้อนหลังเมื่อเปิดเสียง', () => {
    const q = queue();
    q.update([game('g1', 1)], { live: false, now: T0 });
    q.update([game('g1', 1)], live);
    assert.deepEqual(order(q), []);
  });
  it('เครื่องยังไม่ยอมส่งเสียงจนเกิน 2 นาที = ไม่เรียกย้อนหลัง', () => {
    const q = queue();
    q.update([game('g1', 1)], live);
    assert.deepEqual(order(q, T0 + 2 * MIN + 1), []);
  });
});

describe('ลำดับ', () => {
  it('สองคอร์ทพร้อมกัน = เรียกทีละคอร์ทตามเวลาเริ่ม แล้วเตือนครั้งเดียวตอนท้าย', () => {
    const q = queue();
    q.update([game('g2', 2, T0), game('g1', 1, T0 - 1000)], live);
    assert.deepEqual(order(q), ['g1', 'g2', 'เตือน']);
  });
  it('มีเกมใหม่ระหว่างเตือน = เรียกก่อน แล้วเตือนใหม่ตอนท้าย', () => {
    const q = queue();
    q.update([game('g1', 1)], live);
    q.done(q.next(T0), true);
    const warning = q.next(T0);
    q.update([game('g1', 1), game('g2', 2)], live);
    q.done(warning, false);
    assert.deepEqual(order(q), ['g2', 'เตือน']);
  });
  it('เกมจบหรือถูกยกเลิก = ออกจากคิว ไม่เตือน', () => {
    const q = queue();
    q.update([game('g1', 1), game('g2', 2)], live);
    const [first] = [q.next(T0)];
    q.update([game('g2', 2, T0, { status: 'done' })], live);
    assert.equal(q.has(first), false);
    assert.deepEqual(order(q), []);
  });
  it('กดหยุดคอร์ทหนึ่ง = ไม่เตือนต่อ แต่อีกคอร์ทยังเรียก', () => {
    const q = queue();
    q.update([game('g1', 1), game('g2', 2)], live);
    q.drop(1);
    assert.deepEqual(order(q), ['g2', 'เตือน']);
    q.update([game('g3', 1)], live);
    q.drop(1);
    assert.deepEqual(order(q), []);
  });
  it('แตะเรียกซ้ำ = 1 งาน ไม่เตือน และแตะซ้อนไม่เพิ่ม', () => {
    const g = game('g1', 1);
    const q = queue([g]);
    q.again(g);
    q.again(g);
    assert.equal(q.next(T0).auto, false);
    assert.deepEqual(order(q), ['g1']);
  });
  it('แตะเรียกซ้ำเกมที่เริ่มนานแล้วได้', () => {
    const g = game('g1', 1, T0 - 20 * MIN);
    const q = queue([g]);
    q.again(g);
    assert.deepEqual(order(q), ['g1']);
  });
  it('รู้ว่าคอร์ทไหนรออยู่; ล้างแล้วไม่เหลืออะไร', () => {
    const q = queue();
    q.update([game('g1', 1), game('g2', 2)], live);
    assert.deepEqual([q.waiting(1), q.waiting(2), q.waiting(3)], [true, true, false]);
    q.clear();
    assert.deepEqual(order(q), []);
  });
});

describe('คู่ถัดไปที่ต้องเตือน', () => {
  const session = { courts: [{ id: 1, active: true }, { id: 2, active: false }], capacity: 12 };
  const people = (n) => Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: 'ผู้เล่น' + (i + 1), level: 2, status: 'arrived', gameOffset: 0, waitSince: T0 + i }));
  const on = { id: 'g', court: 1, status: 'playing', startedAt: T0, teamA: ['p1', 'p2'], teamB: ['p3', 'p4'] };
  const ask = (n, games, s = session) => nextUp(s, buildQueue(people(n), games), games);

  it('คอร์ทเต็มและรอครบ 4 คน = 2 ฝั่ง ฝั่งละ 2 คน', () => {
    const next = ask(8, [on]);
    assert.deepEqual(next.map((t) => t.length), [2, 2]);
    assert.deepEqual(next.flat().sort(), ['p5', 'p6', 'p7', 'p8']);
  });
  it('รอไม่ครบ 4 หรือยังมีคอร์ทว่าง = ไม่เตือน', () => {
    assert.equal(ask(7, [on]), null);
    assert.equal(ask(8, []), null);
  });
  it('ใช้คู่ล็อกและวิธีจัดคู่ของรอบ (ตรงกับที่แอดมินเห็น)', () => {
    const sides = (s) => ask(8, [on], s).map((t) => t.sort().join('+'));
    assert.ok(!sides(session).includes('p5+p8'));
    assert.ok(sides({ ...session, pairLocks: [{ a: 'p8', b: 'p5' }] }).includes('p5+p8'));
  });
  it('โหมดทีม = ทีมแรกที่รอ, ไม่มีทีมรอ = ไม่เตือน', () => {
    const teams = [['p1', 'p2'], ['p3', 'p4'], ['p5', 'p6']].map((players, i) => ({ id: 't' + (i + 1), players }));
    const game = { ...on, teamAId: 't1', teamBId: 't2' };
    assert.deepEqual(ask(6, [game], { ...session, queueMode: 'teams', teams }), [['p5', 'p6']]);
    assert.equal(ask(6, [game], { ...session, queueMode: 'teams', teams: teams.slice(0, 2) }), null);
  });
});
