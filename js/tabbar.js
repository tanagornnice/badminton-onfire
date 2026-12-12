// แถบเมนูล่างสำหรับสมาชิก (ธีมคอร์ทแบด ขั้น 6): ลงชื่อ / คิวสด / สถิติ / จ่ายเงิน
// - ผูกกับ "รอบล่าสุดที่เปิดดู" (จำใน localStorage) เพราะ 3 แท็บต้องรู้ว่าเป็นรอบไหน
// - ซ่อนในหน้า admin (#/admin…) — admin ใช้ปุ่ม "จัดการ" ด้านบนเหมือนเดิม
// - ยังไม่รู้รอบ → แท็บที่ต้องใช้รอบพาไปหน้าแรก (หน้าแรกพาเข้ารอบที่เปิดอยู่เอง)

export const LAST_SID_KEY = 'badminton.lastSid';

/**
 * คำนวณแท็บจาก path ปัจจุบัน (ฟังก์ชันล้วน — ทดสอบได้ใน Node)
 * @param {string} path เช่น '/s/abc/queue'
 * @param {string|null} lastSid รอบล่าสุดที่จำไว้
 * @returns {{visible:boolean, sid:string|null, items:Array<{key:string,label:string,icon:string,href:string,active:boolean}>}}
 */
export function tabState(path, lastSid = null) {
  if (path === '/admin' || path.startsWith('/admin/')) return { visible: false, sid: null, items: [] };
  const m = path.match(/^\/s\/([^/]+)(?:\/([^/]+))?\/?$/);
  const sid = m ? decodeURIComponent(m[1]) : lastSid || null;
  const sub = m ? (m[2] || '') : null;
  const active = m
    ? ({ '': 'signup', queue: 'queue', stats: 'stats', bill: 'pay' })[sub] ?? null
    : path === '/' ? 'signup'
    : path === '/stats' || path.startsWith('/stats/') ? 'stats'
    : null;
  const s = sid ? `#/s/${encodeURIComponent(sid)}` : null;
  const items = [
    { key: 'signup', label: 'ลงชื่อ', icon: 'list', href: s || '#/' },
    { key: 'queue', label: 'คิวสด', icon: 'shuttle', href: s ? `${s}/queue` : '#/' },
    { key: 'stats', label: 'สถิติ', icon: 'chart', href: s ? `${s}/stats` : '#/stats' },
    { key: 'pay', label: 'จ่ายเงิน', icon: 'wallet', href: s ? `${s}/bill` : '#/' },
  ].map((t) => ({ ...t, active: t.key === active }));
  return { visible: true, sid, items };
}
