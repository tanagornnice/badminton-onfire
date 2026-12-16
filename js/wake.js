// จอไม่ดับเองระหว่างเปิดหน้าจัดคิว / คิวสด (Screen Wake Lock)
// เบราว์เซอร์คืนล็อกเองเมื่อสลับแอปหรือปิดจอ → กลับมาแล้วต้องขอใหม่

/** @returns {{supported:boolean, want:(on:boolean)=>Promise<void>, stop:()=>void}} */
export function createWake({ nav = globalThis.navigator, doc = globalThis.document } = {}) {
  const supported = Boolean(nav?.wakeLock);
  let wanted = false;
  let lock = null;
  let asking = false;

  async function sync() {
    if (!supported || asking) return;
    if (!wanted) { const old = lock; lock = null; await old?.release().catch(() => {}); return; }
    if ((lock && !lock.released) || doc.hidden) return;
    asking = true;
    // ขอไม่ได้ (เช่น โหมดประหยัดแบต) → จอดับตามปกติ ไม่ต้องแจ้ง; ลองใหม่ครั้งหน้าที่กลับมาเปิดจอ
    try { lock = await nav.wakeLock.request('screen'); } catch { lock = null; }
    asking = false;
    if (!wanted) await sync();   // ออกจากหน้าไปแล้วระหว่างรอ
  }
  const onShow = () => { sync(); };
  if (supported) doc.addEventListener('visibilitychange', onShow);

  return {
    supported,
    want(on) { if (on === wanted) return Promise.resolve(); wanted = on; return sync(); },
    stop() { if (supported) doc.removeEventListener('visibilitychange', onShow); wanted = false; sync(); },
  };
}

const KEY = 'badminton.keepAwake';
/** สวิตช์ "เปิดจอค้างไว้" ในหน้าคิวสด — จำต่อเครื่อง, ปกติปิด */
export const keepAwake = {
  get() { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } },
  set(on) { try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* ไม่เป็นไร */ } },
};
