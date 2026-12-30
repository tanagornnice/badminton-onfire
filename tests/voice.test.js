// Unit test: js/voice.js — เสียงเรียกลงคอร์ท: ต้องมีเสียงอะไรบ้าง ส่งอะไรให้ Google ได้ พูดตามลำดับไหน — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  VOICES, DEFAULT_VOICE, voiceLabel, wordsOf, trialWord, personOf, roundPeople, clipKey, recKey, clipFor, progressOf, sampleCall, callSteps,
  failureOf, quotaResetAt, resumeText, minutesFor, staleKeys, maySend, sayError, voiceNote, stopNote,
} from '../js/voice.js';

const session = (x = {}) => ({ id: 's1', capacity: 12, courts: [{ id: 1, active: true, name: '5' }, { id: 2, active: false, name: '6' }], ...x });
const member = (n, x = {}) => ({ id: 'm' + n, name: 'ผู้เล่น' + n, active: true, ...x });
const entry = (n, x = {}) => ({ id: 'm' + n, name: 'ผู้เล่น' + n, isGuest: false, status: 'signed', signedAt: n, ...x });
const range = (n) => Array.from({ length: n }, (_, i) => i + 1);
const texts = (list) => list.map((w) => w.say);
/** เสียง AI ของทุก item ที่ส่งมา */
const made = (items, voice = 'Kore') => new Map(items.map((i) => [clipKey(voice, i.id), { key: clipKey(voice, i.id), id: i.id, name: i.name, text: i.say }]));

describe('เสียงให้เลือก', () => {
  it('30 เสียง ไม่ซ้ำ มีเสียงเริ่มต้น และบอกว่าเป็นหญิงหรือชาย', () => {
    const all = [...VOICES.f, ...VOICES.m];
    assert.equal(new Set(all).size, 30);
    assert.ok(all.includes(DEFAULT_VOICE));
    assert.equal(voiceLabel('Kore'), 'Kore (ผู้หญิง)');
    assert.equal(voiceLabel('Puck'), 'Puck (ผู้ชาย)');
  });
});

describe('คำในสนาม', () => {
  it('ใช้ชื่อคอร์ทที่ตั้งไว้ ครบทุกคอร์ทแม้ปิดอยู่ (เปิดเพิ่มกลางคันได้)', () => {
    assert.deepEqual(texts(wordsOf(session())), ['ลงคอร์ท 5', 'คอร์ท 5', 'ลงคอร์ท 6', 'คอร์ท 6', 'พบ', 'คู่ถัดไป เตรียมตัว']);
  });
  it('ชื่อคอร์ทที่ปนตัวอักษรกับตัวเลขอ่านแยกกัน', () => {
    const s = session({ courts: [{ id: 1, active: true, name: 'A1' }, { id: 2, active: true, name: '2B' }] });
    assert.deepEqual(texts(wordsOf(s)).slice(0, 4), ['ลงคอร์ท A 1', 'คอร์ท A 1', 'ลงคอร์ท 2 B', 'คอร์ท 2 B']);
  });
  it('โหมดทีมคงที่พูดว่าทีมถัดไป', () => {
    assert.equal(texts(wordsOf(session({ queueMode: 'teams' }))).at(-1), 'ทีมถัดไป เตรียมตัว');
  });
  it('ยังไม่มีรอบ = ไม่มีคำ แต่ยังลองเสียงได้', () => {
    assert.deepEqual(wordsOf(null), []);
    assert.equal(trialWord(null).say, 'ลงคอร์ท 1');
    assert.deepEqual(trialWord(session()), wordsOf(session())[0]);
  });
});

describe('คนในรอบ', () => {
  it('ตัวจริงก่อน แล้วสำรอง ตามลำดับลงชื่อ ไม่รวมคนยกเลิกและคนที่กลับแล้ว', () => {
    const entries = [entry(4), entry(1), entry(2, { status: 'cancelled' }), entry(3, { status: 'left' }), entry(5, { status: 'arrived' })];
    assert.deepEqual(roundPeople(session({ capacity: 1 }), entries, range(5).map((n) => member(n))).map((p) => p.id), ['m1', 'm4', 'm5']);
  });
  it('ใช้คำอ่านและ "ไม่ส่งชื่อนี้" ที่เก็บกับชื่อสมาชิก และชื่อล่าสุดของสมาชิก', () => {
    const list = [member(1, { name: 'ผู้เล่นใหม่', voiceSay: 'ผู้ เล่น ใหม่' }), member(2, { voiceSkip: true })];
    assert.deepEqual(roundPeople(session(), [entry(1), entry(2)], list), [
      { id: 'm1', name: 'ผู้เล่นใหม่', say: 'ผู้ เล่น ใหม่', skip: false, guest: false },
      { id: 'm2', name: 'ผู้เล่น2', say: 'ผู้เล่น2', skip: true, guest: false },
    ]);
  });
  it('แขก และคนที่หาชื่อสมาชิกไม่เจอ ถือเป็นแขก (ไม่ถูกส่งรวม)', () => {
    const p = roundPeople(session(), [entry(1), { ...entry(9), id: 'guest_a', name: 'แขก', isGuest: true }], []);
    assert.deepEqual(p.map((x) => x.guest), [true, true]);
  });
});

describe('ใช้เสียงไหนของแต่ละคน', () => {
  const p = personOf(member(1));
  it('เสียงของ AI ต้องตรงทั้งเสียงที่เลือกและคำอ่านล่าสุด', () => {
    const clips = made([p]);
    assert.equal(clipFor(p, clips, 'Kore').text, 'ผู้เล่น1');
    assert.equal(clipFor(p, clips, 'Puck'), null);
    assert.equal(clipFor(personOf(member(1, { voiceSay: 'เอ' })), clips, 'Kore'), null);
  });
  it('เสียงที่อัดเองมาก่อน ใช้ได้กับทุกเสียงที่เลือก แต่เปลี่ยนชื่อแล้วต้องอัดใหม่', () => {
    const clips = made([p]);
    clips.set(recKey('m1'), { key: recKey('m1'), id: 'm1', name: 'ผู้เล่น1', rec: true });
    assert.equal(clipFor(p, clips, 'Puck').rec, true);
    assert.equal(clipFor(personOf(member(1, { name: 'ชื่อใหม่' })), clips, 'Puck'), null);
  });
  it('ปิดไม่ให้ส่งแล้ว ไม่ใช้เสียง AI ที่เคยสร้าง แต่ยังใช้เสียงที่อัดเอง', () => {
    const skip = personOf(member(1, { voiceSkip: true }));
    const clips = made([p]);
    assert.equal(clipFor(skip, clips, 'Kore'), null);
    clips.set(recKey('m1'), { id: 'm1', name: 'ผู้เล่น1', rec: true });
    assert.equal(clipFor(skip, clips, 'Kore').rec, true);
  });
  it('แขกแก้คำอ่านได้โดยไม่ต้องเก็บที่อื่น: ดูแค่ชื่อตรงกัน', () => {
    const guest = { id: 'guest_a', name: 'แขก', say: 'แขก', skip: false, guest: true };
    const clips = new Map([[clipKey('Kore', 'guest_a'), { id: 'guest_a', name: 'แขก', text: 'แขก หนึ่ง' }]]);
    assert.equal(clipFor(guest, clips, 'Kore').text, 'แขก หนึ่ง');
  });
});

describe('มีครบหรือยัง', () => {
  const words = wordsOf(session());
  const people = [personOf(member(1)), personOf(member(2, { voiceSkip: true })), { id: 'guest_a', name: 'แขก', say: 'แขก', skip: false, guest: true }, personOf(member(3))];
  it('คำในสนามก่อน แล้วชื่อ — ไม่มีแขกและคนที่ไม่ให้ส่ง', () => {
    const p = progressOf([...words, ...people], new Map(), 'Kore');
    assert.equal(p.total, 9);   // 6 คำ + สมาชิก 3 คน
    assert.equal(p.ready, 0);
    assert.deepEqual(p.todo.map((i) => i.id), [...words.map((w) => w.id), 'm1', 'm3']);
    assert.deepEqual(p.blocked.map((i) => i.id), ['m2']);
  });
  it('ทำต่อจากที่ค้าง และคนที่อัดเองแล้วไม่ต้องสร้าง', () => {
    const clips = made([...words, people[0]]);
    clips.set(recKey('m2'), { id: 'm2', name: 'ผู้เล่น2', rec: true });
    const p = progressOf([...words, ...people], clips, 'Kore');
    assert.equal(p.ready, 8);
    assert.deepEqual(p.todo.map((i) => i.id), ['m3']);
    assert.deepEqual(p.blocked, []);
  });
});

describe('ลำดับการเรียก', () => {
  const steps = (x) => callSteps({ session: session(), court: 1, teamA: ['m1', 'm4'], teamB: ['m2', 'm3'], next: [['m5', 'm8'], ['m6', 'm7']], ...x });
  const ids = (list) => list.map((s) => s.id.replace('w:', ''));
  const once = ['ลงคอร์ท 5', 'm1', 'm4', 'พบ', 'm2', 'm3', 'คอร์ท 5'];
  it('คอร์ทก่อน แล้วชื่อ 2 ครั้ง แล้วเตือนคู่ถัดไป', () => {
    assert.deepEqual(ids(steps()), [...once, ...once, 'คู่ถัดไป เตรียมตัว', 'm5', 'm8', 'm6', 'm7']);
    assert.deepEqual([...new Set(steps().map((s) => s.part))], [0, 1, 2]);
  });
  it('ไม่มีคู่ถัดไป = เรียก 2 ครั้งแล้วจบ', () => assert.deepEqual(ids(steps({ next: null })), [...once, ...once]));
  it('โหมดทีม: ทีมถัดไปตามด้วยคนในทีม', () => {
    assert.deepEqual(ids(steps({ session: session({ queueMode: 'teams' }), next: [['m5', 'm8']] })).slice(14), ['ทีมถัดไป เตรียมตัว', 'm5', 'm8']);
  });
  it('คำทุกคำที่พูดอยู่ในคำที่สร้างไว้', () => {
    for (const s of [session(), session({ queueMode: 'teams' })]) {
      const have = new Set(wordsOf(s).map((w) => w.id));
      assert.deepEqual(steps({ session: s }).filter((x) => x.id.startsWith('w:') && !have.has(x.id)), []);
    }
  });
  it('เว้นระหว่างฝั่งนานกว่าระหว่างคู่ และเว้นระหว่างการเรียกแต่ละครั้งนานที่สุด', () => {
    const [court, one, two, meet] = steps();
    assert.ok(two.gap > one.gap && court.gap > one.gap && meet.gap > one.gap);
    assert.ok(steps()[6].gap > two.gap);
  });
});

describe('คอร์ทตัวอย่าง (ฟังทั้งชุด)', () => {
  const people = range(9).map((n) => personOf(member(n)));
  const words = wordsOf(session());
  const call = (have, s = session()) => sampleCall({ session: s, words: wordsOf(s), people, clips: made(have), voice: 'Kore' });
  it('4 คนแรกที่มีเสียงลงคอร์ทแรก 4 คนต่อมาเป็นคู่ถัดไป', () => {
    const c = call([...words, ...people]);
    assert.deepEqual([c.court, c.teamA, c.teamB, c.next], [1, ['m1', 'm4'], ['m2', 'm3'], [['m5', 'm8'], ['m6', 'm7']]]);
  });
  it('ข้ามคนที่ยังไม่มีเสียง', () => {
    assert.deepEqual(call([...words, ...people.filter((p) => p.id !== 'm1')]).teamA, ['m2', 'm5']);
  });
  it('มีเสียงไม่ถึง 8 คน = ไม่เตือนคู่ถัดไป', () => assert.equal(call([...words, ...people.slice(0, 7)]).next, null));
  it('คำในสนามไม่ครบ หรือมีเสียงไม่ถึง 4 คน = ยังฟังไม่ได้', () => {
    assert.equal(call([...words.slice(1), ...people]), null);
    assert.equal(call([...words, ...people.slice(0, 3)]), null);
  });
  it('โหมดทีม: เตือนทีมถัดไป 2 คน', () => {
    const s = session({ queueMode: 'teams' });
    assert.deepEqual(call([...wordsOf(s), ...people.slice(0, 6)], s).next, [['m5', 'm6']]);
  });
});

describe('Google ไม่ให้เสียง: เพราะอะไร', () => {
  const quota = (id, value, delay) => ({ customErrorData: { status: 429, errorDetails: [
    { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: id, quotaValue: value }] },
    ...(delay ? [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: delay }] : []),
  ] } });
  it('ครบต่อนาที = รอตามที่ Google บอก', () => {
    assert.deepEqual(failureOf(quota('GenerateRequestsPerMinutePerProjectPerModel-FreeTier', '3', '20s')), { kind: 'minute', waitMs: 21000, code: 429 });
    assert.equal(failureOf(quota('GenerateRequestsPerMinutePerProjectPerModel-FreeTier', '3')).waitMs, 61000);
  });
  it('ครบต่อวัน บอกจำนวนต่อวัน (แม้ Google บอกให้รอไม่กี่วินาที)', () => {
    assert.deepEqual(failureOf(quota('GenerateRequestsPerDayPerProjectPerModel-FreeTier', '10', '38s')), { kind: 'day', limit: 10, code: 429 });
  });
  it('ระบบแน่น = 429 เหมือนกันแต่ไม่ใช่โควตา', () => {
    const err = { customErrorData: { status: 429, errorDetails: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'GEMINI_DEVELOPER_OVERLOADED' }] } };
    assert.equal(failureOf(err).kind, 'busy');
    assert.equal(failureOf({ customErrorData: { status: 503 } }).kind, 'busy');
    assert.equal(failureOf({ customErrorData: { status: 429 } }).kind, 'busy');
    assert.equal(failureOf({ name: 'AbortError' }).kind, 'busy');
  });
  it('ชื่อเดียวที่ Google ทำเสียงให้ไม่ได้ (400/500) = ข้ามชื่อนั้น ไม่ใช่ระบบล่ม', () => {
    assert.deepEqual([400, 500].map((status) => failureOf({ customErrorData: { status } }).kind), ['empty', 'empty']);
  });
  it('App Check ไม่ผ่าน เน็ตหลุด ไม่มีเสียงในคำตอบ และอย่างอื่น', () => {
    assert.deepEqual(failureOf({ customErrorData: { status: 401 } }), { kind: 'denied', code: 401 });
    assert.equal(failureOf({ customErrorData: { status: 403 } }).kind, 'denied');
    assert.equal(failureOf(new Error('AI: Error fetching from https://x: Failed to fetch (AI/error)')).kind, 'net');
    assert.equal(failureOf(new Error('AI: Error fetching from https://x: Load failed (AI/error)')).kind, 'net');   // Safari
    for (const text of ['Failed to fetch dynamically imported module: https://x', 'Importing a module script failed.', 'error loading dynamically imported module']) {
      assert.equal(failureOf(new TypeError(text)).kind, 'net', text);
    }
    assert.equal(failureOf(Object.assign(new Error('x'), { noAudio: true })).kind, 'empty');
    assert.deepEqual(failureOf({ customErrorData: { status: 404 } }), { kind: 'other', code: 404 });
    assert.equal(failureOf(new Error('พัง')).kind, 'other');
  });
});

describe('โควตาเริ่มใหม่เมื่อไร', () => {
  const th = (s) => Date.parse(s + '+07:00');
  it('เที่ยงคืนเวลาแปซิฟิก: หน้าหนาวบ่าย 3 หน้าร้อนบ่าย 2', () => {
    assert.equal(quotaResetAt(th('2026-12-30T10:00')), th('2026-12-30T15:00'));
    assert.equal(quotaResetAt(th('2026-12-30T15:00')), th('2026-12-31T15:00'));
    assert.equal(quotaResetAt(th('2027-07-01T20:00')), th('2027-07-02T14:00'));
  });
  it('บอกเป็นวันนี้/พรุ่งนี้', () => {
    assert.equal(resumeText(th('2026-12-30T10:00')), 'วันนี้หลัง 15.00 น.');
    assert.equal(resumeText(th('2026-12-30T20:00')), 'พรุ่งนี้หลัง 15.00 น.');
    assert.equal(resumeText(th('2026-12-30T00:30')), 'วันนี้หลัง 15.00 น.');
  });
  it('เวลาที่ใช้: นาทีละ 3 ชิ้น', () => assert.deepEqual([1, 3, 4, 18].map(minutesFor), [1, 1, 2, 6]));
});

describe('บอกว่าหยุดเพราะอะไร และทำอะไรต่อ', () => {
  const now = Date.parse('2026-12-30T10:00+07:00');
  const note = (x) => stopNote({ made: 1, failed: [], ...x }, now);
  it('ครบทุกชิ้นหรือกดหยุดเอง = ไม่ต้องบอก', () => assert.deepEqual([note({ stop: null }), note({ stop: 'user' })], [null, null]));
  it('ครบโควตาวันนี้ บอกว่าต่อได้เมื่อไร', () => {
    assert.equal(note({ stop: 'day', limit: 10 }), 'วันนี้ครบโควตาฟรีแล้ว (วันละ 10 ชิ้น) ที่สร้างไว้ใช้ได้เลย กดสร้างต่อได้วันนี้หลัง 15.00 น.');
    assert.ok(note({ stop: 'day', limit: null }).startsWith('วันนี้ครบโควตาฟรีแล้ว ที่สร้างไว้'));
  });
  it('ทุกสาเหตุมีข้อความของตัวเอง และเหตุที่ไม่รู้จักบอกรหัส', () => {
    const all = ['day', 'busy', 'denied', 'net', 'store', 'other'].map((stop) => note({ stop, code: 418 }));
    assert.equal(new Set(all).size, 6);
    assert.ok(all.every(Boolean));
    assert.match(all.at(-1), /418/);
  });
  it('บอกชื่อที่ทำไม่ได้ และทางแก้', () => {
    assert.equal(note({ stop: null, failed: [{ id: 'm1', name: 'ผู้เล่น1' }, { id: 'm2', name: 'ผู้เล่น2' }] }), 'สร้างไม่ได้: ผู้เล่น1, ผู้เล่น2 ลองแก้คำอ่าน หรืออัดเสียงเอง');
    assert.match(note({ stop: 'busy', failed: [{ id: 'm1', name: 'ผู้เล่น1' }] }), /แน่น[^]*ผู้เล่น1/);
  });
  it('คำในสนามแก้คำอ่านหรืออัดเองไม่ได้ จึงบอกให้กดสร้างอีกครั้ง', () => {
    assert.equal(note({ stop: null, failed: [{ id: 'w:พบ', name: 'พบ' }] }), 'สร้างไม่ได้: พบ ลองกดสร้างอีกครั้ง');
  });
});

describe('ล้างเสียงที่ไม่ใช้แล้วในเครื่อง', () => {
  const now = Date.parse('2026-12-30T12:00+07:00');
  const old = now - 31 * 864e5;
  const clip = (key, id, at = now) => [key, { key, id, at }];
  it('ลบของสมาชิกที่ลบข้อมูลไปแล้ว และแขกเกิน 30 วัน — คนที่ไม่เห็นในรายชื่อไม่ลบ (รายชื่ออาจยังมาไม่ครบ)', () => {
    const clips = new Map([
      clip('Kore|m1', 'm1', old), clip('Kore|m2', 'm2'), clip('rec|m2', 'm2'), clip('Kore|m9', 'm9'),
      clip('Kore|guest_a', 'guest_a', old), clip('Kore|guest_b', 'guest_b'), clip('Kore|w:พบ', 'w:พบ', old),
    ]);
    assert.deepEqual(staleKeys(clips, [member(1), member(2, { removed: true })], now), ['Kore|m2', 'rec|m2', 'Kore|guest_a']);
  });
});

describe('ปิดไม่ให้ส่งชื่อจากเครื่องอื่น', () => {
  it('เครื่องนี้ลบเสียง AI ของคนนั้นด้วย แต่เก็บเสียงที่อัดเอง', () => {
    const clips = new Map([['Kore|m1', { key: 'Kore|m1', id: 'm1', at: 0 }], ['rec|m1', { key: 'rec|m1', id: 'm1', rec: true, at: 0 }]]);
    assert.deepEqual(staleKeys(clips, [member(1, { voiceSkip: true })], 0), ['Kore|m1']);
  });
});

describe('ก่อนส่งแต่ละชิ้น ดูรายชื่อล่าสุดอีกครั้ง', () => {
  const list = [member(1), member(2, { voiceSkip: true }), member(3, { removed: true, name: 'อดีตสมาชิก 1' })];
  it('คำในสนาม แขก และสมาชิกปกติส่งได้', () => {
    for (const id of ['w:พบ', 'guest_a', 'm1']) assert.equal(maySend({ id }, list), true, id);
  });
  it('คนที่เพิ่งปิดไม่ให้ส่ง หรือเพิ่งลบข้อมูล ระหว่างกำลังสร้าง ไม่ส่ง', () => {
    for (const id of ['m2', 'm3']) assert.equal(maySend({ id }, list), false, id);
  });
});

describe('คำอ่านและข้อความบอกกลุ่ม', () => {
  it('คำอ่านต้องไม่ว่างและไม่ยาวเกิน', () => {
    assert.equal(sayError('ผู้ เล่น สาม'), null);
    assert.match(sayError('   '), /ใส่คำอ่าน/);
    assert.match(sayError('ก'.repeat(41)), /ยาวเกิน/);
  });
  it('บอกกลุ่มว่าส่งอะไร ใครเห็นได้ และไม่สะดวกทำอย่างไร', () => {
    for (const word of ['AI ของ Google', 'ชื่อเล่น', 'อาจเห็น', 'บอกแอดมิน']) assert.ok(voiceNote.includes(word), word);
  });
});
