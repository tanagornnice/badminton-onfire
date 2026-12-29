// จำในเครื่องว่าเคยเห็นตัวเองเป็นสำรองของรอบไหน → พอได้ที่ แถบส้มบอกว่า "เลื่อนจากสำรอง" จนกว่าจะมาถึงสนาม
import { splitRoster } from './roster.js';

const KEY = 'badminton.waited';
const KEEP = 10;   // เก็บเฉพาะรอบล่าสุด

/**
 * เรียกทุกครั้งที่รายชื่อเปลี่ยน → true = ได้ที่แล้วโดยเลื่อนจากสำรอง
 * @param {{sid:string, id:string, entries:Array, capacity:number}} p  id = สมาชิกของเครื่องนี้
 */
export function noteWait({ sid, id, entries, capacity }, store = null) {
  const me = `${sid}/${id}`;
  let list = [];
  try {
    store ??= localStorage;   // บางเบราว์เซอร์แค่แตะก็ error
    const saved = JSON.parse(store.getItem(KEY));
    if (Array.isArray(saved)) list = saved;
  } catch { /* อ่านไม่ได้ = ไม่เคยเห็น */ }
  const save = (next) => { try { store.setItem(KEY, JSON.stringify(next)); } catch { /* จำไม่ได้ ไม่เป็นไร */ } };
  const known = list.includes(me);
  const status = entries.find((e) => e.id === id)?.status;   // ไม่เจอ = รายชื่ออาจยังมาไม่ครบ → ยังไม่ลืม
  if (status !== 'signed') {
    if (known && status) save(list.filter((x) => x !== me));   // ยกเลิก หรือมาถึงสนามแล้ว
    return false;
  }
  if (!splitRoster(entries, capacity).waitlist.some((e) => e.id === id)) return known;
  if (!known) save([...list, me].slice(-KEEP));
  return false;
}
