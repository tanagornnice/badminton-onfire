// Unit test: js/voice-device.js — เสียงไทยของเครื่อง ใช้แทนเมื่อบางชื่อยังไม่มีเสียง — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSpeaker } from '../js/voice-device.js';

const TH = { lang: 'th-TH', name: 'ไทย' };
/** speechSynthesis จำลอง: act(u) = เครื่องทำอะไรกับประโยค */
function rig({ voices = [{ lang: 'en-US' }, TH], act = (u) => { u.onstart(); u.onend(); } } = {}) {
  const said = [], waits = [];
  const synth = { getVoices: () => voices, speak(u) { said.push(u); setTimeout(() => act(u)); }, cancel() { said.push('หยุด'); } };
  class Utterance { constructor(text) { this.text = text; } }
  const speaker = createSpeaker({ synth, Utterance, sleep: async (ms) => { waits.push(ms); }, startMs: 20 });
  return { speaker, waits, said, texts: () => said.filter((u) => u.text).map((u) => u.text) };
}
const steps = (...texts) => texts.map((text) => ({ id: text, text, gap: 50 }));

describe('มีเสียงไทยไหม', () => {
  it('มี (รวม Android ที่ใช้ขีดล่าง) / ไม่มี / เบราว์เซอร์ไม่มีตัวอ่าน', () => {
    assert.equal(rig().speaker.ready(), true);
    assert.equal(rig({ voices: [{ lang: 'th_TH' }] }).speaker.ready(), true);
    assert.equal(rig({ voices: [{ lang: 'en-US' }] }).speaker.ready(), false);
    // เสียงที่ต้องส่งข้อความไปอ่านที่เซิร์ฟเวอร์ (Chrome: Google ไทย) ใช้ไม่ได้: บางคนขอไม่ให้ส่งชื่อ
    assert.equal(rig({ voices: [{ ...TH, localService: false }] }).speaker.ready(), false);
    const none = createSpeaker({ synth: undefined });
    assert.equal(none.ready(), false);
    none.wake(); none.stop();
  });
});

describe('อ่านทีละคำ', () => {
  it('ครบตามลำดับด้วยเสียงไทย เว้นตามที่กำหนด บอกคำที่กำลังพูด', async () => {
    const r = rig();
    const seen = [];
    assert.equal(await r.speaker.play(steps('ก', 'ข'), (s) => seen.push(s?.id ?? null)), true);
    assert.deepEqual([r.texts(), r.waits, seen], [['ก', 'ข'], [50], ['ก', 'ข', null]]);
    assert.equal(r.said.find((u) => u.text).voice, TH);
  });
  it('สั่งหยุด = ไม่พูดคำถัดไป', async () => {
    const r = rig({ act: (u) => { u.onstart(); setTimeout(() => u.onerror({ error: 'interrupted' }), 5); } });
    const job = r.speaker.play(steps('ก', 'ข'));
    await new Promise((x) => setTimeout(x, 3));
    r.speaker.stop();
    assert.equal(await job, false);
    assert.deepEqual(r.texts(), ['ก']);
  });
  it('เครื่องไม่ยอมพูดเอง หรือเงียบไปเฉย ๆ = แจ้ง แล้วถือว่าใช้ไม่ได้จนกว่าจะแตะจอ', async () => {
    for (const act of [(u) => u.onerror?.({ error: 'not-allowed' }), () => {}]) {
      const r = rig({ act });
      await assert.rejects(r.speaker.play(steps('ก')));
      assert.equal(r.speaker.ready(), false);
      r.speaker.wake();
      assert.equal(r.speaker.ready(), true);
    }
  });
});
