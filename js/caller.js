// ตัวเรียกลงคอร์ท: เกมเริ่ม → กริ่ง → เรียก 2 ครั้ง → เตือนคู่ถัดไป (จอข้างสนาม + หน้าจัดคิว)
// ตัวเล่นเสียง เสียงของเครื่อง และที่เก็บเสียง ส่งเข้ามาจาก js/views/call-ui.js (ทดสอบใน Node ได้)
import { WARN, createCallQueue, nextUp } from './call-queue.js';
import { hasVoices, missNote, missingOf, waysToSay } from './call-voice.js';
import { buildQueue } from './queue-state.js';
import { courtSteps, nextSteps, roundPeople, wordsOf } from './voice.js';
import { chime } from './voice-audio.js';

const SETTLE_MS = 1000;      // ช่วงแรกหลังเปิดหน้า ข้อมูลมาจากเครื่องก่อนแล้วตามด้วย server
const BETWEEN_MS = 900;      // เว้นระหว่างคอร์ท และก่อนเตือนคู่ถัดไป
const SAME_TAP_MS = 800;     // แตะเดียวได้ทั้ง touchend และ click
const TAPS = ['touchend', 'click', 'keydown'];
const quiet = () => {};

/**
 * สถานะ: off = ปิดเสียง, need = เปิดไว้แต่เครื่องยังไม่ยอมส่งเสียง ต้องแตะจอ, on
 * @param {{player:object, speaker:object, store:{load:()=>Promise<Map>, voice:()=>string, on:()=>boolean, setOn:(on:boolean)=>void}}} deps
 */
export function createCaller({
  player, speaker, store, doc = globalThis.document, now = Date.now,
  pause = () => new Promise((r) => setTimeout(r, BETWEEN_MS)), onState = quiet, onStep = quiet,
}) {
  let state = 'off';
  let clips = null;        // null = กำลังโหลดจากเครื่อง
  let data = null;         // { session, entries, games, members }
  let readyAt = null;
  let begun = false;
  let wokeAt = -Infinity;
  let busy = false;
  let closed = false;
  let current = null;      // { job, court, id, next }
  const queue = createCallQueue(now());

  const people = () => (data ? roundPeople(data.session, data.entries, data.members ?? []) : []);
  const sameTap = () => now() - wokeAt < SAME_TAP_MS;
  const setState = (next) => { if (next !== state) { state = next; onState(); } };
  const show = (value) => { current = value; onStep(); };
  const mark = (job, id) => show({ job, id, court: job === WARN ? null : job.game.court, next: job === WARN });
  const halt = () => { player.stop(); speaker.stop(); show(null); };
  const ring = () => player.play([{ id: null, gap: 0, clip: chime() }]);

  const loading = store.load().catch((err) => { console.warn('อ่านเสียงในเครื่องไม่ได้:', err); return new Map(); })
    .then((map) => { clips = map; if (!closed) begin(); });

  /** เคยเปิดเสียงไว้ในเครื่องนี้ → เปิดต่อ (ปกติต้องแตะจอก่อน 1 ครั้ง) */
  function begin() {
    if (begun || !clips || !data) return;
    begun = true;
    if (!store.on() || !hasVoices(people(), clips)) return;
    setState('need');
    wake();
  }

  async function wake() {
    const ok = await player.wake();
    if (closed || state === 'off') return;
    if (ok && state === 'need') wokeAt = now();
    setState(ok ? 'on' : 'need');
    pump();
  }

  async function say(job) {
    const { session, entries, games } = data;
    let steps;
    if (job === WARN) {
      const next = nextUp(session, buildQueue(entries.filter((e) => e.status !== 'cancelled'), games), games);
      if (!next) return true;
      steps = nextSteps({ session, next });
    } else {
      const once = courtSteps({ session, ...job.game });
      steps = job.auto ? [...once, ...once] : once;
    }
    const { whole, text, part } = waysToSay(steps, { items: [...wordsOf(session), ...people()], clips, voice: store.voice() });
    if (!whole && !part && !speaker.ready()) return true;   // ไม่มีเสียงให้พูด — หน้าจัดคิวบอกไว้แล้วว่าขาดอะไร
    const onWord = (step) => { if (step) mark(job, step.id); };
    mark(job, null);
    if (job.auto && !(await ring())) return false;
    if (whole) return player.play(whole, onWord);
    if (speaker.ready()) {
      try { return await speaker.play(text, onWord); } catch (err) { console.warn('เสียงของเครื่องใช้ไม่ได้:', err); }
    }
    return part ? player.play(part, onWord) : true;
  }

  async function pump() {
    if (busy || closed || state !== 'on') return;
    busy = true;
    let job = null;
    try {
      while (!closed && state === 'on' && (job = queue.next(now()))) {
        queue.done(job, await say(job));
        if (current) show(null);
        if (queue.next(now())) await pause();
      }
    } catch (err) {
      console.warn('ส่งเสียงไม่ได้:', err);
      // เกมที่เพิ่งเริ่มรอไว้เรียกตอนแตะจอ อย่างอื่นไม่ต้องตามเรียก
      if (job === WARN) queue.done(job, false); else if (!job.auto) queue.drop(job.game.court);
      if (current) show(null);
      if (!closed && state === 'on') setState('need');
    } finally { busy = false; }
  }

  const onTap = () => { if (state === 'need') { speaker.wake(); wake(); } };
  const onShow = () => { if (!doc.hidden && state !== 'off') wake(); };
  for (const type of TAPS) doc.addEventListener(type, onTap, true);
  doc.addEventListener('visibilitychange', onShow);

  const courtState = (court) => (current?.court === court ? 'now' : state === 'on' && queue.waiting(court) ? 'wait' : null);

  return {
    state: () => state,
    /** กำลังพูดอะไร { court, id, next } — id = คนหรือคำ, next = เตือนคู่ถัดไปอยู่; ไม่ได้พูด = null */
    now: () => current,
    courtState,
    /** ข้อความว่าอะไรยังไม่มีเสียง (เฉพาะตอนเปิดเสียง) หรือ null */
    note: () => (state === 'off' || !data ? null : missNote(missingOf(data.session, people(), clips, store.voice()), speaker.ready())),

    /** ข้อมูลล่าสุดของรอบ เรียกทุกครั้งที่วาดหน้า; null = รอบปิดหรือไม่มีแล้ว */
    look(latest) {
      data = latest;
      if (!data) { queue.clear(); if (current) halt(); return; }
      readyAt ??= now();
      queue.update(data.games, { live: state !== 'off' && now() - readyAt > SETTLE_MS, now: now() });
      if (current && (current.next ? queue.size() > 0 : !queue.has(current.job))) halt();
      begin();
      if (state === 'on' && !player.ready()) wake();
      pump();
    },

    /** ต้องเรียกจากการแตะโดยตรง @returns {Promise<boolean>} false = เครื่องนี้ไม่มีเสียงของคนในรอบ */
    async toggle() {
      if (state === 'on' && !sameTap()) {
        store.setOn(false);
        queue.clear();
        halt();
        setState('off');
        return true;
      }
      speaker.wake();
      const waking = player.wake();   // ก่อนรออะไรทั้งนั้น: iPad ยอมเฉพาะในจังหวะที่แตะ
      await loading;
      if (!hasVoices(people(), clips)) return false;
      store.setOn(true);
      const ok = await waking;
      if (closed) return true;
      setState(ok ? 'on' : 'need');
      if (ok && !busy) ring().catch(quiet);   // ให้รู้ทันทีว่าได้ยินไหม
      return true;
    },

    /** แตะที่ชื่อคอร์ท: กำลังเรียกหรือรอเรียก = หยุด, นอกนั้น = เรียกซ้ำ 1 ครั้ง */
    tapCourt(game) {
      const was = courtState(game.court);
      if (was) {
        if (sameTap()) return;   // แตะเดียวกับที่เพิ่งปลุกเสียง
        queue.drop(game.court);
        if (was === 'now') halt(); else onStep();
        return;
      }
      queue.again(game);
      if (current?.next) halt(); else onStep();
      pump();
    },

    close() {
      closed = true;
      for (const type of TAPS) doc.removeEventListener(type, onTap, true);
      doc.removeEventListener('visibilitychange', onShow);
      current = null;
      player.close();
      speaker.stop();
    },
  };
}
