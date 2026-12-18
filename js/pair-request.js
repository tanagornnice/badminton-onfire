// เชื่อมแอปหน้าโฮมกับ LINE — ส่วนที่ไม่แตะ SDK / Firebase (ทดสอบใน Node ได้)
// ทำไมต้องมี: iPhone เก็บข้อมูลของแอปหน้าโฮมแยกจากเบราว์เซอร์ แต่ LINE ส่งผล login กลับไปที่เบราว์เซอร์ → แอปหน้าโฮม login เองไม่ได้
export const PAIR_MS = 10 * 60_000;   // ต้องตรงกับ pairings ใน firestore.rules

const PAIR_ID = /^[0-9a-f]{32}$/;
export const isPairId = (id) => typeof id === 'string' && PAIR_ID.test(id);

/**
 * รหัสคำขอจาก URL ของหน้ายืนยัน: ?pair=… หรือ ?liff.state=%3Fpair%3D… (LINE ห่อมาตอนเปิดครั้งแรก ก่อน liff.init)
 * @returns {string|null}
 */
export function pairIdFrom(search) {
  const q = new URLSearchParams(search);
  const state = (q.get('liff.state') ?? '').split('#')[0];
  const id = q.get('pair') ?? new URLSearchParams(state.split('?')[1] ?? '').get('pair');
  return isPairId(id) ? id : null;
}

/** uid ของแอปหน้าโฮมที่ขอ (&dev=…) — ยืนยันแล้วให้แอปหน้าโฮมเป็นอีกเครื่องของชื่อเรา; null = ไม่มี/ผิดรูปแบบ */
export function pairDevFrom(search) {
  const q = new URLSearchParams(search);
  const state = (q.get('liff.state') ?? '').split('#')[0];
  const dev = q.get('dev') ?? new URLSearchParams(state.split('?')[1] ?? '').get('dev');
  return typeof dev === 'string' && /^[A-Za-z0-9]{10,64}$/.test(dev) ? dev : null;
}

/** คำขอที่จำไว้ในเครื่องยังใช้ได้ไหม */
export const pairFresh = (p, now) => isPairId(p?.id) && now >= p.at && now - p.at < PAIR_MS;
