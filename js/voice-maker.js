// สร้างเสียงทีละชิ้นตามโควตาฟรี: เว้นจังหวะเอง รอแล้วทำต่อ หยุดเมื่อครบวัน (pure — ตัวส่งไป Google และที่เก็บส่งเข้ามา)
import { failureOf, PER_MINUTE } from './voice.js';

const WINDOW_MS = 61_000;
const BUSY_WAIT = [5000, 15_000, 45_000];   // ระบบแน่น: รอนานขึ้นทุกครั้ง
const TRIES = BUSY_WAIT.length + 1;
const FAILED_ROW = 3;   // ทำไม่ได้ติดกันเท่านี้ = ไม่ใช่เพราะชื่อ

/**
 * @param {{ make:(say:string, voice:string)=>Promise<object>, save:(item:object, voice:string, sound:object)=>Promise<void>,
 *   onStep:(s:{item:object, left:number, waiting:boolean})=>void, want?:(item:object)=>boolean, now?:()=>number, sleep?:(ms:number)=>Promise<void> }} io
 *   want = ยังส่งชิ้นนี้ได้ไหม ถามอีกครั้งก่อนส่งทุกครั้ง (ระหว่างรอคิวอาจมีคนขอไม่ให้ส่งชื่อ)
 */
export function createMaker({ make, save, onStep, want = () => true, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const sent = [];
  let stopped = false;
  let wake = () => {};

  /** รอ แต่ตื่นทันทีเมื่อกดหยุด */
  const rest = (ms) => Promise.race([sleep(ms), new Promise((r) => { wake = r; })]);

  /** @returns {Promise<{made:number, failed:Array, stop:string|null, limit?:number, code?:number}>} stop = null (ครบ) | user | day | busy | denied | net | other | store */
  async function run(items, voice) {
    stopped = false;
    const failed = [];
    let made = 0;
    let row = 0;
    const end = (stop, more = {}) => ({ made, failed, stop, ...more });
    for (const [i, item] of items.entries()) {
      const step = (waiting) => onStep({ item, left: items.length - i, waiting });
      for (let tries = 1; want(item); tries++) {
        const turn = sent.length < PER_MINUTE ? 0 : sent.at(-PER_MINUTE) + WINDOW_MS - now();
        if (!stopped && turn > 0) { step(true); await rest(turn); }
        if (stopped) return end('user');
        if (!want(item)) break;
        step(false);
        sent.push(now());
        let sound;
        try {
          sound = await make(item.say, voice);
        } catch (err) {
          const { kind, waitMs, ...more } = failureOf(err);
          if (kind === 'empty') {
            if (tries < 2) continue;
            failed.push(item);
            row += 1;
            if (row === FAILED_ROW) return end('other', more);
            break;
          }
          if (kind !== 'minute' && kind !== 'busy') return end(kind, more);
          if (tries === TRIES) return end('busy', more);
          step(true);
          await rest(waitMs ?? BUSY_WAIT[tries - 1]);
          continue;
        }
        try { await save(item, voice, sound); } catch { return end('store'); }
        made += 1;
        row = 0;
        break;
      }
    }
    return end(null);
  }

  /** หยุดหลังชิ้นที่กำลังส่ง (เสียโควตาไปแล้ว เก็บไว้ใช้) */
  return { run, stop() { stopped = true; wake(); } };
}
