// state กลางของแอป: user, สิทธิ์ admin, ก๊วนทั้งหมด + ก๊วนปัจจุบัน (realtime ผ่าน onSnapshot)
import { db, onUser, doc, collection, onSnapshot } from './firebase.js';
import { MAIN, adminGroupsOf, mergeGroups } from './groups.js';

const LAST_GROUP_KEY = 'badminton.lastGroup';
const readLastGroup = () => { try { return localStorage.getItem(LAST_GROUP_KEY) || MAIN; } catch { return MAIN; } };

const state = {
  ready: false,       // มี user แล้ว และโหลดสิทธิ์ admin รอบแรกเสร็จ
  user: null,         // Firebase User (anon หรือ Google)
  isAdmin: false,
  adminRole: null,    // 'owner' | 'coadmin' | null
  adminGroups: [],    // ก๊วนที่ดูแล; null = ทุกก๊วน (owner)
  groups: null,       // [{ id, groupName, promptpayPhone, defaultCapacity }] — ก๊วนแรกก่อน; null = กำลังโหลด
  groupId: readLastGroup(), // ก๊วนปัจจุบัน (ตามหน้าที่เปิด)
  config: null,       // ตั้งค่าของก๊วนปัจจุบัน (ก๊วนแรก = config/app, อื่น ๆ = groups/{gid})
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
let stopGroups = null;
let mainConfig = null;
let otherGroups = [];
let mainLoaded = false;
let othersLoaded = false;

function refreshGroups() {
  if (!mainLoaded || !othersLoaded) return;
  const groups = mergeGroups(mainConfig, otherGroups);
  set({ groups, config: groups.find((g) => g.id === state.groupId) ?? null });
}

/** เครื่องนี้เคยเข้าก๊วนไหนมาก่อนหรือยัง (ยังไม่เคย + มีหลายก๊วน → หน้าแรกให้เลือกก๊วน) */
export function hasChosenGroup() {
  try { return localStorage.getItem(LAST_GROUP_KEY) != null; } catch { return false; }
}

/** ตั้งก๊วนปัจจุบัน (หน้าในรอบ / หน้าก๊วน เรียกเมื่อรู้ก๊วน) — จำไว้เป็นก๊วนล่าสุดด้วย */
export function setCurrentGroup(gid) {
  if (!gid) return;
  try { localStorage.setItem(LAST_GROUP_KEY, gid); } catch { /* ไม่เป็นไร */ }
  if (gid === state.groupId && (state.config || !state.groups)) return;
  set({ groupId: gid, config: state.groups?.find((g) => g.id === gid) ?? null });
}

export function startAppState() {
  onUser((user) => {
    stopAdmin?.();
    set({ user, isAdmin: false, adminRole: null, adminGroups: [], ready: false });

    // anon ไม่มีทางเป็น admin → ไม่ต้องอ่าน admins
    if (user.isAnonymous) {
      set({ ready: true });
    } else {
      stopAdmin = onSnapshot(
        doc(db, 'admins', user.uid),
        (snap) => set({
          isAdmin: snap.exists(), adminRole: snap.data()?.role ?? null, adminGroups: adminGroupsOf(snap.data()), ready: true,
        }),
        (error) => set({ error, ready: true }),
      );
    }

    if (!stopConfig) {
      stopConfig = onSnapshot(
        doc(db, 'config', 'app'),
        (snap) => { mainConfig = snap.data() ?? null; mainLoaded = true; refreshGroups(); },
        (error) => set({ error }),
      );
      stopGroups = onSnapshot(
        collection(db, 'groups'),
        (snap) => { otherGroups = snap.docs.map((d) => ({ ...d.data(), id: d.id })); othersLoaded = true; refreshGroups(); },
        (error) => { othersLoaded = true; refreshGroups(); set({ error }); },
      );
    }
  }, (error) => set({ error }));
}
