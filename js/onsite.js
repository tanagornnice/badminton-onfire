// เปลี่ยนสถานะหน้างาน: check-in / พัก / กลับมาเล่น / กลับแล้ว (ใช้ทั้งหน้าสมาชิกและหน้า admin)
// rules บังคับ: arrivedAt + gameOffset ตั้งได้ครั้งเดียวตอน check-in ครั้งแรก, waitSince = เวลา server
// at: admin ส่งเวลาเครื่องตอนออฟไลน์ได้ (stamp() ใน offline.js)
import { db, doc, updateDoc, serverTimestamp } from './firebase.js';
import { checkInOffset } from './queue-state.js';

const ref = (sid, id) => doc(db, 'sessions', sid, 'entries', id);

/** มาถึงสนาม: ครั้งแรก (signed) ตั้ง arrivedAt + gameOffset; กลับมาอีกครั้ง (left) แค่เข้าคิวใหม่ */
export function checkIn(sid, entry, entries, games, at = serverTimestamp()) {
  if (entry.status === 'signed' && entry.arrivedAt == null) {
    return updateDoc(ref(sid, entry.id), {
      status: 'arrived',
      arrivedAt: at,
      waitSince: at,
      gameOffset: checkInOffset(entries, games, entry.id),
    });
  }
  return updateDoc(ref(sid, entry.id), { status: 'arrived', waitSince: at });
}

/** พัก (ออกจากคิวชั่วคราว) */
export const rest = (sid, entry) => updateDoc(ref(sid, entry.id), { status: 'resting' });

/** กลับมาเล่นหลังพัก → ต่อท้ายคิวตามเวลาที่กลับมา */
export const resume = (sid, entry, at = serverTimestamp()) => updateDoc(ref(sid, entry.id), { status: 'arrived', waitSince: at });

/** กลับบ้านแล้ว (ยังนับเป็นคนที่มาเล่น — จำนวนเกมคงอยู่) */
export const leave = (sid, entry) => updateDoc(ref(sid, entry.id), { status: 'left' });

/** ข้อความสถานะหน้างานสั้น ๆ */
export const ONSITE_LABEL = { arrived: 'มาแล้ว', resting: 'พัก', left: 'กลับแล้ว' };
