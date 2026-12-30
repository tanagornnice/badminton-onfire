// Unit test: js/call-voice.js — พูดด้วยเสียงไหน อะไรยังไม่มีเสียง — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { hasVoices, missingOf, missNote, waysToSay } from '../js/call-voice.js';
import { clipKey, courtSteps, nextSteps, recKey, wordsOf } from '../js/voice.js';

const session = (x = {}) => ({ id: 's1', capacity: 12, courts: [{ id: 1, active: true, name: '5' }, { id: 2, active: true, name: '6' }], ...x });
const people = Array.from({ length: 8 }, (_, i) => ({ id: 'm' + (i + 1), name: 'ผู้เล่น' + (i + 1), say: 'ผู้เล่น' + (i + 1), skip: false, guest: false }));
const clipsOf = (items, voice = 'Kore') => new Map(items.map((i) => [clipKey(voice, i.id), { key: clipKey(voice, i.id), id: i.id, name: i.name, text: i.say, from: voice }]));
const words = wordsOf(session());
const all = [...words, ...people];
const call = courtSteps({ session: session(), court: 1, teamA: ['m1', 'm4'], teamB: ['m2', 'm3'] });
const without = (...ids) => all.filter((i) => !ids.includes(i.id));
const ways = (clips, x = {}) => waysToSay(call, { items: all, clips, voice: 'Kore', ...x });
const said = (steps) => steps?.map((s) => s.id.replace('w:', '')) ?? null;
const full = ['ลงคอร์ท 5', 'm1', 'm4', 'พบ', 'm2', 'm3', 'คอร์ท 5'];

describe('ขั้นของการเรียก', () => {
  it('หนึ่งครั้งของคอร์ท กับการเตือนคู่ถัดไป แยกกันได้', () => {
    assert.deepEqual(said(call), full);
    assert.deepEqual(said(nextSteps({ session: session(), next: [['m5', 'm8'], ['m6', 'm7']] })), ['คู่ถัดไป เตรียมตัว', 'm5', 'm8', 'm6', 'm7']);
  });
});

describe('พูดด้วยเสียงไหน', () => {
  it('เสียงที่เลือกมีครบ = ใช้เสียงนั้น เว้นจังหวะเดิม', () => {
    const { whole } = ways(clipsOf(all));
    assert.deepEqual(said(whole), full);
    assert.deepEqual(whole.map((s) => s.gap), call.map((s) => s.gap));
    assert.ok(whole.every((s) => s.clip.from === 'Kore'));
  });
  it('เสียงที่เลือกมีไม่ครบ แต่เสียงอื่นมีครบ = ใช้เสียงอื่นทั้งประโยค', () => {
    const clips = new Map([...clipsOf(without('m3')), ...clipsOf(all, 'Puck')]);
    assert.ok(ways(clips).whole.every((s) => s.clip.from === 'Puck'));
  });
  it('เสียงที่อัดเองใช้คู่กับเสียงไหนก็ได้', () => {
    const clips = clipsOf(without('m3'));
    clips.set(recKey('m3'), { key: recKey('m3'), id: 'm3', name: 'ผู้เล่น3', rec: true });
    assert.deepEqual(said(ways(clips).whole), full);
  });
  it('ขาดบางชื่อ = ไม่มีแบบครบ มีข้อความให้เครื่องอ่าน และแบบข้ามชื่อนั้น', () => {
    const { whole, text, part } = ways(clipsOf(without('m3')));
    assert.equal(whole, null);
    assert.deepEqual(text.map((s) => s.text), ['ลงคอร์ท 5', 'ผู้เล่น1', 'ผู้เล่น4', 'พบ', 'ผู้เล่น2', 'ผู้เล่น3', 'คอร์ท 5']);
    assert.deepEqual(said(part), full.filter((x) => x !== 'm3'));
  });
  it('ขาดคำในสนาม หรือไม่มีชื่อไหนเลย = ข้ามไม่ได้ ฟังไม่รู้เรื่อง', () => {
    assert.equal(ways(clipsOf(without('w:ลงคอร์ท 5'))).part, null);
    assert.equal(ways(clipsOf(words)).part, null);
  });
  it('คนที่ไม่เจอในรายชื่อ = ข้าม ไม่พัง', () => {
    const { whole, text } = ways(clipsOf(all), { items: without('m3') });
    assert.equal(whole, null);
    assert.equal(text.length, 6);
  });
});

describe('เครื่องนี้มีเสียงไหม', () => {
  it('มีเสียงของคนในรอบอย่างน้อย 1 คน; มีแต่ของก๊วนอื่น = ไม่มี', () => {
    assert.equal(hasVoices(people, clipsOf([people[3]], 'Puck')), true);
    assert.equal(hasVoices(people, clipsOf([...words, { id: 'x9', name: 'อื่น', say: 'อื่น' }])), false);
    assert.equal(hasVoices(people, new Map()), false);
  });
  it('รอบยังไม่มีคน = ดูว่ามีเสียงอะไรในเครื่องบ้าง', () => {
    assert.equal(hasVoices([], clipsOf(words)), true);
    assert.equal(hasVoices([], new Map()), false);
  });
});

describe('อะไรยังไม่มีเสียง', () => {
  const miss = (clips, x) => missingOf(session(x), people, clips, 'Kore');
  it('ครบ = ไม่ต้องบอกอะไร', () => {
    assert.deepEqual(miss(clipsOf(all)), { words: [], people: [] });
    assert.equal(missNote({ words: [], people: [] }, true), null);
  });
  it('บอกชื่อคน และชื่อคอร์ทที่เพิ่งเปลี่ยน ไม่นับคอร์ทที่ปิด', () => {
    assert.deepEqual(miss(clipsOf(without('m2'))), { words: [], people: ['ผู้เล่น2'] });
    assert.deepEqual(miss(clipsOf(all), { courts: [{ id: 1, active: true, name: '7' }, { id: 2, active: false, name: '8' }] }), { words: ['คอร์ท 7'], people: [] });
    assert.deepEqual(miss(clipsOf(all), { queueMode: 'teams' }).words, ['คำเตือนทีมถัดไป']);
  });
  it('เสียงที่เลือกยังสร้างไม่เสร็จ แต่เสียงอื่นครบ = ถือว่าครบ', () => {
    assert.deepEqual(miss(new Map([...clipsOf([people[0]]), ...clipsOf(all, 'Puck')])), { words: [], people: [] });
  });
  it('ข้อความตามจำนวนชื่อ และตามว่าเครื่องอ่านไทยได้ไหม', () => {
    const note = (names, thai, w = []) => missNote({ words: w, people: names }, thai);
    assert.equal(note(['ก'], true), 'ก ยังไม่มีเสียง เกมที่มีชื่อนี้ใช้เสียงของเครื่องแทน');
    assert.equal(note(['ก', 'ข'], true), 'ก, ข ยังไม่มีเสียง เกมที่มีชื่อเหล่านี้ใช้เสียงของเครื่องแทน');
    assert.match(note(['ก', 'ข', 'ค', 'ง', 'จ'], true), /^ก, ข, ค และอีก 2 ชื่อ ยังไม่มีเสียง/);
    assert.equal(note(['ก'], false), 'ก ยังไม่มีเสียง และเครื่องนี้ไม่มีเสียงไทย ตอนเรียกจะข้ามชื่อนี้');
    assert.equal(note([], true, ['คอร์ท 7']), 'คอร์ท 7 ยังไม่มีเสียง ตอนเรียกใช้เสียงของเครื่องแทน');
    assert.equal(note(['ก'], false, ['คอร์ท 7']), 'คอร์ท 7, ก ยังไม่มีเสียง และเครื่องนี้ไม่มีเสียงไทย จึงยังเรียกไม่ได้');
  });
});
