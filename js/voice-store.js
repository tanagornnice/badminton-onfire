// เสียงเรียกที่เก็บในเครื่องนี้ (IndexedDB) + เสียงที่เลือกและการยืนยันของแอดมิน (localStorage)
import { DEFAULT_VOICE, VOICES } from './voice.js';

const STORE = 'clips';
let opening = null;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('tobgan-voice', 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'key' });
    req.onsuccess = () => { req.result.onclose = () => { opening = null; }; resolve(req.result); };
    req.onerror = () => reject(req.error);
  }).catch((err) => { opening = null; throw err; });
  return opening;
}

async function once(mode, work) {
  const idb = await open();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(STORE, mode);
    const req = work(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req?.result);
    tx.onabort = () => reject(tx.error);
  });
}

/** iPad ตัดการเชื่อมต่อเมื่อสลับแอปนาน ๆ → เปิดใหม่แล้วลองอีกครั้ง */
async function run(mode, work) {
  try { return await once(mode, work); } catch (err) {
    if (err?.name !== 'InvalidStateError') throw err;
    opening = null;
    return once(mode, work);
  }
}

/** @returns {Promise<Map<string, object>>} key → clip */
export const allClips = async () => new Map((await run('readonly', (s) => s.getAll())).map((c) => [c.key, c]));
export const putClip = (clip) => run('readwrite', (s) => s.put(clip));
export const deleteClips = (keys) => run('readwrite', (s) => { for (const k of keys) s.delete(k); });
export const clearClips = () => run('readwrite', (s) => s.clear());

const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* โหมดส่วนตัว */ } };

const VOICE = 'badminton.voice';
export const voicePref = {
  get() { const v = read(VOICE); return [...VOICES.f, ...VOICES.m].includes(v) ? v : DEFAULT_VOICE; },
  set: (v) => write(VOICE, v),
};

/** เปิดเสียงเรียกในเครื่องนี้ (จอข้างสนามกับหน้าจัดคิวใช้ร่วมกัน ปกติปิด จะได้ไม่พูดซ้อนกันหลายเครื่อง) */
const CALL = 'badminton.callVoice';
export const callPref = { get: () => read(CALL) === '1', set: (on) => write(CALL, on ? '1' : '0') };

/** แอดมินยืนยันแล้วว่าบอกกลุ่ม และไม่มีคนต่ำกว่า 18 (จำต่อเครื่องต่อก๊วน) */
const agreedKey = (gid) => `badminton.voiceAgreed.${gid}`;
export const voiceAgreed = { get: (gid) => read(agreedKey(gid)) === '1', set: (gid) => write(agreedKey(gid), '1') };
