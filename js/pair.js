// เชื่อมแอปหน้าโฮมกับ LINE (ดู js/pair-request.js): เก็บ/รอผลในเครื่อง + อ่านเขียน pairings/{id}
import { db, doc, setDoc, deleteDoc, onSnapshot, getDocFromServer, serverTimestamp, USE_EMULATOR } from './firebase.js';
import { LIFF_ID } from './liff-config.js';
import { pairFresh, PAIR_MS } from './pair-request.js';

const KEY = 'badminton.pairedLine';      // lineKey ที่เชื่อมแล้ว
const PENDING = 'badminton.pairRequest'; // { id, at } คำขอที่รอยืนยันใน LINE

const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const write = (key, value) => {
  try { if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value)); } catch { /* โหมดส่วนตัว */ }
};

/** เปิดจากไอคอนหน้าโฮมอยู่ไหม */
export const isHomeApp = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

/** lineKey ที่เชื่อมไว้ (เฉพาะแอปหน้าโฮม) */
export const pairedKey = () => (isHomeApp() ? read(KEY) : null);

/** คำขอที่ยังรออยู่ */
export const pairPending = () => { const p = read(PENDING); return pairFresh(p, Date.now()) ? p : null; };

/** เลิกใช้บัญชี LINE ที่เชื่อมไว้ในเครื่องนี้ */
export const unpair = () => write(KEY, null);

const listeners = new Set();
/** cb เมื่อเชื่อมสำเร็จ หรือคำขอหมดอายุ → คืนฟังก์ชันเลิกฟัง */
export function onPairChange(cb) { listeners.add(cb); return () => listeners.delete(cb); }
const emit = () => listeners.forEach((cb) => cb());

let stop = null;

/** รอผลของคำขอที่ค้างอยู่ (เรียกตอนเปิดแอปด้วย — ระหว่างไป LINE ระบบอาจปิดแอปนี้ไป) ต้อง sign in แล้ว */
export function resumePairing() {
  stop?.(); stop = null;
  const p = pairPending();
  if (!p || !isHomeApp()) return;
  const ref = doc(db, 'pairings', p.id);
  const take = (snap) => {
    if (!stop || !snap.exists()) return;
    stop(); stop = null;
    write(KEY, snap.data().lineKey);
    write(PENDING, null);
    deleteDoc(ref).catch((err) => console.warn('ลบคำขอเชื่อมไม่สำเร็จ:', err));
    emit();
  };
  const warn = (err) => console.warn('รอผลการเชื่อมไม่สำเร็จ:', err);
  const unsub = onSnapshot(ref, take, warn);
  // กลับมาจาก LINE → ถาม server ทันที ไม่รอ listener ต่อใหม่
  const onShow = () => { if (!document.hidden) getDocFromServer(ref).then(take, warn); };
  document.addEventListener('visibilitychange', onShow);
  const timer = setTimeout(() => { stop?.(); stop = null; write(PENDING, null); emit(); }, p.at + PAIR_MS - Date.now());
  stop = () => { unsub(); clearTimeout(timer); document.removeEventListener('visibilitychange', onShow); };
}

/**
 * เปิด LINE เพื่อยืนยัน — ต้องเรียกตรงจากการแตะ (ไม่มี await ก่อนเปลี่ยนหน้า ไม่งั้น iPhone ไม่เปิดแอป LINE)
 * @param {string} uid เครื่องนี้ (Firebase uid) — ฝั่ง LINE เพิ่มเป็นอีกเครื่องของชื่อเราให้เลย (ผูกเครื่องกับชื่อ)
 */
export function startPairing(uid) {
  const p = pairPending() ?? {
    id: [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''), at: Date.now(),
  };
  write(PENDING, p);
  resumePairing();
  emit();
  if (!USE_EMULATOR) location.href = `https://liff.line.me/${LIFF_ID}?pair=${p.id}${uid ? `&dev=${uid}` : ''}`;
}

/** ฝั่ง LINE: ส่งตัวตนให้แอปหน้าโฮมที่ขอมา */
export const confirmPairing = (id, lineKey) => setDoc(doc(db, 'pairings', id), { lineKey, at: serverTimestamp() });
