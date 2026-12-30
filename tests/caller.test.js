// Unit test: js/caller.js — เรียกลงคอร์ทเอง: เปิด/ปิด แตะจอก่อน เรียก เตือน หยุด เครื่องตัดเสียง — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createCaller } from '../js/caller.js';
import { clipKey, wordsOf } from '../js/voice.js';

const T0 = 1_800_000_000_000;
/** ให้งานที่ค้างอยู่เดินจนสุด (ไม่อิงเวลาจริง) */
const flush = async (n = 60) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const session = { id: 's1', capacity: 12, status: 'open', courts: [{ id: 1, active: true, name: '5' }, { id: 2, active: true, name: '6' }] };
const entries = Array.from({ length: 12 }, (_, i) => ({ id: 'm' + (i + 1), name: 'ผู้เล่น' + (i + 1), level: 2, status: 'arrived', gameOffset: 0, signedAt: i, waitSince: T0 + i }));
const members = entries.map(({ id, name }) => ({ id, name, active: true }));
const game = (id, court, n, at = T0) => ({ id, court, status: 'playing', startedAt: at, teamA: ['m' + n, 'm' + (n + 1)], teamB: ['m' + (n + 2), 'm' + (n + 3)] });
const old = game('old', 2, 5, T0 - 9 * 60_000);   // คอร์ท 6 เล่นอยู่ก่อนแล้ว
const clips = (skip = []) => new Map([...wordsOf(session), ...members.map((m) => ({ ...m, say: m.name }))].filter((i) => !skip.includes(i.id))
  .map((i) => [clipKey('Kore', i.id), { key: clipKey('Kore', i.id), id: i.id, name: i.name, text: i.say }]));

/** ตัวเล่นจำลอง: จำว่าพูดอะไร, slow = ค้างที่แต่ละคำจนกว่าจะสั่ง step(), broken = เครื่องไม่ยอมส่งเสียงจนกว่าจะแตะ */
function rig({ on = true, have = clips(), broken = false, thai = false, slow = false } = {}) {
  const said = [], states = [], shown = [];
  let clock = T0, run = 0, saved = on, go = () => {};
  const phone = { broken };
  const maker = (name) => ({
    async play(steps, onStep = () => {}) {
      const mine = ++run;
      if (phone.broken) throw new Error('เครื่องยังไม่ยอมเปิดเสียง');
      for (const s of steps) {
        said.push(s.id ? (name === 'player' ? '' : 'เครื่อง:') + s.id.replace('w:', '') : 'กริ่ง');
        onStep(s);
        if (slow) await new Promise((r) => { go = r; });
        if (run !== mine) { onStep(null); return false; }
      }
      onStep(null);
      return true;
    },
    stop() { run += 1; go(); }, close() { run += 1; go(); },
  });
  const player = { ...maker('player'), ready: () => !phone.broken, wake: async () => !phone.broken };
  const speaker = { ...maker('speaker'), ready: () => thai, wake() {} };
  const doc = new EventTarget();
  const caller = createCaller({
    player, speaker, doc, now: () => clock, pause: () => flush(2),
    store: { load: async () => have, voice: () => 'Kore', on: () => saved, setOn: (v) => { saved = v; } },
    onState: () => states.push(caller.state()), onStep: () => shown.push(caller.now()),
  });
  const look = (games, x = {}) => caller.look({ session, entries, games, members, ...x });
  /** เปิดหน้ามาแล้วพักหนึ่ง */
  const opened = async (games = [old]) => { look(games); await flush(); clock += 5000; look(games); await flush(); };
  const step = async (n = 1) => { for (let i = 0; i < n; i++) { go(); await flush(6); } };
  return { caller, look, opened, step, said, states, shown, doc, phone, saved: () => saved, later: (ms) => { clock += ms; } };
}
const once = ['ลงคอร์ท 5', 'm1', 'm2', 'พบ', 'm3', 'm4', 'คอร์ท 5'];
const warn = ['คู่ถัดไป เตรียมตัว', 'm9', 'm10', 'm11', 'm12'];
const same = (a, b) => assert.deepEqual([...a].sort(), [...b].sort());

describe('เกมเริ่ม', () => {
  it('กริ่ง 1 ครั้ง เรียก 2 ครั้ง แล้วเตือนคู่ถัดไป', async () => {
    const r = rig();
    await r.opened();
    assert.deepEqual([r.said, r.caller.state()], [[], 'on']);
    r.look([old, game('g1', 1, 1)]);
    await flush();
    assert.deepEqual(r.said.slice(0, 15), ['กริ่ง', ...once, ...once]);
    same(r.said.slice(15), warn);
  });
  it('บอกว่ากำลังพูดคอร์ทไหน ชื่อใคร แล้วบอกว่าเตือนอยู่ แล้วว่าง', async () => {
    const r = rig();
    await r.opened();
    r.look([old, game('g1', 1, 1)]);
    await flush();
    const first = r.shown.find((s) => s?.id === 'm1');
    assert.deepEqual([first.court, first.next], [1, false]);
    const next = r.shown.find((s) => s?.id === 'm9');
    assert.deepEqual([next.court, next.next], [null, true]);
    assert.equal(r.caller.now(), null);
  });
  it('ยังมีคอร์ทว่าง = เรียก แต่ไม่เตือน', async () => {
    const r = rig();
    await r.opened([]);
    r.look([game('g1', 1, 1)]);
    await flush();
    assert.deepEqual(r.said, ['กริ่ง', ...once, ...once]);
  });
  it('เกมถูกยกเลิกกลางคัน = เงียบทันที ไม่พูดครั้งที่เหลือ', async () => {
    const r = rig({ slow: true });
    await r.opened();
    r.look([old, game('g1', 1, 1)]);
    await r.step(4);
    r.look([old]);
    await r.step(9);
    assert.deepEqual(r.said, ['กริ่ง', ...once.slice(0, 4)]);
    assert.equal(r.caller.now(), null);
  });
  it('เกมใหม่เริ่มระหว่างเตือน = หยุดเตือน เรียกคอร์ทนั้นก่อน', async () => {
    const r = rig({ slow: true });
    await r.opened();
    const g1 = game('g1', 1, 1);
    r.look([old, g1]);
    await r.step(16);
    assert.equal(r.caller.now()?.next, true);
    r.look([g1, { ...old, status: 'done', endedAt: T0 }, game('g2', 2, 9)]);
    await r.step(2);
    assert.deepEqual(r.said.slice(-2), ['กริ่ง', 'ลงคอร์ท 6']);
    r.caller.close();
  });
  it('รอบปิด = เงียบ ไม่มีอะไรค้าง', async () => {
    const r = rig({ slow: true });
    await r.opened();
    r.look([old, game('g1', 1, 1)]);
    await r.step(3);
    r.caller.look(null);
    await r.step(5);
    assert.deepEqual([r.said.length, r.caller.now()], [4, null]);
  });
});

describe('แตะที่ชื่อคอร์ท', () => {
  it('ไม่ได้เรียกอยู่ = เรียกซ้ำ 1 ครั้ง ไม่มีกริ่ง ไม่เตือน', async () => {
    const r = rig();
    const g1 = game('g1', 1, 1);
    await r.opened([old, g1]);
    r.caller.tapCourt(g1);
    await flush();
    assert.deepEqual(r.said, once);
  });
  it('กำลังเรียกอยู่ = หยุด และไม่เตือนต่อ', async () => {
    const r = rig({ slow: true });
    await r.opened();
    const g1 = game('g1', 1, 1);
    r.look([old, g1]);
    await r.step(3);
    assert.equal(r.caller.courtState(1), 'now');
    r.caller.tapCourt(g1);
    await r.step(5);
    assert.deepEqual([r.said.length, r.caller.courtState(1)], [4, null]);
  });
  it('อีกคอร์ทกำลังเรียก = รอคิว แตะอีกทีเลิกรอ', async () => {
    const r = rig({ slow: true });
    await r.opened();
    r.look([old, game('g1', 1, 1)]);
    await r.step(2);
    r.caller.tapCourt(old);
    assert.equal(r.caller.courtState(2), 'wait');
    r.caller.tapCourt(old);
    assert.equal(r.caller.courtState(2), null);
    r.caller.close();
  });
});

describe('เปิดปิดเสียง', () => {
  it('เริ่มต้นปิด: เกมเริ่มก็ไม่พูด', async () => {
    const r = rig({ on: false });
    await r.opened();
    r.look([old, game('g1', 1, 1)]);
    await flush();
    assert.deepEqual([r.said, r.caller.state()], [[], 'off']);
  });
  it('กดเปิด = ได้ยินกริ่งเลย จำไว้ในเครื่อง ไม่เรียกเกมที่เริ่มไปแล้ว', async () => {
    const r = rig({ on: false });
    await r.opened([old, game('g1', 1, 1)]);
    assert.equal(await r.caller.toggle(), true);
    await flush();
    assert.deepEqual([r.said, r.caller.state(), r.saved()], [['กริ่ง'], 'on', true]);
  });
  it('กดปิดระหว่างเรียก = เงียบทันที', async () => {
    const r = rig({ slow: true });
    await r.opened();
    r.look([old, game('g1', 1, 1)]);
    await r.step(3);
    await r.caller.toggle();
    await r.step(5);
    assert.deepEqual([r.said.length, r.caller.state(), r.saved()], [4, 'off', false]);
  });
  it('เครื่องที่ไม่มีเสียงของคนในรอบ = เปิดไม่ได้ และไม่เปิดเองแม้เคยเปิดไว้', async () => {
    const r = rig({ have: new Map() });
    await r.opened();
    assert.equal(r.caller.state(), 'off');
    assert.equal(await r.caller.toggle(), false);
    assert.equal(r.caller.state(), 'off');
  });
});

describe('เครื่องยังไม่ยอมส่งเสียง', () => {
  it('ขอให้แตะจอ; แตะตรงไหนก็ได้แล้วเรียกเกมที่เพิ่งเริ่ม', async () => {
    const r = rig({ broken: true });
    await r.opened();
    assert.equal(r.caller.state(), 'need');
    r.look([old, game('g1', 1, 1)]);
    r.phone.broken = false;
    r.doc.dispatchEvent(new Event('click'));
    await flush();
    assert.equal(r.caller.state(), 'on');
    assert.deepEqual(r.said.slice(0, 8), ['กริ่ง', ...once]);
  });
  it('แตะช้าเกิน 2 นาที = ไม่เรียกย้อนหลัง', async () => {
    const r = rig({ broken: true });
    await r.opened();
    r.look([old, game('g1', 1, 1)]);
    r.later(130_000);
    r.phone.broken = false;
    r.doc.dispatchEvent(new Event('touchend'));
    await flush();
    assert.deepEqual([r.said, r.caller.state()], [[], 'on']);
  });
  it('แตะโดนปุ่มเสียงพอดี: แตะเดียวต้องไม่กลายเป็นปิดเสียง', async () => {
    const r = rig({ broken: true });
    await r.opened();
    r.phone.broken = false;
    r.doc.dispatchEvent(new Event('touchend'));
    await flush();
    await r.caller.toggle();
    assert.deepEqual([r.caller.state(), r.saved()], ['on', true]);
    r.later(2000);
    await r.caller.toggle();
    assert.equal(r.caller.state(), 'off');
  });
  it('แตะโดนชื่อคอร์ทพอดี: แตะเดียวต้องไม่กลายเป็นหยุดเรียก', async () => {
    const r = rig({ broken: true, slow: true });
    const g1 = game('g1', 1, 1);
    await r.opened();
    r.look([old, g1]);
    r.phone.broken = false;
    r.doc.dispatchEvent(new Event('touchend'));
    await r.step(2);
    assert.equal(r.caller.courtState(1), 'now');
    r.caller.tapCourt(g1);
    assert.equal(r.caller.courtState(1), 'now');
    r.later(2000);
    r.caller.tapCourt(g1);
    assert.equal(r.caller.courtState(1), null);
    r.caller.close();
  });
  it('เครื่องตัดเสียงทีหลัง = กลับไปขอให้แตะ แล้วเรียกใหม่ได้', async () => {
    const r = rig();
    await r.opened();
    r.phone.broken = true;
    r.look([old, game('g1', 1, 1)]);
    await flush();
    assert.equal(r.caller.state(), 'need');
    r.phone.broken = false;
    r.doc.dispatchEvent(new Event('click'));
    await flush();
    assert.equal(r.said[0], 'กริ่ง');
  });
  it('กลับมาจากแอปอื่นแล้วเสียงถูกตัด = ขอให้แตะ แม้ไม่มีเกมเริ่ม', async () => {
    const r = rig();
    await r.opened();
    r.phone.broken = true;
    r.doc.dispatchEvent(new Event('visibilitychange'));
    await flush();
    assert.equal(r.caller.state(), 'need');
  });
});

describe('บางชื่อยังไม่มีเสียง', () => {
  it('มีเสียงไทยในเครื่อง = เครื่องอ่านทั้งประโยค ประโยคอื่นใช้เสียงเดิม', async () => {
    const r = rig({ have: clips(['m3']), thai: true });
    await r.opened();
    r.look([old, game('g1', 1, 1)]);
    await flush();
    assert.deepEqual(r.said.slice(0, 8), ['กริ่ง', ...once.map((x) => 'เครื่อง:' + x)]);
    assert.ok(r.said.includes('คู่ถัดไป เตรียมตัว'));
  });
  it('ไม่มีเสียงไทยในเครื่อง = ข้ามชื่อนั้น', async () => {
    const r = rig({ have: clips(['m3']) });
    await r.opened();
    r.look([old, game('g1', 1, 1)]);
    await flush();
    assert.deepEqual(r.said.slice(1, 7), once.filter((x) => x !== 'm3'));
  });
  it('บอกได้ว่าใครยังไม่มีเสียง (เฉพาะตอนเปิดเสียง)', async () => {
    const r = rig({ have: clips(['m3']) });
    await r.opened();
    assert.match(r.caller.note(), /^ผู้เล่น3 ยังไม่มีเสียง/);
    await r.caller.toggle();
    assert.equal(r.caller.note(), null);
  });
});

it('ปิดหน้า = เงียบ และเลิกฟังการแตะ', async () => {
  const r = rig({ slow: true });
  await r.opened();
  r.look([old, game('g1', 1, 1)]);
  await r.step(3);
  r.caller.close();
  const s = r.states.length;
  r.doc.dispatchEvent(new Event('click'));
  await r.step(5);
  assert.deepEqual([r.said.length, r.states.length], [4, s]);
});
