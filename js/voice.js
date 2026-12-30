// เสียงเรียกลงคอร์ท: ต้องมีเสียงอะไรบ้าง ใช้เสียงไหนของแต่ละคน พูดตามลำดับไหน (pure — ทดสอบใน Node ได้)
// item = สิ่งที่ต้องมีเสียง 1 ชิ้น { id, name, say, skip, guest } — คำในสนาม id ขึ้นต้น 'w:'; say = ข้อความที่ส่งไปสร้างเสียง
// clip = เสียงที่เก็บในเครื่อง { key, id, name, text, rec, at, rate, pcm } (js/voice-store.js)
import { courtLabel } from './courts.js';
import { splitRoster } from './roster.js';
import { isRemoved } from './member-remove.js';

/** เสียงของ Gemini TTS แยกหญิง/ชาย */
export const VOICES = {
  f: ['Achernar', 'Aoede', 'Autonoe', 'Callirrhoe', 'Despina', 'Erinome', 'Gacrux', 'Kore', 'Laomedeia', 'Leda', 'Pulcherrima', 'Sulafat', 'Vindemiatrix', 'Zephyr'],
  m: ['Achird', 'Algenib', 'Algieba', 'Alnilam', 'Charon', 'Enceladus', 'Fenrir', 'Iapetus', 'Orus', 'Puck', 'Rasalgethi', 'Sadachbia', 'Sadaltager', 'Schedar', 'Umbriel', 'Zubenelgenubi'],
};
export const DEFAULT_VOICE = 'Kore';
export const voiceLabel = (v) => `${v} (${VOICES.f.includes(v) ? 'ผู้หญิง' : 'ผู้ชาย'})`;

export const SAY_MAX = 40;
export const PER_MINUTE = 3;   // โควตาฟรีของรุ่นนี้ (วัดจริง 2026-12-30)
const GUEST_KEEP_MS = 30 * 864e5;

// ---- ต้องมีเสียงอะไรบ้าง ----

const wordId = (text) => `w:${text}`;
const word = (text) => ({ id: wordId(text), name: text, say: text, skip: false, guest: false });
/** "คอร์ท A 1" — ตัวอักษรกับตัวเลขอ่านแยกกัน */
const courtSay = (session, id) => courtLabel(session, id).replace(/(\p{L})(?=\p{N})|(\p{N})(?=\p{L})/gu, '$& ');
const nextSay = (session) => `${session.queueMode === 'teams' ? 'ทีม' : 'คู่'}ถัดไป เตรียมตัว`;
/** id ของคำที่ใช้เรียกคอร์ทนี้ และคำเตือนคู่ถัดไป */
export const courtWords = (session, id) => [`ลง${courtSay(session, id)}`, courtSay(session, id)].map(wordId);
export const nextWord = (session) => wordId(nextSay(session));

/** คำในสนามของรอบ: ทุกคอร์ทรวมที่ปิดอยู่ (เปิดเพิ่มกลางคันแล้วเรียกได้เลย) */
export const wordsOf = (session) => (!session ? [] : [
  ...(session.courts || []).flatMap(({ id }) => [`ลง${courtSay(session, id)}`, courtSay(session, id)]), 'พบ', nextSay(session),
].map(word));

/** คำที่ใช้ลองเสียง: คอร์ทแรกของรอบ (เก็บไว้ใช้ต่อได้) หรือคอร์ท 1 ถ้ายังไม่มีรอบ */
export const trialWord = (session) => wordsOf(session)[0] ?? word('ลงคอร์ท 1');

/** คำอ่านและ "ไม่ส่งชื่อนี้" เก็บกับชื่อสมาชิก เปลี่ยน iPad แล้วไม่หาย */
export const personOf = (m) => ({ id: m.id, name: m.name, say: m.voiceSay || m.name, skip: m.voiceSkip === true, guest: false });

/** คนในรอบ: ตัวจริงก่อน แล้วสำรอง ไม่รวมคนที่กลับแล้ว; แขกหรือหาชื่อสมาชิกไม่เจอ = ไม่ถูกส่งรวม */
export function roundPeople(session, entries, members) {
  const byId = new Map(members.map((m) => [m.id, m]));
  const { confirmed, waitlist } = splitRoster(entries, session.capacity);
  return [...confirmed, ...waitlist].filter((e) => e.status !== 'left').map((e) => (byId.has(e.id) && !e.isGuest
    ? personOf(byId.get(e.id)) : { id: e.id, name: e.name, say: e.name, skip: false, guest: true }));
}

/** ข้อความ error ของคำอ่าน หรือ null */
export function sayError(text) {
  const t = text.trim();
  return !t ? 'ใส่คำอ่านก่อน' : t.length > SAY_MAX ? `คำอ่านยาวเกิน ${SAY_MAX} ตัว` : null;
}

// ---- มีเสียงแล้วหรือยัง ----

export const clipKey = (voice, id) => `${voice}|${id}`;
export const recKey = (id) => clipKey('rec', id);

/** เสียงที่ใช้ได้ของ item: ที่อัดเองมาก่อน แล้วเสียง AI ที่คำอ่านยังตรง; ไม่มี = null */
export function clipFor(item, clips, voice) {
  const rec = clips.get(recKey(item.id));
  if (rec && rec.name === item.name) return rec;
  const ai = item.skip ? null : clips.get(clipKey(voice, item.id));
  return ai && (item.guest ? ai.name === item.name : ai.text === item.say) ? ai : null;
}

/** @returns {{total:number, ready:number, todo:Array, blocked:Array}} todo = ชิ้นที่กดสร้างรวมได้, blocked = คนที่ไม่ให้ส่งและยังไม่ได้อัดเสียง */
export function progressOf(items, clips, voice) {
  const need = items.filter((i) => !i.guest);
  const missing = need.filter((i) => !clipFor(i, clips, voice));
  return { total: need.length, ready: need.length - missing.length, todo: missing.filter((i) => !i.skip), blocked: missing.filter((i) => i.skip) };
}

// ---- พูดตามลำดับไหน ----

const GAP = { court: 500, partner: 200, side: 450, again: 1000 };   // เว้นหลังแต่ละชิ้น (ms)

const sideSteps = (ids, last) => ids.map((id, i) => ({ id, gap: i < ids.length - 1 ? GAP.partner : last }));

/** เรียก 1 ครั้ง: ลงคอร์ท 5 … A A … พบ … B B … คอร์ท 5 */
export function courtSteps({ session, court, teamA, teamB }) {
  const [go, end] = courtWords(session, court);
  return [{ id: go, gap: GAP.court }, ...sideSteps(teamA, GAP.side), { id: wordId('พบ'), gap: GAP.side }, ...sideSteps(teamB, GAP.court), { id: end, gap: GAP.again }];
}
/** คู่ถัดไป เตรียมตัว … A A … B B; next = ฝั่งละชุด หรือทีมเดียว */
export const nextSteps = ({ session, next }) => [{ id: nextWord(session), gap: GAP.court }, ...next.flatMap((ids) => sideSteps(ids, GAP.side))];

/**
 * ทั้งชุดเหมือนวันตีจริง: เรียก 2 ครั้ง แล้วเตือนคู่ถัดไป
 * @param {{session:object, court:number, teamA:string[], teamB:string[], next:string[][]|null}} call  next = null: ไม่เตือน
 * @returns {Array<{id:string, gap:number, part:number}>} part = ครั้งที่ 1, ครั้งที่ 2, เตือนคู่ถัดไป
 */
export function callSteps(call) {
  const once = courtSteps(call);
  return [once, once, ...(call.next ? [nextSteps(call)] : [])].flatMap((steps, part) => steps.map((s) => ({ ...s, part })));
}

/** คอร์ทตัวอย่างของปุ่ม "ฟังทั้งชุด": 8 คนแรกที่มีเสียงแล้ว; ยังฟังไม่ได้ = null */
export function sampleCall({ session, words, people, clips, voice }) {
  if (!words.length || words.some((i) => !clipFor(i, clips, voice))) return null;
  const [a, b, c, d, ...rest] = people.filter((p) => clipFor(p, clips, voice)).map((p) => p.id);
  if (!d) return null;
  const teams = session.queueMode === 'teams';
  const next = rest.length < (teams ? 2 : 4) ? null : teams ? [[rest[0], rest[1]]] : [[rest[0], rest[3]], [rest[1], rest[2]]];
  return { session, court: session.courts[0].id, teamA: [a, d], teamB: [b, c], next };
}

// ---- โควตาและการปฏิเสธของ Google ----

/**
 * error จาก Firebase AI Logic → เกิดอะไรขึ้น
 * 429 มี 3 แบบ: ครบต่อนาที (รอแล้วทำต่อ), ครบต่อวัน (หยุด), ระบบแน่น (ลองใหม่) — แยกจากรายละเอียดใน error
 * 400/500 = รุ่นนี้บางครั้งทำเสียงของข้อความนั้นไม่ได้ → ข้ามเฉพาะชิ้นนั้น
 */
export function failureOf(err) {
  if (err?.noAudio) return { kind: 'empty' };
  if (err?.name === 'AbortError') return { kind: 'busy' };   // รอนานเกินเวลา
  const { status: code, errorDetails = [] } = err?.customErrorData ?? {};
  if (!code) return { kind: /failed to fetch|load failed|network|imported module|importing a module/i.test(err?.message ?? '') ? 'net' : 'other' };
  if (code === 429) {
    const hits = errorDetails.flatMap((d) => d.violations ?? []);
    const day = hits.find((v) => /PerDay/i.test(v.quotaId));
    if (day) return { kind: 'day', limit: Number(day.quotaValue) || null, code };
    if (hits.length) return { kind: 'minute', waitMs: ((parseFloat(errorDetails.find((d) => d.retryDelay)?.retryDelay) || 60) + 1) * 1000, code };
  }
  if (code === 400 || code === 500) return { kind: 'empty', code };
  return { kind: code === 429 || code > 500 ? 'busy' : code === 401 || code === 403 ? 'denied' : 'other', code };
}

const partsIn = (timeZone, ms) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
  timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
}).formatToParts(new Date(ms)).map((p) => [p.type, p.value]));

/** โควตาต่อวันเริ่มใหม่เที่ยงคืนเวลาแปซิฟิก → เวลาครั้งถัดไป (ms) */
export function quotaResetAt(now) {
  const clock = (ms) => { const p = partsIn('America/Los_Angeles', ms); return ((Number(p.hour) * 60 + Number(p.minute)) * 60 + Number(p.second)) * 1000 + (ms % 1000); };
  const day = now + 864e5 - clock(now);
  // คืนที่เปลี่ยนเวลาหน้าร้อน/หนาว วันยาวไม่ใช่ 24 ชม.
  const off = clock(day);
  return off > 432e5 ? day + 864e5 - off : day - off;
}

/** "พรุ่งนี้หลัง 15.00 น." ตามเวลาไทย */
export function resumeText(now) {
  const at = partsIn('Asia/Bangkok', quotaResetAt(now));
  return `${at.day === partsIn('Asia/Bangkok', now).day ? 'วันนี้' : 'พรุ่งนี้'}หลัง ${at.hour}.${at.minute} น.`;
}

const STOPPED = {
  day: ({ limit }, now) => `วันนี้ครบโควตาฟรีแล้ว${limit ? ` (วันละ ${limit} ชิ้น)` : ''} ที่สร้างไว้ใช้ได้เลย กดสร้างต่อได้${resumeText(now)}`,
  busy: () => 'ระบบของ Google แน่นอยู่ ที่สร้างไว้ยังอยู่ครบ รอสักครู่แล้วกดสร้างต่อ',
  denied: ({ code }) => `Google ไม่รับคำขอจากเครื่องนี้ (รหัส ${code}) ปิดแอปแล้วเปิดใหม่ ถ้ายังไม่ได้ให้อัดเสียงเองแทน`,
  net: () => 'เน็ตหลุดระหว่างสร้าง ที่สร้างไว้ยังอยู่ครบ ต่อเน็ตแล้วกดสร้างต่อ',
  store: () => 'เก็บเสียงลงเครื่องไม่ได้ ที่ว่างในเครื่องอาจเต็ม หรือเปิดแอปในโหมดส่วนตัวอยู่',
  other: ({ code }) => `สร้างเสียงไม่ได้ (รหัส ${code ?? 'ไม่ทราบ'}) ลองใหม่อีกครั้ง`,
};
const isWord = (item) => item.id.startsWith('w:');
const skipped = (failed) => `สร้างไม่ได้: ${failed.map((i) => i.name).join(', ')} ${failed.every(isWord) ? 'ลองกดสร้างอีกครั้ง' : 'ลองแก้คำอ่าน หรืออัดเสียงเอง'}`;
/** ผลของ createMaker().run() → ข้อความบอกแอดมิน หรือ null ถ้าไม่มีอะไรต้องบอก */
export function stopNote({ stop, failed, ...more }, now) {
  return [STOPPED[stop]?.(more, now), failed.length ? skipped(failed) : null]
    .filter(Boolean).join('\n') || null;
}

/** สร้าง n ชิ้นใช้ราวกี่นาที */
export const minutesFor = (n) => Math.max(1, Math.ceil(n / PER_MINUTE));

// ---- ความเป็นส่วนตัว ----

/** ชิ้นนี้ยังส่งได้ไหมตามรายชื่อล่าสุด (อาจเพิ่งปิดชื่อหรือลบข้อมูลจากเครื่องอื่นระหว่างกำลังสร้าง) */
export function maySend(item, members) {
  const m = members.find((x) => x.id === item.id);
  return !m || !(m.voiceSkip || isRemoved(m));
}

/** เสียงที่ต้องล้างจากเครื่อง: สมาชิกที่ลบข้อมูลแล้ว เสียง AI ของคนที่ไม่ให้ส่งชื่อ แขกเกิน 30 วัน (ไม่เห็นในรายชื่อ = ไม่ลบ รายชื่ออาจมาไม่ครบ) */
export function staleKeys(clips, members, now) {
  const gone = new Set(members.filter(isRemoved).map((m) => m.id));
  const skip = new Set(members.filter((m) => m.voiceSkip).map((m) => m.id));
  return [...clips.values()].filter((c) => gone.has(c.id) || (skip.has(c.id) && !c.rec) || (c.id.startsWith('guest_') && now - c.at > GUEST_KEEP_MS)).map((c) => c.key);
}

/** ข้อความให้แอดมินส่งในกลุ่มก่อนสร้างครั้งแรก */
export const voiceNote = 'แอปก๊วนจะมีเสียงเรียกชื่อลงคอร์ท เสียงสร้างด้วย AI ของ Google โดยส่งเฉพาะชื่อเล่นในแอปตอนสร้างเสียง ทีม Google อาจเห็นชื่อที่ส่งได้ ใครไม่สะดวกบอกแอดมินได้เลย จะอัดเสียงแทนให้';
