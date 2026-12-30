// เสียงก่อนเก็บลงเครื่อง: อ่านไฟล์ WAV ตัดช่วงเงียบหัวท้าย ปรับให้ดังเท่ากันทุกชิ้น (pure — ทดสอบใน Node ได้)
const FRAME_S = 0.01;
const KEEP = 10 ** (-35 / 20);        // เบากว่าช่วงที่ดังสุดเกิน 35 dB = เงียบ
const HEARD = 0.003;                  // ดังสุดยังต่ำกว่านี้ = ไม่มีเสียงพูด
const PAD_S = { head: 0.03, tail: 0.08 };
const FADE_S = 0.005;
const LOUD = 0.2;                     // ความดังเฉลี่ยของช่วงที่มีเสียง (-14 dBFS)
const MAX_GAIN = 20;
const KNEE = 0.7;
const ROOF = 0.98;

const CHIME = { rate: 24000, notes: [[1319, 0], [1047, 0.26]], length: 1.1, loud: 0.42 };
let bell = null;
/** กริ่งสองจังหวะนำก่อนเรียก สร้างในเครื่อง */
export function chime() {
  const { rate, notes, length, loud } = CHIME;
  const at = (i) => notes.reduce((sum, [hz, from]) => {
    const t = i / rate - from;
    return t < 0 ? sum : sum + loud * Math.min(1, t / FADE_S) * Math.exp(-6.5 * t) * (Math.sin(2 * Math.PI * hz * t) + 0.3 * Math.sin(4 * Math.PI * hz * t));
  }, 0);
  bell ??= { rate, pcm: Int16Array.from({ length: rate * length }, (_, i) => Math.round(soft(at(i)) * 32767)) };
  return bell;
}

/** @param {Uint8Array} bytes ไฟล์ WAV PCM 16 บิต @returns {{rate:number, samples:Float32Array}} */
export function readWav(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at) => String.fromCharCode(...bytes.subarray(at, at + 4));
  let fmt = null;
  if (tag(0) === 'RIFF' && tag(8) === 'WAVE') {
    for (let at = 12; at + 8 <= bytes.length;) {
      const size = v.getUint32(at + 4, true);
      const body = at + 8;
      if (tag(at) === 'fmt ' && body + 16 <= bytes.length) {
        fmt = { type: v.getUint16(body, true), channels: v.getUint16(body + 2, true), rate: v.getUint32(body + 4, true), bits: v.getUint16(body + 14, true) };
      }
      if (tag(at) === 'data' && fmt?.type === 1 && fmt.bits === 16 && fmt.channels > 0) {
        // อ่านเท่าที่บอกใน data — ของ Google มีข้อมูลอื่นต่อท้ายไฟล์ อ่านรวมจะเป็นเสียงซ่า
        const count = Math.floor(Math.min(size, bytes.length - body) / 2 / fmt.channels);
        return { rate: fmt.rate, samples: Float32Array.from({ length: count }, (_, i) => v.getInt16(body + i * 2 * fmt.channels, true) / 32768) };
      }
      at = body + size + (size % 2);
    }
  }
  throw new Error('อ่านไฟล์เสียงไม่ได้');
}

const rmsOf = (samples) => Math.sqrt(samples.reduce((s, x) => s + x * x, 0) / samples.length);
/** ยอดที่เกินเพดานถูกกดให้มน ไม่ตัดห้วน */
const soft = (x) => (Math.abs(x) <= KNEE ? x : Math.sign(x) * (KNEE + (ROOF - KNEE) * Math.tanh((Math.abs(x) - KNEE) / (ROOF - KNEE))));

/** @returns {{rate:number, pcm:Int16Array}} พร้อมเก็บ; ไม่มีเสียงพูด = throw */
export function tidy({ rate, samples }) {
  const size = Math.round(rate * FRAME_S);
  const frames = Array.from({ length: Math.ceil(samples.length / size) }, (_, i) => rmsOf(samples.subarray(i * size, (i + 1) * size)));
  const top = frames.reduce((m, x) => Math.max(m, x), 0);
  if (top < HEARD) throw new Error('ไม่ได้ยินเสียง ลองใหม่อีกครั้ง');
  const heard = (x) => x >= top * KEEP;
  const from = Math.max(0, frames.findIndex(heard) * size - Math.round(rate * PAD_S.head));
  const to = Math.min(samples.length, (frames.findLastIndex(heard) + 1) * size + Math.round(rate * PAD_S.tail));
  const loud = frames.filter(heard);
  const gain = Math.min(MAX_GAIN, LOUD / rmsOf(loud));
  const cut = samples.subarray(from, to);
  const fade = Math.round(rate * FADE_S);
  const pcm = Int16Array.from(cut, (x, i) => Math.round(soft(x * gain) * Math.min(1, i / fade, (cut.length - 1 - i) / fade) * 32767));
  return { rate, pcm };
}
