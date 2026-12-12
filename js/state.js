// state กลางของแอป: user, สิทธิ์ admin, config ก๊วน (realtime ผ่าน onSnapshot)
import { db, onUser, doc, onSnapshot } from './firebase.js';

const state = {
  ready: false,       // มี user แล้ว และโหลดสิทธิ์ admin รอบแรกเสร็จ
  user: null,         // Firebase User (anon หรือ Google)
  isAdmin: false,
  adminRole: null,    // 'owner' | 'coadmin' | null
  config: null,       // config/app
  error: null,
};

const subscribers = new Set();

export const getState = () => state;

/** subscribe การเปลี่ยน state; เรียก fn ทันทีหนึ่งครั้ง; คืนค่าฟังก์ชันยกเลิก */
export function subscribe(fn) {
  subscribers.add(fn);
  fn(state);
  return () => subscribers.delete(fn);
}

function set(patch) {
  Object.assign(state, patch);
  for (const fn of subscribers) fn(state);
}

/**
 * เรียก start() ครั้งเดียวเมื่อมี user แล้ว (rules ต้อง signedIn ก่อนอ่านข้อมูล)
 * start คืนฟังก์ชัน cleanup ได้; คืนค่าฟังก์ชันยกเลิกทั้งหมด
 */
export function afterSignIn(start) {
  let cleanup = null;
  let started = false;
  let stop = null;
  stop = subscribe((s) => {
    if (started || !s.user) return;
    started = true;
    cleanup = start(s.user) || null;
    queueMicrotask(() => stop?.());
  });
  return () => { stop?.(); cleanup?.(); };
}

let stopAdmin = null;
let stopConfig = null;

export function startAppState() {
  onUser((user) => {
    stopAdmin?.();
    set({ user, isAdmin: false, adminRole: null, ready: false });

    // anon ไม่มีทางเป็น admin → ไม่ต้องอ่าน admins
    if (user.isAnonymous) {
      set({ ready: true });
    } else {
      stopAdmin = onSnapshot(
        doc(db, 'admins', user.uid),
        (snap) => set({ isAdmin: snap.exists(), adminRole: snap.data()?.role ?? null, ready: true }),
        (error) => set({ error, ready: true }),
      );
    }

    if (!stopConfig) {
      stopConfig = onSnapshot(
        doc(db, 'config', 'app'),
        (snap) => set({ config: snap.data() ?? null }),
        (error) => set({ error }),
      );
    }
  }, (error) => set({ error }));
}
