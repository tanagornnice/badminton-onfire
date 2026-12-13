// ปุ่ม "ส่งเข้า LINE" (phase 2 ข้อ 3 — แทน OA bot, ไม่มี server)
//  - เปิดในแอป LINE + login + เปิด shareTargetPicker ใน LIFF app แล้ว → เลือกแชท/กลุ่ม ส่งในชื่อคนกด
//  - กรณีอื่น (browser, emulator, ไม่มี LIFF ID, picker error) → หน้าแชร์ของ LINE (line.me/R/share)
//  - ไม่สั่ง login (เปิดใน browser ต้องไม่ถูกพาไปหน้า login LINE)
//  liff.js โหลดแบบ dynamic import เพื่อให้ไฟล์นี้ test ใน node ได้ (liff.js ดึง firebase จาก CDN)

/** URL หน้าแชร์ข้อความของ LINE */
export function lineShareUrl(text) {
  return 'https://line.me/R/share?text=' + encodeURIComponent(text);
}

/** @returns {'picker'|'url'} */
export function shareMode({ liff }) {
  if (liff && liff.isInClient() && liff.isLoggedIn() && liff.isApiAvailable('shareTargetPicker')) return 'picker';
  return 'url';
}

async function defaultGetLiff() {
  const { readyLiff } = await import('./liff.js');
  return readyLiff();
}

/**
 * เปิดแท็บใหม่ ถ้าโดน popup blocker → เปลี่ยนหน้าแทน
 * (ห้ามใช้ feature 'noopener' — window.open จะคืน null เสมอ ทำให้หน้าแอปถูกเปลี่ยนทุกครั้ง)
 */
export function openInNewTab(url, env = globalThis) {
  const w = env.open(url, '_blank');
  if (w) w.opener = null;
  else env.location.href = url;
}

/** เปิดอยู่ในแอป LINE (in-app browser / LIFF) ไหม — นอกนั้นใช้หน้าแชร์อย่างเดียว */
function defaultIsLineApp() {
  return /\bLine\//i.test(navigator.userAgent);
}

/**
 * ส่งข้อความเข้า LINE
 * @returns {Promise<'sent'|'cancelled'|'url'|'fallback'>} fallback = picker error แล้วเปิดหน้าแชร์แทน
 */
export async function shareToLine(text, { isLineApp = defaultIsLineApp, getLiff = defaultGetLiff, openUrl = openInNewTab } = {}) {
  // นอกแอป LINE: เปิดหน้าแชร์ทันที (ก่อน await) — ยังอยู่ใน user gesture ไม่โดน popup blocker
  if (!isLineApp()) {
    openUrl(lineShareUrl(text));
    return 'url';
  }
  let liff = null;
  try {
    liff = await getLiff();
  } catch (err) {
    console.error(err);   // เริ่ม LIFF ไม่ได้ (ในแอป LINE) → ใช้หน้าแชร์แทนเงียบ ๆ
  }
  if (shareMode({ liff }) === 'picker') {
    try {
      const res = await liff.shareTargetPicker([{ type: 'text', text }], { isMultiple: true });
      return res ? 'sent' : 'cancelled';
    } catch (err) {
      console.error(err);
      openUrl(lineShareUrl(text));
      return 'fallback';
    }
  }
  openUrl(lineShareUrl(text));
  return 'url';
}
