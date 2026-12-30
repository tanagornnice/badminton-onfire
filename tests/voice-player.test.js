// Unit test: js/voice-player.js — เล่นเสียงหลายชิ้นต่อกัน หยุดได้ บอกว่ากำลังพูดชิ้นไหน — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createPlayer } from '../js/voice-player.js';

const clip = (n, rate = 24000) => ({ rate, pcm: Int16Array.of(n * 100, -32768, 32767) });
/** AudioContext จำลอง: เล่นจบทันทีในรอบถัดไป (ends = false → ค้างจนกว่าจะสั่งหยุด) */
function rig({ state = 'running', ends = true, wakes = true, late } = {}) {
  const log = [];
  let contexts = 0;
  const makeContext = () => {
    contexts += 1;
    return {
      state, destination: 'ลำโพง', close() { log.push('ปิด'); },
      async resume() { log.push('resume'); if (wakes) this.state = 'running'; },
      createBuffer: (channels, length, rate) => ({ rate, data: null, copyToChannel(d) { this.data = [...d]; } }),
      createBufferSource: () => ({
        connect(to) { log.push(to); },
        start() { log.push(['เล่น', Math.round(this.buffer.data[0] * 32768 / 100), this.buffer.rate, this.buffer.data.slice(1)]); if (ends) setTimeout(() => this.onended()); },
        stop() { log.push('หยุด'); setTimeout(() => this.onended()); },
      }),
    };
  };
  const waits = [];
  const player = createPlayer({ makeContext, sleep: async (ms) => { waits.push(ms); }, late });
  return { player, waits, contexts: () => contexts, played: () => log.filter(Array.isArray).map((x) => x[1]), log };
}
const steps = (...ns) => ns.map((n) => ({ id: 'c' + n, clip: clip(n), gap: n * 10 }));

describe('เล่นต่อกัน', () => {
  it('เล่นครบตามลำดับ เว้นตามที่กำหนด ไม่เว้นหลังชิ้นสุดท้าย', async () => {
    const r = rig();
    assert.equal(await r.player.play(steps(1, 2, 3)), true);
    assert.deepEqual(r.played(), [1, 2, 3]);
    assert.deepEqual(r.waits, [10, 20]);
  });
  it('แปลงเป็นค่าเสียง -1 ถึง 1 ด้วยอัตราของชิ้นนั้น', async () => {
    const r = rig();
    await r.player.play([{ clip: clip(1, 48000), gap: 0 }]);
    const [, , rate, rest] = r.log.find(Array.isArray);
    assert.equal(rate, 48000);
    assert.ok(rest[0] === -1 && rest[1] > 0.99 && rest[1] < 1);
  });
  it('บอกชิ้นที่กำลังพูด แล้วบอกว่าจบ', async () => {
    const seen = [];
    await rig().player.play(steps(1, 2), (s) => seen.push(s?.id ?? null));
    assert.deepEqual(seen, ['c1', 'c2', null]);
  });
  it('ใช้ตัวเล่นเดิมทุกครั้ง (iPad ปลดล็อกเสียงครั้งเดียวต่อตัวเล่น)', async () => {
    const r = rig();
    await r.player.play(steps(1));
    await r.player.play(steps(2));
    assert.equal(r.contexts(), 1);
  });
});

describe('หยุด', () => {
  it('กดหยุด: เงียบทันที ไม่เล่นชิ้นถัดไป', async () => {
    const r = rig({ ends: false });
    const seen = [];
    const job = r.player.play(steps(1, 2), (s) => seen.push(s?.id ?? null));
    await new Promise((x) => setTimeout(x, 5));
    r.player.stop();
    assert.equal(await job, false);
    assert.deepEqual([r.played(), seen], [[1], ['c1', null]]);
  });
  it('กดเล่นอันใหม่ระหว่างอันเก่า: อันเก่าหยุด และไม่ลบป้ายของอันใหม่', async () => {
    const r = rig({ ends: false });
    const seen = [];
    const first = r.player.play(steps(1, 2), (s) => seen.push(['เก่า', s?.id ?? null]));
    await new Promise((x) => setTimeout(x, 5));
    const second = r.player.play(steps(3), (s) => seen.push(['ใหม่', s?.id ?? null]));
    assert.equal(await first, false);
    await new Promise((x) => setTimeout(x, 5));
    assert.deepEqual(seen, [['เก่า', 'c1'], ['เก่า', null], ['ใหม่', 'c3']]);
    r.player.stop();
    await second;
  });
  it('หยุดตอนไม่มีอะไรเล่นอยู่ = ไม่มีอะไรเกิดขึ้น', () => rig().player.stop());
});

describe('iPad ยังไม่ปลดล็อกเสียง', () => {
  it('พักอยู่ (สลับแอปแล้วกลับมา) = ปลุกก่อนเล่น', async () => {
    const r = rig({ state: 'interrupted' });
    assert.equal(await r.player.play(steps(1)), true);
    assert.equal(r.log[0], 'resume');
  });
  it('ปลดล็อกตอนแตะไว้ก่อน แล้วเล่นทีหลังเมื่อเสียงสร้างเสร็จ', async () => {
    const r = rig({ state: 'suspended' });
    await r.player.wake();
    r.log.length = 0;
    await r.player.play(steps(1));
    assert.ok(!r.log.includes('resume'));
    await rig({ state: 'suspended', wakes: false }).player.wake();   // ปลุกไม่ขึ้นก็ไม่ error
  });
  it('บอกได้ว่าปลุกขึ้นไหม และตอนนี้ส่งเสียงได้ไหม', async () => {
    const good = rig({ state: 'suspended' }), bad = rig({ state: 'suspended', wakes: false });
    assert.equal(good.player.ready(), false);
    assert.deepEqual([await good.player.wake(), good.player.ready()], [true, true]);
    assert.deepEqual([await bad.player.wake(), bad.player.ready()], [false, false]);
  });
  it('บอกว่าเปิดอยู่แต่ไม่เล่นจริง (iPad หลังสลับแอป) = ไม่ค้างรอ แจ้งให้แตะ แล้วใช้ตัวเล่นใหม่', async () => {
    const r = rig({ ends: false, late: 10 });
    const seen = [];
    await assert.rejects(r.player.play(steps(1, 2), (s) => seen.push(s?.id ?? null)), /ยังไม่ยอมเปิดเสียง/);
    assert.deepEqual([r.played(), seen, r.player.ready()], [[1], ['c1', null], false]);
    assert.ok(r.log.includes('ปิด'));
    await r.player.wake();
    assert.equal(r.contexts(), 2);
  });
  it('ปลุกไม่ขึ้น = บอกให้แตะใหม่ ไม่ค้างรอ', async () => {
    await assert.rejects(rig({ state: 'suspended', wakes: false }).player.play(steps(1)), /ยังไม่ยอมเปิดเสียง/);
  });
});
