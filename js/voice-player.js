// เล่นเสียงหลายชิ้นต่อกันผ่าน Web Audio (ไม่ใช้ <audio> — เล่นต่อเนื่องได้โดยไม่ต้องแตะทุกชิ้น)
// iPad ต้องแตะจอก่อน 1 ครั้งถึงมีเสียง: เรียก play() จากการแตะโดยตรง
const BLOCKED = 'เครื่องยังไม่ยอมเปิดเสียง แตะอีกครั้ง';
const WAKE_MS = 1500;
const LATE_MS = 2000;   // เลยเวลาที่ควรจบแล้วยังไม่จบ = เครื่องหยุดเล่นไปเงียบ ๆ (iPad หลังสลับแอปหรือมีสายเข้า)
const quiet = () => {};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const newContext = () => {
  // iPad: ให้ดังแม้ปิดเสียงเรียกเข้าไว้ (ปกติ Web Audio เงียบตามสวิตช์)
  if (navigator.audioSession) navigator.audioSession.type = 'playback';
  return new AudioContext();
};

export function createPlayer({ makeContext = newContext, sleep = wait, late = LATE_MS } = {}) {
  let ctx = null;
  let source = null;
  let run = 0;
  let tell = quiet;

  async function awake() {
    ctx ??= makeContext();
    if (ctx.state === 'running') return;
    await Promise.race([ctx.resume(), wait(WAKE_MS)]);
    if (ctx.state !== 'running') throw new Error(BLOCKED);
  }

  function one({ rate, pcm }) {
    const buffer = ctx.createBuffer(1, pcm.length, rate);
    buffer.copyToChannel(Float32Array.from(pcm, (x) => x / 32768), 0);
    source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    return new Promise((done, fail) => {
      const timer = setTimeout(fail, (pcm.length / rate) * 1000 + late, new Error(BLOCKED));
      source.onended = () => { clearTimeout(timer); done(); };
      source.start();
    });
  }

  function stop() {
    run += 1;
    source?.stop();
    source = null;
    tell(null);
    tell = quiet;
  }

  /**
   * @param {Array<{clip:{rate:number, pcm:Int16Array}, gap:number}>} steps gap = เว้นก่อนชิ้นถัดไป (ms)
   * @param {(step:object|null)=>void} [onStep] ชิ้นที่กำลังพูด, null = จบหรือถูกหยุด
   * @returns {Promise<boolean>} พูดจนจบไหม
   */
  async function play(steps, onStep = quiet) {
    stop();
    const mine = run;
    await awake();
    if (run !== mine) return false;
    tell = onStep;
    for (const [i, step] of steps.entries()) {
      tell(step);
      try { await one(step.clip); } catch (err) {
        if (run !== mine) return false;
        stop();
        ctx.close();
        ctx = null;   // ตัวเล่นนี้ค้างแล้ว แตะครั้งต่อไปได้ตัวใหม่
        throw err;
      }
      if (run === mine && i < steps.length - 1) await sleep(step.gap);
      if (run !== mine) return false;
    }
    source = null;
    stop();
    return true;
  }

  return {
    play,
    stop,
    /** เรียกตอนแตะ ก่อนงานที่ต้องรอ: เสียงที่ได้ทีหลังจะเล่นเองได้; คืนว่าเครื่องยอมไหม */
    wake: () => awake().then(() => true, () => false),
    /** ส่งเสียงได้เลยไหม โดยไม่ต้องแตะจอ */
    ready: () => ctx?.state === 'running',
    close() { stop(); ctx?.close(); ctx = null; },
  };
}
