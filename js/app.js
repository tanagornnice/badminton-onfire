// entry point: เริ่ม state + router + แถบด้านบน
import { USE_EMULATOR } from './firebase.js';
import { startAppState, subscribe, getState } from './state.js';
import { groupTitle, groupIdOf, canAdminGroup } from './groups.js';
import { getMyMemberId } from './me.js';
import { route, setNotFound, startRouter, currentPath } from './router.js';
import { tabState, LAST_SID_KEY } from './tabbar.js';
import { roundLine, manageHref, currentRound, onRoundChange } from './header.js';
import { icon } from './icons.js';
import { h, render } from './dom.js';
import { slidePill, startFolds } from './motion.js';
import { startOffline } from './offline.js';
import { homeView, groupsView, groupHomeView } from './views/home.js';
import { statusView } from './views/status.js';
import { sessionView } from './views/session.js';
import { queueView } from './views/queue.js';
import { billView } from './views/bill.js';
import { statsView, sessionStatsView } from './views/stats.js';
import { profileView, myProfileView } from './views/profile.js';
import { adminOnly, groupAdminOnly } from './views/guard.js';
import { adminHomeView, adminGroupView } from './views/admin.js';
import { adminMembersView, adminAdminsView } from './views/admin-members.js';
import { newSessionView, adminSessionView } from './views/admin-session.js';
import { adminImportView } from './views/admin-import.js';
import { adminQueueView } from './views/admin-queue.js';

if (USE_EMULATOR) {
  const badge = document.getElementById('env-badge');
  badge.textContent = 'โหมดทดสอบ: ใช้ Firebase Emulator (ข้อมูลไม่ใช่ของจริง)';
  badge.hidden = false;
}

// ---------- แถบด้านบน ----------
const brand = document.getElementById('brand');
const topnav = document.getElementById('topnav');
const subline = document.getElementById('subline');

function drawHeader() {
  const s = getState();
  const name = groupTitle(s.config);
  brand.textContent = name;
  document.title = name === 'ตบกัน' ? name : `${name} · ตบกัน`;   // แท็บ/ประวัติเห็นชื่อแอปเสมอ
  // หลายก๊วน: กดชื่อก๊วน = ไปหน้าเลือกก๊วน / ก๊วนเดียว = หน้าแรก
  brand.setAttribute('href', (s.groups?.length ?? 0) > 1 ? '#/groups' : '#/');

  const path = currentPath();
  const round = currentRound();
  subline.textContent = roundLine(path, round) || greeting();   // หน้าที่ไม่ผูกกับรอบ → คำทักทาย
  // ปุ่ม "จัดการ" เห็นเฉพาะ admin — เข้า/ออกระบบแอดมินอยู่ในหน้าโปรไฟล์ (#/me)
  render(topnav, s.isAdmin && path !== '/admin'
    ? h('a', { href: manageHref(path, round, round && canAdminGroup(s, groupIdOf(round))), class: 'btn small' }, 'จัดการ') : null);
}

/** คำทักทายตามเวลาเครื่อง */
function greeting() {
  const hr = new Date().getHours();
  return 'สวัสดี' + (hr >= 5 && hr < 12 ? 'ตอนเช้า' : hr < 16 && hr >= 12 ? 'ตอนบ่าย' : hr >= 16 && hr < 19 ? 'ตอนเย็น' : 'ตอนค่ำ');
}
subscribe(drawHeader);
onRoundChange(drawHeader);
window.addEventListener('hashchange', drawHeader);
document.addEventListener('visibilitychange', () => { if (!document.hidden) drawHeader(); });

// ---------- แถบเมนูล่าง (สมาชิก) ----------
const tabbar = document.getElementById('tabbar');
function drawTabbar() {
  let lastSid = null;
  try { lastSid = localStorage.getItem(LAST_SID_KEY); } catch { /* โหมดส่วนตัวบางเบราว์เซอร์ */ }
  const t = tabState(currentPath(), lastSid, getMyMemberId(getState().groupId));
  if (t.sid && t.sid !== lastSid) {
    try { localStorage.setItem(LAST_SID_KEY, t.sid); } catch { /* ไม่เป็นไร */ }
  }
  slidePill(tabbar, () => {
    tabbar.hidden = !t.visible;
    document.body.classList.toggle('has-tabbar', t.visible);
    render(tabbar, t.items.map((it) => h('a', {
      class: `tab${it.active ? ' on' : ''}`, href: it.href, 'aria-current': it.active ? 'page' : null,
    }, icon(it.icon), h('span', {}, it.label))));
  });
}
window.addEventListener('hashchange', drawTabbar);
drawTabbar();

// ---------- routes ----------
route('/', homeView);
route('/groups', groupsView);
route('/g/:gid', groupHomeView);
route('/g/:gid/stats', (o, p) => statsView(o, { range: 'month', gid: p.gid }));
route('/g/:gid/stats/all', (o, p) => statsView(o, { range: 'all', gid: p.gid }));
route('/status', statusView);
route('/s/:sid', sessionView);
route('/s/:sid/queue', queueView);
route('/s/:sid/bill', billView);
route('/s/:sid/stats', sessionStatsView);
route('/p/:mid', profileView);
route('/me', myProfileView);
// ลิงก์เดิมก่อนมีหลายก๊วน → พาไปก๊วนปัจจุบัน (ก๊วนแรก ถ้ายังไม่เคยเลือก)
const redirect = (to) => () => { location.replace(`#${to(getState().groupId)}`); };
route('/stats', redirect((g) => `/g/${g}/stats`));
route('/stats/all', redirect((g) => `/g/${g}/stats/all`));
route('/admin', adminOnly(adminHomeView));
route('/admin/g/:gid', adminOnly(adminGroupView));
route('/admin/g/:gid/members', adminOnly(adminMembersView));
route('/admin/g/:gid/session/new', adminOnly(groupAdminOnly(newSessionView)));
route('/admin/members', redirect(() => '/admin/g/main/members'));
route('/admin/session/new', redirect(() => '/admin/g/main/session/new'));
route('/admin/admins', adminOnly(adminAdminsView));
route('/admin/s/:sid', adminOnly(adminSessionView));
route('/admin/s/:sid/import', adminOnly(adminImportView));
route('/admin/s/:sid/queue', adminOnly(adminQueueView));
setNotFound((outlet) => {
  render(outlet,
    h('div', { class: 'card center' },
      h('p', {}, 'ไม่พบหน้านี้'),
      h('a', { href: '#/', class: 'btn secondary' }, 'กลับหน้าแรก'),
    ),
  );
});

startFolds();
startAppState();
startOffline(document.getElementById('net-badge'));
startRouter(document.getElementById('app'));

// PWA: service worker (network-first, cache app shell — ดู sw.js)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((err) => console.warn('ลงทะเบียน service worker ไม่สำเร็จ:', err));
  });
}
