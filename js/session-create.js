// เปิดรอบ (Firestore) — ใช้ทั้งฟอร์มเปิดรอบใหม่และปุ่มเปิดรอบซ้ำ
import { db, collection, addDoc, getDocs, query, orderBy, limit, serverTimestamp } from './firebase.js';
import { inGroup } from './groups.js';
import { newCourts } from './courts.js';

/** รอบล่าสุดของก๊วน (เปิดและปิดแล้ว) — กรองก๊วนฝั่งเครื่อง (รอบเดิมไม่มี groupId) */
export async function recentSessions(gid) {
  const snap = await getDocs(query(collection(db, 'sessions'), orderBy('createdAt', 'desc'), limit(60)));
  return snap.docs.map((d) => ({ ...d.data(), id: d.id })).filter(inGroup(gid));
}

/** @param {{date, startTime, endTime, venue, courts:number|string, courtNames?:string[], capacity:number|string, queueMode?:string, pairStyle?:string}} form  ผ่าน validate แล้ว */
export function createSession(gid, form, uid) {
  return addDoc(collection(db, 'sessions'), {
    groupId: gid,
    date: form.date,
    startTime: form.startTime,
    endTime: form.endTime,
    venue: form.venue.trim(),
    capacity: Number(form.capacity),
    courts: newCourts(form.courts, form.courtNames),
    ...(form.queueMode === 'teams' ? { queueMode: 'teams' } : {}),
    ...(form.pairStyle === 'near' ? { pairStyle: 'near' } : {}),
    status: 'open',
    courtFee: null,
    shuttleCount: null,
    shuttlePrice: null,
    perHead: null,
    createdBy: uid,
    createdAt: serverTimestamp(),
  });
}
