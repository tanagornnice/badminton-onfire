// Unit test: js/voice-maker.js — สร้างเสียงทีละชิ้น รอโควตา หยุดแล้วทำต่อ — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createMaker } from '../js/voice-maker.js';

const items = (n) => Array.from({ length: n }, (_, i) => ({ id: 'i' + (i + 1), name: 'ชิ้น' + (i + 1), say: 'คำ' + (i + 1) }));
const fail = (status, errorDetails = []) => Object.assign(new Error('x'), { customErrorData: { status, errorDetails } });
const minute = (delay) => fail(429, [{ violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier', quotaValue: '3' }] }, { retryDelay: delay }]);
const day = () => fail(429, [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '10' }] }]);
const busy = () => fail(429, [{ reason: 'GEMINI_DEVELOPER_OVERLOADED' }]);

/** @param {Array} plan ผลของคำขอแต่ละครั้งตามลำดับ (error = โยน); หมดแล้ว = สำเร็จ */
function rig(plan = []) {
  const t = { now: 1_000_000 };
  const sent = [], saved = [], steps = [], waits = [];
  const maker = createMaker({
    make: async (say, voice) => {
      sent.push({ say, voice, at: t.now });
      t.now += 4000;
      const next = plan.shift();
      if (next instanceof Error) throw next;
      return { rate: 24000, pcm: new Int16Array(3) };
    },
    save: async (item, voice, sound) => { saved.push([item.id, voice, sound.pcm.length]); },
    now: () => t.now,
    sleep: async (ms) => { waits.push(ms); t.now += ms; },
    onStep: (s) => steps.push(s),
  });
  return { maker, t, sent, saved, steps, waits };
}

describe('สร้างทีละชิ้น', () => {
  it('ส่งเฉพาะข้อความของชิ้นนั้น ทีละชิ้นตามลำดับ แล้วเก็บทันที', async () => {
    const r = rig();
    assert.deepEqual(await r.maker.run(items(2), 'Kore'), { made: 2, failed: [], stop: null });
    assert.deepEqual(r.sent.map((s) => [s.say, s.voice]), [['คำ1', 'Kore'], ['คำ2', 'Kore']]);
    assert.deepEqual(r.saved, [['i1', 'Kore', 3], ['i2', 'Kore', 3]]);
  });
  it('ไม่ส่งเกิน 3 ครั้งในหนึ่งนาที', async () => {
    const r = rig();
    await r.maker.run(items(7), 'Kore');
    const at = r.sent.map((s) => s.at);
    for (let i = 3; i < at.length; i++) assert.ok(at[i] - at[i - 3] >= 60_000, `ครั้งที่ ${i + 1}`);
    assert.ok(at.at(-1) - at[0] < 130_000, 'ไม่รอนานเกินจำเป็น');
  });
  it('นับรวมข้ามการกดหลายครั้ง', async () => {
    const r = rig();
    await r.maker.run(items(3), 'Kore');
    await r.maker.run(items(1), 'Kore');
    assert.ok(r.sent[3].at - r.sent[0].at >= 60_000);
  });
  it('บอกว่ากำลังทำชิ้นไหน เหลือกี่ชิ้น และตอนไหนกำลังรอคิว', async () => {
    const r = rig();
    await r.maker.run(items(4), 'Kore');
    assert.deepEqual(r.steps.map((s) => [s.item.id, s.left, s.waiting]), [['i1', 4, false], ['i2', 3, false], ['i3', 2, false], ['i4', 1, true], ['i4', 1, false]]);
  });
});

describe('Google ปฏิเสธ', () => {
  it('ครบต่อนาที: รอตามที่บอก แล้วทำชิ้นเดิมต่อ', async () => {
    const r = rig([minute('20s')]);
    assert.deepEqual(await r.maker.run(items(1), 'Kore'), { made: 1, failed: [], stop: null });
    assert.deepEqual(r.waits, [21000]);
    assert.deepEqual(r.sent.map((s) => s.say), ['คำ1', 'คำ1']);
  });
  it('ครบต่อวัน: หยุดทันที บอกจำนวน ชิ้นที่ทำแล้วยังอยู่', async () => {
    const r = rig([null, day()]);
    assert.deepEqual(await r.maker.run(items(3), 'Kore'), { made: 1, failed: [], stop: 'day', limit: 10, code: 429 });
    assert.equal(r.sent.length, 2);
  });
  it('ระบบแน่น: ลองซ้ำห่างขึ้นเรื่อย ๆ ผ่านแล้วทำต่อ', async () => {
    const r = rig([busy(), busy()]);
    assert.equal((await r.maker.run(items(2), 'Kore')).made, 2);
    assert.ok(r.waits[1] > r.waits[0]);
  });
  it('ระบบแน่นไม่เลิก: หยุดหลังลอง 4 ครั้ง ไม่วนไม่จบ', async () => {
    const r = rig(Array.from({ length: 50 }, busy));
    const out = await r.maker.run(items(2), 'Kore');
    assert.deepEqual([out.stop, r.sent.length], ['busy', 4]);
  });
  it('โดนครบต่อนาทีซ้ำ ๆ ก็ไม่วนไม่จบ', async () => {
    const r = rig(Array.from({ length: 50 }, () => minute('5s')));
    assert.deepEqual([(await r.maker.run(items(1), 'Kore')).stop, r.sent.length], ['busy', 4]);
  });
  it('ตอบมาแต่ไม่มีเสียง: ลองอีก 1 ครั้ง ไม่ได้ก็ข้ามไปชิ้นถัดไป', async () => {
    const none = () => Object.assign(new Error('x'), { noAudio: true });
    const r = rig([none(), none()]);
    const list = items(2);
    assert.deepEqual(await r.maker.run(list, 'Kore'), { made: 1, failed: [list[0]], stop: null });
    assert.equal(r.sent.length, 3);
  });
  it('ทำไม่ได้ 3 ชิ้นติดกัน = ปัญหาไม่ได้อยู่ที่ชื่อ หยุด ไม่ผลาญโควตา', async () => {
    const r = rig(Array.from({ length: 50 }, () => fail(400)));
    const out = await r.maker.run(items(9), 'Kore');
    assert.deepEqual([out.stop, out.code, out.failed.length, r.sent.length], ['other', 400, 3, 6]);
  });
  it('ทำไม่ได้ 3 ชิ้นแต่ไม่ติดกัน = ทำต่อจนจบ', async () => {
    const bad = () => [fail(500), fail(500)];
    const r = rig([...bad(), null, ...bad(), null, ...bad(), null]);
    const out = await r.maker.run(items(6), 'Kore');
    assert.deepEqual([out.stop, out.made, out.failed.length], [null, 3, 3]);
  });
  it('App Check ไม่ผ่าน / เน็ตหลุด / อย่างอื่น: หยุดทันที', async () => {
    assert.deepEqual(await rig([fail(401)]).maker.run(items(2), 'Kore'), { made: 0, failed: [], stop: 'denied', code: 401 });
    assert.equal((await rig([new Error('Failed to fetch')]).maker.run(items(2), 'Kore')).stop, 'net');
    assert.deepEqual(await rig([fail(404)]).maker.run(items(2), 'Kore'), { made: 0, failed: [], stop: 'other', code: 404 });
  });
  it('เก็บลงเครื่องไม่ได้: หยุด ไม่ผลาญโควตาต่อ', async () => {
    let sent = 0;
    const maker = createMaker({
      make: async () => { sent += 1; return {}; }, save: async () => { throw new Error('ที่เก็บเต็ม'); }, onStep() {}, sleep: async () => {}, now: () => 0,
    });
    assert.equal((await maker.run(items(3), 'Kore')).stop, 'store');
    assert.equal(sent, 1);
  });
});

describe('เจ้าของชื่อไม่ให้ส่ง', () => {
  it('เปลี่ยนใจระหว่างที่คิวยังมาไม่ถึง = ไม่ส่งชื่อนั้น ทำชิ้นอื่นต่อ', async () => {
    const no = new Set();
    const sent = [];
    const maker = createMaker({
      make: async (say) => { sent.push(say); no.add('i2'); return {}; }, save: async () => {}, onStep() {}, want: (item) => !no.has(item.id),
    });
    assert.deepEqual(await maker.run(items(3), 'Kore'), { made: 2, failed: [], stop: null });
    assert.deepEqual(sent, ['คำ1', 'คำ3']);
  });
  it('เปลี่ยนใจระหว่างรอคิวของชื่อนั้นเอง ก็ไม่ส่ง', async () => {
    let t = 0, no = false;
    const sent = [];
    const maker = createMaker({
      make: async (say) => { sent.push(say); return {}; }, save: async () => {}, onStep() {}, now: () => t, sleep: async (ms) => { t += ms; no = true; }, want: (item) => !(no && item.id === 'i4'),
    });
    assert.equal((await maker.run(items(4), 'Kore')).made, 3);
    assert.deepEqual(sent, ['คำ1', 'คำ2', 'คำ3']);
  });
});

describe('หยุด', () => {
  it('หยุดระหว่างส่ง: เก็บชิ้นที่ได้แล้วค่อยหยุด (ไม่เสียโควตาเปล่า)', async () => {
    const r = rig();
    const job = r.maker.run(items(5), 'Kore');
    r.maker.stop();
    assert.deepEqual(await job, { made: 1, failed: [], stop: 'user' });
    assert.equal(r.saved.length, 1);
  });
  it('หยุดระหว่างรอคิว: หยุดทันที ไม่รอครบเวลา', async () => {
    const maker = createMaker({ make: async () => ({}), save: async () => {}, now: () => 0, onStep: (s) => { if (s.waiting) setTimeout(() => maker.stop()); }, sleep: () => new Promise(() => {}) });
    assert.deepEqual(await maker.run(items(5), 'Kore'), { made: 3, failed: [], stop: 'user' });
  });
  it('หยุดแล้วกดใหม่ทำต่อได้', async () => {
    const r = rig();
    const job = r.maker.run(items(2), 'Kore');
    r.maker.stop();
    await job;
    assert.equal((await r.maker.run(items(2).slice(1), 'Kore')).made, 1);
  });
});
