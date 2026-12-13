// LINE LIFF (phase 2 ข้อ 1, แบบ A ไม่มี server) — รู้ว่าใครเปิดแอปจากบัญชี LINE
//  - LIFF_ID ว่าง → ไม่ใช้ LIFF (แอปทำงานแบบเดิม)
//  - ยังไม่ login (เปิดใน Chrome/Safari) → พาไป login LINE ก่อน (Q1)
//  - ใช้กับ emulator: ?liffmock=U<hex 32 ตัว> จำลองว่าเป็นคนนั้น (ไม่โหลด SDK จริง)
//    emulator ไม่ใช้ LIFF จริงเลย (localhost ไม่ตรงกับ Endpoint URL ของ LIFF app) — ไม่จำลอง = เลือกชื่อแบบเดิม
import { USE_EMULATOR } from './firebase.js';
import { LIFF_ID } from './liff-config.js';
import { lineKeyOf, mockUserIdFrom } from './line-key.js';

const SDK_URL = 'https://static.line-scdn.net/liff/edge/2/sdk.js';
const MOCK_KEY = 'badminton.liffMock';

/** userId ที่จำลองอยู่ (เฉพาะ emulator) */
function mockUserId() {
  if (!USE_EMULATOR) return null;
  try {
    const fromUrl = mockUserIdFrom(location.search);
    if (fromUrl === null) sessionStorage.removeItem(MOCK_KEY);
    else if (fromUrl) sessionStorage.setItem(MOCK_KEY, fromUrl);
    return sessionStorage.getItem(MOCK_KEY);
  } catch { return null; }
}

/** แอปนี้ใช้ LIFF ไหม (มี LIFF ID หรือกำลังจำลอง) */
export function liffEnabled() {
  if (USE_EMULATOR) return Boolean(mockUserId());
  return Boolean(LIFF_ID);
}

function loadSdk() {
  if (window.liff) return Promise.resolve(window.liff);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SDK_URL;
    s.onload = () => (window.liff ? resolve(window.liff) : reject(new Error('โหลด LINE SDK ไม่สำเร็จ')));
    s.onerror = () => reject(new Error('โหลด LINE SDK ไม่สำเร็จ (เช็คอินเทอร์เน็ต)'));
    document.head.append(s);
  });
}

let ready = null;

/**
 * โหลด SDK + liff.init ครั้งเดียวทั้งแอป (ใช้ร่วมกันระหว่าง login กับปุ่มส่งเข้า LINE) — ไม่สั่ง login
 * @returns {Promise<object|null>} window.liff ที่ init แล้ว, null = ไม่ใช้ LIFF (emulator / ไม่มี LIFF ID)
 */
export function readyLiff() {
  if (USE_EMULATOR || !LIFF_ID) return Promise.resolve(null);
  if (!ready) {
    ready = loadSdk()
      .then(async (liff) => { await liff.init({ liffId: LIFF_ID }); return liff; })
      .catch((err) => { ready = null; throw err; });
  }
  return ready;
}

let pending = null;

/**
 * เริ่ม LIFF แล้วคืนตัวตน (เรียกซ้ำได้ — ทำครั้งเดียว)
 * @returns {Promise<{ lineKey: string, inClient: boolean, mock: boolean } | { redirecting: true } | null>}
 *   null = ไม่ใช้ LIFF, redirecting = กำลังพาไป login LINE (หน้าจะเปลี่ยน)
 * @throws Error ถ้าเริ่ม LIFF ไม่สำเร็จ
 */
export function initLiff() {
  if (!pending) pending = start().catch((err) => { pending = null; throw err; });
  return pending;
}

async function start() {
  const mock = mockUserId();
  if (mock) return { lineKey: await lineKeyOf(mock), inClient: false, mock: true };
  if (USE_EMULATOR || !LIFF_ID) return null;

  const liff = await readyLiff();
  if (!liff.isLoggedIn()) {
    liff.login({ redirectUri: location.href });
    return { redirecting: true };
  }
  // userId จาก ID token (scope openid) — ไม่ต้องยิง API เพิ่ม; ถ้าไม่มีค่อยใช้ getProfile (scope profile)
  const userId = liff.getDecodedIDToken()?.sub || (await liff.getProfile()).userId;
  return { lineKey: await lineKeyOf(userId), inClient: liff.isInClient(), mock: false };
}
