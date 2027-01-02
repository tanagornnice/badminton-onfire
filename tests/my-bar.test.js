// Unit test: js/my-bar.js — แถบสถานะของฉันในหน้าคิวสด
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { myBar, signBar, payBar } from '../js/my-bar.js';
import { buildQueue } from '../js/queue-state.js';
import { teamQueue } from '../js/team-queue.js';

const open = { status: 'open', courts: [{ id: 1, active: true }] };
const E = (id, status = 'arrived', waitSince = 1) => ({ id, name: id, status, waitSince, gameOffset: 0 });
const play = (ids, x = {}) => ({ id: 'g1', court: 1, status: 'playing', teamA: ids.slice(0, 2), teamB: ids.slice(2), ...x });
const bar = (entries, { games = [], session = open, confirmed = entries.map((e) => e.id), teams = null, myId = 'ก' } = {}) => {
  const q = buildQueue(entries, games);
  return myBar({
    myId, q, games, session, confirmedIds: new Set(confirmed),
    teams: teams || [], tq: teams ? teamQueue(teams, q.people, games, games.some((g) => g.status === 'playing') ? [] : [1]) : null,
  });
};

describe('myBar คิวรายคน', () => {
  it('ไม่รู้ว่าฉันคือใคร / ไม่ได้ลงชื่อ → ไม่มีแถบ', () => {
    assert.equal(bar([E('ข')]), null);
    assert.equal(bar([E('ก')], { myId: null }), null);
  });
  it('รอคิว → ลำดับ + ปุ่มพัก', () => {
    assert.deepEqual(bar([E('ก', 'arrived', 5), E('ข', 'arrived', 1)]),
      { big: '2', title: 'รอคิวอยู่', sub: 'รอให้ครบ 4 คน ตอนนี้มี 2', action: 'rest' });
  });
  it('อยู่คู่ที่ระบบจะเสนอ → บอกว่าอยู่คู่ถัดไป + คู่กับใคร', () => {
    const b = bar(['ก', 'ข', 'ค', 'ง'].map((i, n) => E(i, 'arrived', n)));
    assert.deepEqual(b, { big: null, title: 'คุณอยู่คู่ถัดไป', sub: 'คาดว่าคู่กับ ข', action: 'rest' });
  });
  it('แอดมินล็อกคู่ไว้ → บอกคู่ที่ล็อก', () => {
    const b = bar(['ก', 'ข', 'ค', 'ง'].map((i, n) => E(i, 'arrived', n)), { session: { ...open, pairLocks: [{ a: 'ง', b: 'ก' }] } });
    assert.equal(b.sub, 'คาดว่าคู่กับ ง');
  });
  it('มีคู่ถัดไปแต่ไม่มีฉัน → บอกตรง ๆ', () => {
    const b = bar([E('ก', 'arrived', 9), ...['ข', 'ค', 'ง', 'จ'].map((i, n) => E(i, 'arrived', n))]);
    assert.deepEqual(b, { big: '5', title: 'รอคิวอยู่', sub: 'ยังไม่ใช่คู่ถัดไป · รอ 5 คน', action: 'rest' });
  });
  it('เพิ่งเริ่มเกม → เรียกลงคอร์ท, ผ่านไปแล้ว → กำลังเล่น', () => {
    const ids = ['ก', 'ข', 'ค', 'ง'];
    const at = (ms) => bar(ids.map((i) => E(i)), { games: [play(ids, { startedAt: Date.now() - ms })] });
    assert.equal(at(10000).title, 'ลงคอร์ท 1 ได้เลย');
    assert.equal(at(10000).sub, 'คู่กับ ข');
    assert.equal(at(5 * 60000).title, 'กำลังเล่น คอร์ท 1');
  });
  it('กำลังเล่น → จบเกม', () => {
    const ids = ['ก', 'ข', 'ค', 'ง'];
    const b = bar(ids.map((i) => E(i)), { games: [play(ids)] });
    assert.equal(b.title, 'กำลังเล่น คอร์ท 1');
    assert.equal(b.action, 'finish');
  });
  it('เกมยังโหลดไม่ถึง (มีแค่ currentGame) → ไม่มีปุ่มจบเกม', () => {
    const b = bar([{ ...E('ก'), currentGame: 'gx' }]);
    assert.equal(b.title, 'กำลังเล่น');
    assert.equal(b.action, null);
  });
  it('พัก / กลับแล้ว / ยังไม่มา', () => {
    assert.equal(bar([E('ก', 'resting')]).action, 'resume');
    assert.equal(bar([E('ก', 'left')]).action, 'checkin');
    assert.equal(bar([E('ก', 'signed')]).action, 'checkin');
  });
  it('รายชื่อสำรอง check-in เองไม่ได้', () => {
    const b = bar([E('ก', 'signed')], { confirmed: [] });
    assert.equal(b.action, null);
    assert.match(b.sub, /แจ้งแอดมิน/);
  });
  it('รอบปิดแล้ว → มียอดแล้วไปดูยอด', () => {
    assert.equal(bar([E('ก')], { session: { ...open, status: 'closed', perHead: 90 } }).action, 'bill');
  });
  it('รอบปิดแล้ว ยังไม่มียอด → ไม่มีปุ่ม', () => {
    for (const st of ['arrived', 'resting', 'left', 'signed']) {
      const b = bar([E('ก', st)], { session: { ...open, status: 'closed' } });
      assert.equal(b.title, 'รอบนี้ปิดแล้ว');
      assert.equal(b.action, null);
    }
  });
});

describe('myBar โหมดทีม', () => {
  const session = { ...open, queueMode: 'teams' };
  const teams = [{ id: 't1', players: ['ก', 'ข'] }, { id: 't2', players: ['ค', 'ง'] }];
  const all = ['ก', 'ข', 'ค', 'ง'];
  it('รอคิว → ลำดับทีม', () => {
    const b = bar([E('ก', 'arrived', 9), E('ข'), E('ค'), E('ง')], { session, teams });
    assert.deepEqual(b, { big: '2', title: 'ทีม ก + ข', sub: 'รอคิว จาก 2 ทีม', action: 'rest' });
  });
  it('คู่ไม่พร้อม → บอกว่าใคร', () => {
    assert.equal(bar([E('ก'), E('ข', 'resting'), E('ค'), E('ง')], { session, teams }).sub, 'ยังไม่พร้อม: ข พัก');
    assert.equal(bar([E('ก'), E('ค'), E('ง')], { session, teams }).sub, 'ยังไม่พร้อม: คู่ของคุณยกเลิกแล้ว');
  });
  it('ไม่มีทีม', () => {
    assert.equal(bar(all.map((i) => E(i)), { session, teams: [teams[1]] }).title, 'ยังไม่มีทีม');
  });
  it('ครองคอร์ท', () => {
    const won = play(all, { status: 'done', winner: 'A', teamAId: 't1', teamBId: 't2', endedAt: 5 });
    const b = bar(all.map((i) => E(i)), { session, teams, games: [won] });
    assert.equal(b.big, null);
    assert.equal(b.sub, 'ครองคอร์ท 1 · ชนะติด 1/2');
  });
  it('คอร์ทที่ตั้งชื่อไว้ → ใช้ชื่อจริงทุกสถานะ', () => {
    const named = { ...session, courts: [{ id: 1, active: true, name: 'A5' }] };
    const won = play(all, { status: 'done', winner: 'A', teamAId: 't1', teamBId: 't2', endedAt: 5 });
    assert.match(bar(all.map((i) => E(i)), { session: named, teams, games: [won] }).sub, /^ครองคอร์ท A5 /);
    const now = play(all, { startedAt: Date.now() });
    assert.equal(bar(all.map((i) => E(i)), { session: { ...open, courts: named.courts }, games: [now] }).title, 'ลงคอร์ท A5 ได้เลย');
    assert.equal(bar(all.map((i) => E(i)), { session: { ...open, courts: named.courts }, games: [{ ...now, startedAt: 5 }] }).title, 'กำลังเล่น คอร์ท A5');
  });
});

describe('signBar (หน้าลงชื่อ)', () => {
  const session = { ...open, capacity: 2 };
  const me = { id: 'ก', name: 'ก' };
  const S = (id, i, status = 'signed') => ({ id, name: id, status, signedAt: i });
  const go = (entries, x = {}) => signBar({ me, entries, games: [], session, ...x });
  it('ยังไม่ลง → บอกลำดับที่จะได้', () => {
    assert.deepEqual(go([S('ข', 1)]), { big: null, title: 'ก ยังไม่ได้ลงชื่อ', sub: 'จะได้ลำดับที่ 2', action: 'signup' });
    assert.equal(go([S('ข', 1), S('ค', 2)]).sub, 'เต็มแล้ว จะเป็นสำรองลำดับที่ 1');
  });
  it('เคยยกเลิก → ลงใหม่ได้ ไม่นับตัวเอง', () => {
    const b = go([S('ก', 1, 'cancelled'), S('ข', 2)]);
    assert.equal(b.title, 'ก ยกเลิกไปแล้ว');
    assert.equal(b.sub, 'จะได้ลำดับที่ 2');
  });
  it('ได้ที่แล้ว / สำรอง', () => {
    assert.deepEqual(go([S('ข', 1), S('ก', 2)]), { big: null, title: 'ได้ที่แล้ว', sub: 'ลำดับที่ 2', action: 'checkin' });
    const b = go([S('ข', 1), S('ค', 2), S('ก', 3)]);
    assert.equal(b.title, 'สำรองลำดับที่ 1');
    assert.equal(b.action, null);
  });
  it('เลื่อนจากสำรองขึ้นมาได้ที่ → บอกให้รู้', () => {
    assert.deepEqual(go([S('ข', 1), S('ก', 3)], { waited: true }),
      { big: null, title: 'คุณได้ที่แล้ว', sub: 'เลื่อนจากสำรอง · ลำดับที่ 2', action: 'checkin' });
    assert.equal(go([S('ข', 1), S('ค', 2), S('ก', 3)], { waited: true }).title, 'สำรองลำดับที่ 1');
  });
  it('มาถึงแล้ว → เหมือนแถบหน้าคิวสด แต่จบเกมไปทำที่คิวสด', () => {
    assert.equal(go([{ ...S('ก', 1, 'arrived'), waitSince: 1, gameOffset: 0 }]).action, 'rest');
    const ids = ['ก', 'ข', 'ค', 'ง'];
    const b = go(ids.map((id, i) => ({ ...S(id, i, 'arrived'), gameOffset: 0 })), { games: [play(ids)] });
    assert.equal(b.title, 'กำลังเล่น คอร์ท 1');
    assert.equal(b.action, 'queue');
  });
  it('รอบปิด → ไปดูยอด', () => {
    const closed = { ...session, status: 'closed' };
    assert.deepEqual(go([S('ก', 1, 'left')], { session: { ...closed, perHead: 1250 } }),
      { big: null, title: 'รอบนี้ปิดแล้ว', sub: 'คนละ 1,250 บาท', action: 'bill' });
    assert.equal(go([], { session: closed }).action, null);
  });
});

describe('payBar (หน้าจ่ายเงิน)', () => {
  it('ค้าง / แจ้งแล้ว / จ่ายแล้ว / ไม่ใช่คนในรอบ', () => {
    assert.equal(payBar({ paid: false }).action, 'claim');
    assert.equal(payBar({ paid: false, paidClaimedAt: 5 }).action, 'unclaim');
    assert.equal(payBar({ paid: true, paidClaimedAt: 5 }), null);
    assert.equal(payBar(undefined), null);
  });
});
