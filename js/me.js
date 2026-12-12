// จำว่า "ฉันคือสมาชิกคนไหน" ไว้ในเครื่อง (localStorage) — ไม่ใช่การยืนยันตัวตน (spec: ลงชื่อแทนกันได้ ยอมรับ)
// หลายก๊วน: จำแยกต่อก๊วน (สมาชิกแต่ละก๊วนเป็นคนละ doc)
import { MAIN, memberKey } from './groups.js';

export function getMyMemberId(gid = MAIN) {
  try { return localStorage.getItem(memberKey(gid)); } catch { return null; }
}

export function setMyMemberId(id, gid = MAIN) {
  try {
    if (id) localStorage.setItem(memberKey(gid), id);
    else localStorage.removeItem(memberKey(gid));
  } catch { /* private mode: ใช้ได้เฉพาะหน้านี้ */ }
}
