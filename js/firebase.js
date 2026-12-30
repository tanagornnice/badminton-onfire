// Firebase init + auth (anon แบบเงียบ / Google สำหรับ admin)
// SDK โหลดจาก CDN — เวอร์ชันตรวจจาก firebase.google.com/docs/web/alt-setup (2026-12-12)
// ไฟล์อื่นให้ import ฟังก์ชัน Firestore ผ่านไฟล์นี้ เพื่อให้ URL/เวอร์ชันอยู่ที่เดียว
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app-check.js';
import { APP_CHECK_SITE_KEY } from './app-check-config.js';
import { limitWait } from './app-check-wait.js';
import {
  getAuth, connectAuthEmulator, onAuthStateChanged, signInAnonymously,
  GoogleAuthProvider, signInWithPopup, signOut,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
  getFirestore, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

export * from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

// localhost → emulator เสมอ (ใส่ ?prod ใน URL เพื่อทดสอบกับ project จริงจาก localhost)
export const USE_EMULATOR =
  ['localhost', '127.0.0.1'].includes(location.hostname) &&
  !new URLSearchParams(location.search).has('prod');

const EMULATOR_CONFIG = {
  apiKey: 'demo-key',
  authDomain: 'demo-badminton.firebaseapp.com',
  projectId: 'demo-badminton',
  appId: 'demo-app',
};

const config = USE_EMULATOR ? EMULATOR_CONFIG : firebaseConfig;
if (!config) {
  throw new Error('ยังไม่ได้ใส่ Firebase config ใน js/firebase-config.js');
}

export const app = initializeApp(config);
// App Check: แนบหลักฐานว่าเป็นหน้าเว็บของเราไปกับทุกคำขอ (บังคับหรือไม่ ตั้งที่ Firebase Console)
// ต้องเริ่มก่อน auth/firestore; ไม่ใช้กับ emulator; เริ่มไม่สำเร็จ (เช่น โหลด reCAPTCHA ไม่ได้) → แอปยังเปิดได้
if (!USE_EMULATOR && APP_CHECK_SITE_KEY) {
  try {
    const provider = new ReCaptchaEnterpriseProvider(APP_CHECK_SITE_KEY);
    provider.getToken = limitWait(provider.getToken.bind(provider));   // SDK ล็อกเวอร์ชัน 13.4.0 — เปลี่ยนเวอร์ชันต้องเช็คบรรทัดนี้
    initializeAppCheck(app, { provider, isTokenAutoRefreshEnabled: true });
  } catch (err) {
    console.warn('เริ่ม App Check ไม่สำเร็จ:', err);
  }
}
export const auth = getAuth(app);
/** Firebase AI Logic — โหลดเฉพาะตอนแอดมินสร้างเสียงเรียก (js/voice-ai.js) */
export const loadAI = () => import('https://www.gstatic.com/firebasejs/13.4.0/firebase-ai.js');
// Week 3 Q8: เก็บข้อมูล Firestore ไว้ในเครื่อง (IndexedDB) → เปิดแอปตอนเน็ตหลุดยังเห็นข้อมูลล่าสุด
// หลายแท็บใช้ cache ร่วมกันได้; ถ้าตั้งไม่ได้ (เช่น browser ไม่รองรับ) → ใช้แบบปกติ (memory)
function createDb() {
  try {
    return initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  } catch (err) {
    console.warn('เปิด offline cache ไม่สำเร็จ ใช้แบบปกติแทน:', err);
    return getFirestore(app);
  }
}
export const db = createDb();

if (USE_EMULATOR) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

/**
 * แจ้งทุกครั้งที่ user เปลี่ยน; ถ้าไม่มี user → sign in แบบ anonymous ให้อัตโนมัติ (เงียบ)
 * callback จะถูกเรียกเฉพาะเมื่อมี user แล้วเท่านั้น
 */
export function onUser(callback, onError) {
  return onAuthStateChanged(auth, (user) => {
    if (user) {
      callback(user);
    } else {
      signInAnonymously(auth).catch((err) => onError?.(err));
    }
  });
}

/** admin เข้าสู่ระบบด้วย Google (แทนที่ session anonymous) */
export function signInAdmin() {
  return signInWithPopup(auth, new GoogleAuthProvider());
}

/** ออกจากระบบ admin → กลับเป็น anonymous อัตโนมัติผ่าน onUser */
export function signOutAdmin() {
  return signOut(auth);
}
