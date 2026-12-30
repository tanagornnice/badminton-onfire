// Unit test: js/voice-audio.js — อ่านไฟล์เสียง ตัดช่วงเงียบ ปรับความดังให้เท่ากันก่อนเก็บ — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chime, readWav, tidy } from '../js/voice-audio.js';

const RATE = 24000;
const sec = (s) => Math.round(s * RATE);
/** เสียงโทน; amp 0 = เงียบ */
const tone = (s, amp) => Float32Array.from({ length: sec(s) }, (_, i) => amp * Math.sin((i / RATE) * 2 * Math.PI * 220));
const join = (...list) => Float32Array.from(list.flatMap((x) => [...x]));
function wav(samples, { extra = [], tail = [] } = {}) {
  const chunk = (id, bytes) => [...id].map((c) => c.charCodeAt(0)).concat([...new Uint8Array(new Uint32Array([bytes.length]).buffer)], [...bytes], bytes.length % 2 ? [0] : []);
  const fmt = new Uint8Array(16); const v = new DataView(fmt.buffer);
  v.setUint16(0, 1, true); v.setUint16(2, 1, true); v.setUint32(4, RATE, true); v.setUint32(8, RATE * 2, true); v.setUint16(12, 2, true); v.setUint16(14, 16, true);
  const data = new Uint8Array(Int16Array.from(samples, (x) => Math.round(x * 32767)).buffer);
  const body = [...'WAVE'].map((c) => c.charCodeAt(0)).concat(chunk('fmt ', fmt), ...extra.map(([id, b]) => chunk(id, b)), chunk('data', data), ...tail.map(([id, b]) => chunk(id, b)));
  return Uint8Array.from([...'RIFF'].map((c) => c.charCodeAt(0)).concat([...new Uint8Array(new Uint32Array([body.length]).buffer)], body));
}
const rms = (pcm) => Math.sqrt(pcm.reduce((s, x) => s + (x / 32768) ** 2, 0) / pcm.length);
const peak = (pcm) => pcm.reduce((m, x) => Math.max(m, Math.abs(x)), 0) / 32768;

describe('อ่านไฟล์ WAV', () => {
  it('ได้อัตราและตัวอย่างเสียงครบ', () => {
    const { rate, samples } = readWav(wav(tone(0.1, 0.5)));
    assert.equal(rate, RATE);
    assert.equal(samples.length, sec(0.1));
    assert.ok(Math.abs(Math.max(...samples) - 0.5) < 0.01);
  });
  it('ข้อมูลอื่นที่แทรกหรือต่อท้ายไฟล์ไม่ถูกอ่านเป็นเสียง (ไฟล์ของ Google มีต่อท้าย)', () => {
    const noise = Uint8Array.from({ length: 5001 }, (_, i) => (i * 97) % 256);
    assert.equal(readWav(wav(tone(0.1, 0.5), { extra: [['LIST', noise]], tail: [['C2PA', noise]] })).samples.length, sec(0.1));
  });
  it('ขนาดที่บอกในไฟล์เกินจริง (ไฟล์แบบสตรีม) = อ่านถึงท้ายไฟล์', () => {
    const b = wav(tone(0.1, 0.5));
    new DataView(b.buffer).setUint32(40, 0xffffffff, true);
    assert.equal(readWav(b).samples.length, sec(0.1));
  });
  it('ไม่ใช่ WAV แบบที่รู้จัก = error ภาษาไทย', () => {
    assert.throws(() => readWav(new Uint8Array(100)), /อ่านไฟล์เสียงไม่ได้/);
    assert.throws(() => readWav(new Uint8Array(3)), /อ่านไฟล์เสียงไม่ได้/);
  });
});

describe('เตรียมเสียงก่อนเก็บ', () => {
  it('ตัดช่วงเงียบหัวท้าย แต่ไม่ตัดช่วงเงียบกลางคำ', () => {
    const { rate, pcm } = tidy({ rate: RATE, samples: join(tone(0.6, 0.001), tone(0.3, 0.4), tone(0.2, 0), tone(0.3, 0.4), tone(0.9, 0.001)) });
    assert.equal(rate, RATE);
    const long = pcm.length / RATE;
    assert.ok(long > 0.8 && long < 0.95, `ได้ ${long} วินาที`);
  });
  it('ท้ายคำที่เบาลงไม่ถูกตัดห้วน', () => {
    const { pcm } = tidy({ rate: RATE, samples: join(tone(0.3, 0.5), tone(0.2, 0.03), tone(0.5, 0)) });
    assert.ok(pcm.length / RATE >= 0.5);
  });
  it('เสียงเบากับเสียงดังออกมาดังเท่ากัน และไม่แตก', () => {
    const [a, b] = [0.05, 0.9].map((amp) => tidy({ rate: RATE, samples: tone(0.5, amp) }).pcm);
    assert.ok(Math.abs(rms(a) / rms(b) - 1) < 0.1, `${rms(a)} กับ ${rms(b)}`);
    assert.ok(peak(a) <= 0.98 && peak(b) <= 0.98);
  });
  it('คำที่มียอดแหลมจุดเดียวไม่ทำให้เสียงแตก', () => {
    const s = tone(0.5, 0.05);
    s[6000] = 0.8;
    assert.ok(peak(tidy({ rate: RATE, samples: s }).pcm) <= 0.98);
  });
  it('หัวท้ายค่อย ๆ ขึ้นลง ต่อกันแล้วไม่มีเสียงแป๊ะ', () => {
    const { pcm } = tidy({ rate: RATE, samples: Float32Array.from({ length: sec(0.3) }, () => 0.5) });
    assert.ok(Math.abs(pcm[0]) < 400 && Math.abs(pcm.at(-1)) < 400);
  });
  it('ไม่มีเสียงพูดเลย = บอกให้ลองใหม่', () => {
    assert.throws(() => tidy({ rate: RATE, samples: tone(1, 0.0005) }), /ไม่ได้ยินเสียง/);
    assert.throws(() => tidy({ rate: RATE, samples: new Float32Array(0) }), /ไม่ได้ยินเสียง/);
  });
});

describe('กริ่งนำก่อนเรียก', () => {
  const { rate, pcm } = chime();
  const peak = (from, to) => pcm.slice(from * rate, to * rate).reduce((m, x) => Math.max(m, Math.abs(x)), 0) / 32767;
  it('สั้น ดังพอ ไม่แตก จบด้วยความเงียบ', () => {
    assert.ok(pcm.length / rate > 0.6 && pcm.length / rate < 1.5);
    assert.ok(peak(0, 0.3) > 0.4 && peak(0, 2) < 0.95);
    assert.ok(peak(pcm.length / rate - 0.05, 2) < 0.03);
  });
  it('เริ่มนุ่ม ไม่มีเสียงแป๊ก', () => assert.ok(Math.abs(pcm[0]) < 300));
});
