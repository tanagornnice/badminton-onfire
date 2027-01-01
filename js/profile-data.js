// อ่าน / บันทึก / ล้างโปรไฟล์สมาชิก (members/{id}.profile + memberPhotos/{id})
// คนเดียวอยู่หลายก๊วน = หลายชื่อ: เขียนทุกชื่อใน batch เดียว (ใครถูกเขียนบ้าง: savePlan ใน js/person.js)
import {
  db, doc, collection, query, where, getDoc, getDocs, onSnapshot, writeBatch, deleteField, serverTimestamp,
} from './firebase.js';
import { photoWrites } from './person.js';

const memberRef = (mid) => doc(db, 'members', mid);
const photoRef = (mid) => doc(db, 'memberPhotos', mid);

/** ฟังสมาชิกคนเดียว: cb(member | null) */
export function watchMember(mid, cb, onError) {
  return onSnapshot(memberRef(mid), (snap) => cb(snap.exists() ? { id: snap.id, ...snap.data() } : null), onError);
}

const ofLine = (lineKey) => query(collection(db, 'members'), where('lineKey', '==', lineKey));
const list = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

/** ฟังทุกชื่อของ LINE นี้ (ทุกก๊วน): cb(members[]) */
export const watchLine = (lineKey, cb, onError) => onSnapshot(ofLine(lineKey), (snap) => cb(list(snap)), onError);

const largeOf = async (mid) => (await getDoc(photoRef(mid))).data()?.data ?? null;

/**
 * รูปใหญ่ (data URL) หรือ null ถ้าไม่มี
 * ชื่อที่แอดมินเพิ่มจากก๊วนอื่นมีแค่รูปเล็ก (rules: รูปใหญ่เขียนได้เฉพาะเจ้าของ) → อ่านจากชื่อในก๊วนอื่นที่ใช้รูปเดียวกัน
 */
export async function loadLargePhoto(member) {
  const own = await largeOf(member.id);
  const thumb = member.profile?.photo;
  if (own || !thumb || !member.lineKey) return own;
  for (const twin of list(await getDocs(ofLine(member.lineKey)))) {
    const large = twin.id !== member.id && twin.profile?.photo === thumb ? await largeOf(twin.id) : null;
    if (large) return large;
  }
  return null;
}

/**
 * @param {object[]} targets ชื่อที่จะเขียน (คนเดียวกันทุกก๊วน)
 * @param {object} source ชื่อต้นทาง — ไม่เปลี่ยนรูป (keep) = ใช้รูปของชื่อนี้ทุกก๊วน
 * @param {{ bio: string, hand: string, spot: string }} info
 * @param {{ keep: true } | { set: { thumb: string, large: string } } | { remove: true }} photo
 */
export async function saveProfile(targets, source, { bio, hand, spot }, photo) {
  const writes = photoWrites(targets, source, photo);
  const copied = writes.includes('copy') ? await loadLargePhoto(source) : null;
  const large = photo.set?.large ?? copied;
  const thumb = photo.set ? photo.set.thumb : photo.remove ? null : source.profile?.photo ?? null;
  const updatedAt = serverTimestamp();
  const batch = writeBatch(db);
  targets.forEach(({ id }, i) => {
    batch.update(memberRef(id), { profile: { photo: thumb, bio, hand, spot, updatedAt } });
    if (!writes[i]) return;
    if (writes[i] === 'drop' || !large) batch.delete(photoRef(id));   // ไม่มีรูปใหญ่ให้คัดลอก → รูปใหญ่เก่าต้องไม่ค้าง
    else batch.set(photoRef(id), { data: large, updatedAt });
  });
  return batch.commit();
}

const updateAll = (ids, change) => {
  const batch = writeBatch(db);
  for (const id of ids) change(batch, id);
  return batch.commit();
};

/** ตัวในสนาม (ค่าจาก FIGURES ใน js/figure.js) */
export const saveFigure = (ids, figure) => updateAll(ids, (b, id) => b.update(memberRef(id), { figure }));

/** admin: ลบรูปและข้อมูลที่สมาชิกใส่ไว้ทั้งหมด */
export const clearProfile = (ids) => updateAll(ids, (b, id) => {
  b.delete(photoRef(id));
  b.update(memberRef(id), { profile: deleteField() });
});
