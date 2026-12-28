// อ่าน / บันทึก / ล้างโปรไฟล์สมาชิก (members/{id}.profile + memberPhotos/{id})
import { db, doc, getDoc, updateDoc, onSnapshot, writeBatch, deleteField, serverTimestamp } from './firebase.js';

const memberRef = (mid) => doc(db, 'members', mid);
const photoRef = (mid) => doc(db, 'memberPhotos', mid);

/** ฟังสมาชิกคนเดียว: cb(member | null) */
export function watchMember(mid, cb, onError) {
  return onSnapshot(memberRef(mid), (snap) => cb(snap.exists() ? { id: snap.id, ...snap.data() } : null), onError);
}

/** รูปใหญ่ (data URL) หรือ null ถ้าไม่มี */
export async function loadLargePhoto(mid) {
  return (await getDoc(photoRef(mid))).data()?.data ?? null;
}

/**
 * @param {{ bio: string, hand: string, spot: string }} info
 * @param {{ keep: string|null } | { set: { thumb: string, large: string } } | { remove: true }} photo keep = รูปเล็กเดิม
 */
export function saveProfile(mid, { bio, hand, spot }, photo) {
  const updatedAt = serverTimestamp();
  const thumb = photo.set ? photo.set.thumb : photo.remove ? null : photo.keep;
  const batch = writeBatch(db);
  batch.update(memberRef(mid), { profile: { photo: thumb, bio, hand, spot, updatedAt } });
  if (photo.set) batch.set(photoRef(mid), { data: photo.set.large, updatedAt });
  if (photo.remove) batch.delete(photoRef(mid));
  return batch.commit();
}

/** ตัวในสนาม (ค่าจาก FIGURES ใน js/figure.js) */
export const saveFigure = (mid, figure) => updateDoc(memberRef(mid), { figure });

/** admin: ลบรูปและข้อมูลที่สมาชิกใส่ไว้ทั้งหมด */
export function clearProfile(mid) {
  const batch = writeBatch(db);
  batch.delete(photoRef(mid));
  batch.update(memberRef(mid), { profile: deleteField() });
  return batch.commit();
}
