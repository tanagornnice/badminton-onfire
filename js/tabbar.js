// แถบเมนูล่างสำหรับสมาชิก: ลงชื่อ / สถิติ / [คิวสด = ปุ่มกลาง] / จ่ายเงิน / โปรไฟล์ (ของฉัน)
// - เปลี่ยนก๊วน: แตะชื่อก๊วนบนหัว หรือปุ่มในหน้าโปรไฟล์ของฉัน
// - ผูกกับ "รอบล่าสุดที่เปิดดู" (จำใน localStorage) เพราะ 3 แท็บต้องรู้ว่าเป็นรอบไหน
// - ซ่อนในหน้า admin (#/admin…) — admin ใช้ปุ่ม "จัดการ" ด้านบนเหมือนเดิม
// - ยังไม่รู้รอบ → แท็บที่ต้องใช้รอบพาไปหน้าแรก (หน้าแรกพาเข้ารอบที่เปิดอยู่เอง)
// - หลายก๊วน: หน้าก๊วน #/g/:gid… ไม่ผูกกับรอบล่าสุด (อาจเป็นรอบของก๊วนอื่น) → ลิงก์ไปหน้าก๊วนนั้นแทน

export const LAST_SID_KEY = 'badminton.lastSid';

/**
 * คำนวณแท็บจาก path ปัจจุบัน (ฟังก์ชันล้วน — ทดสอบได้ใน Node)
 * @param {string} path เช่น '/s/abc/queue'
 * @param {string|null} lastSid รอบล่าสุดที่จำไว้
 * @param {string|null} myId สมาชิกที่เป็น "ฉัน" ในก๊วนปัจจุบัน
 * @returns {{visible:boolean, sid:string|null, items:Array<{key:string,label:string,icon:string,href:string,active:boolean,center?:boolean}>}}
 */
export function tabState(path, lastSid = null, myId = null) {
  if (path === '/admin' || path.startsWith('/admin/')) return { visible: false, sid: null, items: [] };
  const m = path.match(/^\/s\/([^/]+)(?:\/([^/]+))?\/?$/);
  const g = path.match(/^\/g\/([^/]+)(\/.*)?$/);
  const gid = g ? decodeURIComponent(g[1]) : null;
  const sid = m ? decodeURIComponent(m[1]) : g ? null : lastSid || null;
  const sub = m ? (m[2] || '') : null;
  const active = m
    ? ({ '': 'signup', queue: 'queue', stats: 'stats', bill: 'pay' })[sub] ?? null
    : path === '/' || (g && !g[2]) ? 'signup'
    : path === '/stats' || path.startsWith('/stats/') || (g && g[2]?.startsWith('/stats')) ? 'stats'
    : path === '/me' || (myId && path === `/p/${encodeURIComponent(myId)}`) ? 'profile'
    : null;
  const s = sid ? `#/s/${encodeURIComponent(sid)}` : null;
  const home = gid ? `#/g/${encodeURIComponent(gid)}` : '#/';
  const items = [
    { key: 'signup', label: 'ลงชื่อ', icon: 'list', href: s || home },
    { key: 'stats', label: 'สถิติ', icon: 'chart', href: s ? `${s}/stats` : gid ? `${home}/stats` : '#/stats' },
    // ปุ่มกลาง (วงกลมเขียวนูน) — คิวสด
    { key: 'queue', label: 'คิวสด', icon: 'shuttle', href: s ? `${s}/queue` : home, center: true },
    { key: 'pay', label: 'จ่ายเงิน', icon: 'wallet', href: s ? `${s}/bill` : home },
    { key: 'profile', label: 'โปรไฟล์', icon: 'user', href: '#/me' },
  ].map((t) => ({ ...t, active: t.key === active }));
  return { visible: true, sid, items };
}
