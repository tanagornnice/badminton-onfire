// ต่อ outbox เข้ากับ Firestore: เวลาที่ใช้เขียน + ของที่ค้างจากก่อนปิดแอป + ป้ายบนจอ
import { db, Timestamp, serverTimestamp, waitForPendingWrites } from './firebase.js';
import { afterSignIn } from './state.js';
import { toast } from './dom.js';
import { outbox, netLabel } from './outbox.js';

/**
 * เวลาที่ admin เขียน: มีเน็ต = เวลา server, ออฟไลน์ = เวลาเครื่อง (ไม่งั้นทุกเกมจะได้เวลาตอนเน็ตกลับ)
 * ใช้ได้เฉพาะ admin — rules บังคับสมาชิกให้ใช้เวลา server
 */
export const stamp = () => (outbox.offline() ? Timestamp.now() : serverTimestamp());

export function startOffline(badge) {
  const draw = () => {
    const text = netLabel(outbox.offline(), outbox.count());
    badge.hidden = !text;
    if (badge.textContent !== (text ?? '')) badge.textContent = text ?? '';
  };
  outbox.onChange(draw);
  outbox.onFail((err) => {
    console.error(err);
    toast(`มีรายการที่ส่งไม่ผ่าน ข้อมูลถูกแก้จากเครื่องอื่นแล้ว — ตรวจคิวอีกครั้ง (${err?.code || err?.message || err})`, 'error');
  });
  window.addEventListener('online', outbox.notify);
  window.addEventListener('offline', outbox.notify);
  draw();

  afterSignIn(() => {
    if (outbox.hasLeftover()) waitForPendingWrites(db).then(outbox.clearLeftover, () => {});
  });
  // แอปที่ติดตั้งบนหน้าจอโฮม: ขอให้เบราว์เซอร์ไม่ลบข้อมูลที่เก็บในเครื่องเอง
  if (matchMedia('(display-mode: standalone)').matches) navigator.storage?.persist?.().catch(() => {});
}
