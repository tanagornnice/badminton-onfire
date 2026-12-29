// แถบเมนูล่างสำหรับสมาชิก: ลงชื่อ / สถิติ / คิวสด / จ่ายเงิน / โปรไฟล์ (ของฉัน)
// - เปลี่ยนก๊วน: แตะชื่อก๊วนบนหัว หรือปุ่มในหน้าโปรไฟล์ของฉัน
// - ผูกกับ "รอบล่าสุดที่เปิดดู" (จำใน localStorage) เพราะ 3 แท็บต้องรู้ว่าเป็นรอบไหน
// - ซ่อนในจอข้างสนาม (#/s/:sid/board) และหน้า admin (#/admin…) — admin ใช้ปุ่ม "จัดการ" ด้านบนเหมือนเดิม
// - ยังไม่รู้รอบ → แท็บที่ต้องใช้รอบพาไปหน้าแรก (หน้าแรกพาเข้ารอบที่เปิดอยู่เอง)
// - หลายก๊วน: หน้าก๊วน #/g/:gid… ไม่ผูกกับรอบล่าสุด (อาจเป็นรอบของก๊วนอื่น) → ลิงก์ไปหน้าก๊วนนั้นแทน
import { MAIN } from './groups.js';
import { decodePart } from './path.js';

const LAST_SID_KEY = 'badminton.lastSid';
/** จำแยกต่อก๊วน (ก๊วนแรกใช้ key เดิม) */
export const lastSidKey = (gid) => (gid === MAIN ? LAST_SID_KEY : `${LAST_SID_KEY}.${gid}`);

/**
 * คำนวณแท็บจาก path ปัจจุบัน (ฟังก์ชันล้วน — ทดสอบได้ใน Node)
 * @param {string} path เช่น '/s/abc/queue'
 * @param {string|null} lastSid รอบล่าสุดที่จำไว้
 * @param {string|null} myId สมาชิกที่เป็น "ฉัน" ในก๊วนปัจจุบัน
 * @param {{open:string[], live:{id:string, today:boolean}|null}|null} rounds รอบที่เปิดอยู่ของก๊วนนี้ + รอบปัจจุบัน (js/rounds.js); null = ยังไม่รู้
 *   รู้แล้ว → ลงชื่อ/คิวสด ไม่ชี้รอบที่ปิด: เปิดบิลเก่าดูแล้วกดคิวสด ต้องเจอคิวของวันนี้
 * @returns {{visible:boolean, sid:string|null, items:Array<{key:string,label:string,icon:string,href:string,active:boolean}>}}
 */
export function tabState(path, lastSid = null, myId = null, rounds = null) {
  if (path === '/admin' || path.startsWith('/admin/') || /^\/s\/[^/]+\/board$/.test(path)) return { visible: false, sid: null, items: [] };
  const m = path.match(/^\/s\/([^/]+)(?:\/([^/]+))?\/?$/);
  const g = path.match(/^\/g\/([^/]+)(\/.*)?$/);
  const gid = g ? decodePart(g[1]) : null;
  const sid = m ? decodePart(m[1]) : g ? null : lastSid || null;
  const sub = m ? (m[2] || '') : null;
  const active = m
    ? ({ '': 'signup', queue: 'queue', stats: 'stats', bill: 'pay' })[sub] ?? null
    : path === '/' || (g && !g[2]) ? 'signup'
    : path === '/stats' || path.startsWith('/stats/') || (g && g[2]?.startsWith('/stats')) ? 'stats'
    : /^\/(me|help|help\/report|privacy)$/.test(path) || (myId && path === `/p/${encodeURIComponent(myId)}`) ? 'profile'
    : null;
  const at = (id, page = '') => `#/s/${encodeURIComponent(id)}${page}`;
  const home = gid ? `#/g/${encodeURIComponent(gid)}` : '#/';
  const isOpen = (id) => Boolean(id && rounds?.open.includes(id));
  const live = rounds?.live?.id ?? null;
  const here = m && isOpen(sid) ? sid : null;
  const recent = isOpen(lastSid) ? lastSid : live;
  // ยังไม่รู้รอบที่เปิดอยู่ → ใช้รอบของหน้านี้ / รอบล่าสุดไปก่อน
  const signup = !rounds ? sid : g ? null : here ?? (rounds.live?.today || m ? live : recent);
  const queue = !rounds ? sid : rounds.live?.today ? live : here ?? recent;
  const money = !rounds || m ? sid : rounds.live?.today && isOpen(lastSid) ? live : lastSid || live;   // เพิ่งดูรอบหน้า แต่วันนี้กำลังเล่น → บิลวันนี้
  const items = [
    { key: 'signup', label: 'ลงชื่อ', icon: 'list', href: signup ? at(signup) : home },
    { key: 'stats', label: 'สถิติ', icon: 'chart', href: sid ? at(sid, '/stats') : gid ? `${home}/stats` : '#/stats' },
    { key: 'queue', label: 'คิวสด', icon: 'shuttle', href: queue ? at(queue, '/queue') : home },
    { key: 'pay', label: 'จ่ายเงิน', icon: 'wallet', href: money ? at(money, '/bill') : home },
    { key: 'profile', label: 'โปรไฟล์', icon: 'user', href: '#/me' },
  ].map((t) => ({ ...t, active: t.key === active }));
  return { visible: true, sid, items };
}
