// สถานะออฟไลน์ + รายการที่รอส่ง (ไม่มี Firebase import — ทดสอบใน Node ได้; ต่อกับ Firestore ใน js/offline.js)
// Firestore เก็บสิ่งที่เขียนลงเครื่องทันทีและส่งให้เองเมื่อมีเน็ต แต่ promise ของการเขียนจะไม่จบจนกว่า server ตอบ
//   → หน้าจอห้าม await ตรง ๆ ตอนเน็ตหลุด ใช้ send() แทน

export const WAIT_MS = 4000;

/**
 * @param {{online?: () => boolean, waitMs?: number, saved?: number, save?: (n:number)=>void}} [opts]
 *   saved = จำนวนที่ค้างจากก่อนปิดแอป
 */
export function createOutbox({ online = () => true, waitMs = WAIT_MS, saved = 0, save = () => {} } = {}) {
  const waiting = new Set();     // ที่ปล่อยให้ส่งเบื้องหลังแล้ว
  const listeners = new Set();
  let leftover = saved;
  let onFail = () => {};

  const count = () => waiting.size + leftover;
  // รายการรอส่งที่ยังไม่จบ = server ยังไม่ตอบ → ถือว่าออฟไลน์ แม้เครื่องบอกว่าต่อ Wi-Fi อยู่
  const offline = () => !online() || waiting.size > 0;
  const changed = () => { save(count()); for (const fn of listeners) fn(); };

  /** ปล่อยให้ส่งเบื้องหลัง: นับเป็น "รอส่ง" จนกว่า server ตอบ */
  function later(promise) {
    waiting.add(promise);
    changed();
    promise.then(() => null, (err) => err).then((err) => {
      waiting.delete(promise);
      changed();
      if (err) onFail(err);
    });
  }

  /**
   * รอผลการเขียน แต่ไม่ค้าง: คืน 'sent' ถ้า server ตอบทัน, 'queued' ถ้าออฟไลน์/ช้า; throw ถ้า server ไม่รับ
   */
  async function send(promise) {
    if (offline()) { later(promise); return 'queued'; }
    let timer;
    const slow = new Promise((resolve) => { timer = setTimeout(resolve, waitMs, 'queued'); });
    try {
      const result = await Promise.race([promise.then(() => 'sent'), slow]);
      if (result === 'queued') later(promise);
      return result;
    } finally { clearTimeout(timer); }
  }

  return {
    offline, count, later, send,
    /** ของที่ค้างจากก่อนปิดแอปส่งครบแล้ว */
    clearLeftover() { if (leftover) { leftover = 0; changed(); } },
    hasLeftover: () => leftover > 0,
    notify: changed,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    onFail(fn) { onFail = fn; },
  };
}

const KEY = 'badminton.outbox';
const read = () => { try { return Math.max(0, Number(localStorage.getItem(KEY)) || 0); } catch { return 0; } };

/** ตัวเดียวทั้งแอป */
export const outbox = createOutbox({
  online: () => globalThis.navigator?.onLine !== false,
  saved: read(),
  save: (n) => { try { if (n) localStorage.setItem(KEY, String(n)); else localStorage.removeItem(KEY); } catch { /* ไม่เป็นไร */ } },
});

export const NEED_NET = 'ต้องใช้อินเทอร์เน็ต — ลองใหม่เมื่อต่อเน็ตได้';

/** ข้อความบนป้าย; null = ไม่ต้องแสดง */
export function netLabel(offline, n) {
  if (offline) return n ? `ออฟไลน์ · รอส่ง ${n} รายการ` : 'ออฟไลน์ · แสดงข้อมูลล่าสุดในเครื่อง';
  return n ? `กำลังส่ง ${n} รายการที่ค้าง…` : null;
}
