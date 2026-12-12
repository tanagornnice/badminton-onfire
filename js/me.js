// จำว่า "ฉันคือสมาชิกคนไหน" ไว้ในเครื่อง (localStorage) — ไม่ใช่การยืนยันตัวตน (spec: ลงชื่อแทนกันได้ ยอมรับ)
const KEY = 'badminton.memberId';

export function getMyMemberId() {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

export function setMyMemberId(id) {
  try {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
  } catch { /* private mode: ใช้ได้เฉพาะหน้านี้ */ }
}
