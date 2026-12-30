// เรียกลงคอร์ท: พูดประโยคนี้ด้วยเสียงไหน และอะไรยังไม่มีเสียงในเครื่อง (pure — ทดสอบใน Node ได้)
import { courtLabel } from './courts.js';
import { clipFor, courtWords, nextWord, wordsOf } from './voice.js';

const isWord = (id) => id.startsWith('w:');
/** เสียงที่เลือกก่อน แล้วเสียงอื่นที่มีในเครื่อง */
const voicesIn = (clips, voice) => [...new Set([voice, ...[...clips.values()].filter((c) => !c.rec).map((c) => c.key.split('|')[0])])];

/**
 * @param {Array<{id:string, gap:number}>} steps จาก courtSteps / nextSteps
 * @returns {{whole:Array|null, text:Array, part:Array|null}} whole = ครบด้วยเสียงเดียว,
 *   text = ให้เสียงของเครื่องอ่าน, part = ข้ามชื่อที่ไม่มีเสียง (null = ขาดคำในสนามหรือไม่มีชื่อเลย ฟังไม่รู้เรื่อง)
 */
export function waysToSay(steps, { items, clips, voice }) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const tries = voicesIn(clips, voice).map((v) => steps.flatMap((s) => {
    const clip = byId.has(s.id) && clipFor(byId.get(s.id), clips, v);
    return clip ? [{ ...s, clip }] : [];
  }));
  const most = tries.reduce((a, b) => (b.length > a.length ? b : a));
  const words = (list) => list.filter((s) => isWord(s.id)).length;
  return {
    whole: most.length === steps.length ? most : null,
    text: steps.filter((s) => byId.has(s.id)).map((s) => ({ ...s, text: byId.get(s.id).say })),
    part: words(most) === words(steps) && most.length > words(most) ? most : null,
  };
}

/** เครื่องนี้มีเสียงของคนในรอบบ้างไหม (รอบยังไม่มีคน = ดูว่ามีเสียงอะไรในเครื่องบ้าง) */
export function hasVoices(people, clips) {
  if (!people.length) return clips.size > 0;
  const ids = new Set([...clips.values()].map((c) => c.id));
  return people.some((p) => ids.has(p.id));
}

/** สิ่งที่จะเรียกคืนนี้แต่ยังไม่มีเสียง — นับจากเสียงที่ขาดน้อยที่สุด */
export function missingOf(session, people, clips, voice) {
  const words = new Map(wordsOf(session).map((w) => [w.id, w]));
  const needs = [
    ...session.courts.filter((c) => c.active).map((c) => ({ name: courtLabel(session, c.id), ids: courtWords(session, c.id) })),
    { name: 'คำว่า “พบ”', ids: ['w:พบ'] },
    { name: `คำเตือน${session.queueMode === 'teams' ? 'ทีม' : 'คู่'}ถัดไป`, ids: [nextWord(session)] },
  ];
  return voicesIn(clips, voice).map((v) => ({
    words: needs.filter((n) => n.ids.some((id) => !clipFor(words.get(id), clips, v))).map((n) => n.name),
    people: people.filter((p) => !clipFor(p, clips, v)).map((p) => p.name),
  })).reduce((a, b) => (b.words.length + b.people.length < a.words.length + a.people.length ? b : a));
}

/** @param {boolean} thai เครื่องนี้อ่านไทยเองได้ */
export function missNote({ words, people }, thai) {
  const names = [...words, ...people];
  if (!names.length) return null;
  const list = names.length > 4 ? `${names.slice(0, 3).join(', ')} และอีก ${names.length - 3} ชื่อ` : names.join(', ');
  const these = `ชื่อ${names.length > 1 ? 'เหล่า' : ''}นี้`;
  if (thai) return `${list} ยังไม่มีเสียง ${words.length ? 'ตอนเรียก' : `เกมที่มี${these}`}ใช้เสียงของเครื่องแทน`;
  return `${list} ยังไม่มีเสียง และเครื่องนี้ไม่มีเสียงไทย ${words.length ? 'จึงยังเรียกไม่ได้' : `ตอนเรียกจะข้าม${these}`}`;
}
