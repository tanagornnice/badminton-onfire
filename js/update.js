// เวอร์ชันของแอป + รู้ว่ามีชุดใหม่พร้อมใช้ (ไม่มี Firebase import — ทดสอบใน Node ได้)
// ไม่โหลดหน้าใหม่ให้เอง: ผู้ใช้อาจกำลังใส่สกอร์หรือพิมพ์อยู่

export const CHECK_EVERY_MS = 60 * 60 * 1000;

/** เลขเวอร์ชันอยู่ที่ index.html ที่เดียว (npm run stamp ตั้งใน sw.js ให้ตรงกัน) */
export const appVersion = () => document.querySelector('meta[name="app-version"]')?.content ?? '-';

/**
 * @param {{ sw: ServiceWorkerContainer, doc: Document, now?: () => number, onReady: () => void }} p
 * onReady = ชุดใหม่ติดตั้งเสร็จแล้ว โหลดหน้าใหม่เมื่อไรได้ของใหม่เมื่อนั้น
 * @returns {{ use: (reg: ServiceWorkerRegistration) => void }}
 */
export function watchUpdate({ sw, doc, now = Date.now, onReady }) {
  let had = Boolean(sw.controller);   // ยังไม่มี = เปิดแอปครั้งแรกในเครื่องนี้ ไม่ใช่ของใหม่
  let last = now();
  let reg = null;
  sw.addEventListener('controllerchange', () => { if (had) onReady(); had = true; });
  // แอปหน้าโฮมถูกพักไว้เป็นวัน ๆ โดยไม่โหลดหน้าใหม่ → เบราว์เซอร์ไม่ถามหาของใหม่ให้
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden || !reg || now() - last < CHECK_EVERY_MS) return;
    last = now();
    reg.update().catch(() => {});
  });
  return { use(r) { reg = r; } };
}
