// เสียงไทยของเครื่อง (speechSynthesis): ใช้แทนเมื่อบางชื่อยังไม่มีเสียงที่สร้างไว้
// บางเครื่องไม่ยอมให้พูดเองโดยไม่แตะ หรือเงียบไปเฉย ๆ → ถือว่าใช้ไม่ได้จนกว่าจะแตะจอครั้งต่อไป
const START_MS = 3000;
const LIMIT_MS = 12_000;
const quiet = () => {};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** เฉพาะเสียงที่อ่านในเครื่องเอง ไม่ส่งชื่อออกไปอ่านที่เซิร์ฟเวอร์ */
const isThai = (v) => /^th\b/i.test(v.lang.replace('_', '-')) && v.localService !== false;

export function createSpeaker({ synth = globalThis.speechSynthesis, Utterance = globalThis.SpeechSynthesisUtterance, sleep = wait, startMs = START_MS } = {}) {
  let run = 0;
  let broken = false;
  let tell = quiet;
  let now = null;   // เก็บไว้กันเบราว์เซอร์ทิ้งประโยคก่อนพูดจบ
  const voice = () => synth?.getVoices().find(isThai) ?? null;
  voice();          // บางเบราว์เซอร์เริ่มโหลดรายชื่อเสียงเมื่อถูกถามครั้งแรก

  function one(text) {
    now = Object.assign(new Utterance(text), { voice: voice(), lang: 'th-TH', rate: 0.9 });
    return new Promise((done, fail) => {
      let timer = setTimeout(fail, startMs, new Error('เครื่องไม่ยอมพูดเอง'));
      now.onstart = () => { clearTimeout(timer); timer = setTimeout(done, LIMIT_MS); };
      now.onend = () => { clearTimeout(timer); done(); };
      now.onerror = ({ error }) => { clearTimeout(timer); if (error === 'interrupted' || error === 'canceled') done(); else fail(new Error(error)); };
      synth.speak(now);
    });
  }

  function stop() {
    run += 1;
    synth?.cancel();
    tell(null);
    tell = quiet;
  }

  return {
    ready: () => !broken && voice() !== null,
    /** แบบเดียวกับ createPlayer().play แต่ชิ้นละ { text, gap } */
    async play(steps, onStep = quiet) {
      stop();
      const mine = run;
      tell = onStep;
      for (const [i, step] of steps.entries()) {
        tell(step);
        try { await one(step.text); } catch (err) {
          if (run !== mine) return false;
          stop();
          broken = true;
          throw err;
        }
        if (run === mine && i < steps.length - 1) await sleep(step.gap);
        if (run !== mine) return false;
      }
      tell(null);
      tell = quiet;
      return true;
    },
    stop,
    /** เรียกตอนแตะจอ: พูดประโยคเงียบ 1 ครั้ง เครื่องจะยอมให้พูดเองทีหลัง */
    wake() {
      broken = false;
      if (voice()) synth.speak(Object.assign(new Utterance(' '), { volume: 0 }));
    },
  };
}
