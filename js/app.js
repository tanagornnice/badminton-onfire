// entry point: เริ่ม state + router + แถบด้านบน
import { USE_EMULATOR, signInAdmin, signOutAdmin } from './firebase.js';
import { startAppState, subscribe } from './state.js';
import { route, setNotFound, startRouter, currentPath } from './router.js';
import { tabState, LAST_SID_KEY } from './tabbar.js';
import { icon } from './icons.js';
import { h, render } from './dom.js';
import { homeView } from './views/home.js';
import { statusView } from './views/status.js';
import { sessionView } from './views/session.js';
import { queueView } from './views/queue.js';
import { billView } from './views/bill.js';
import { statsView, sessionStatsView } from './views/stats.js';
import { adminOnly } from './views/guard.js';
import { adminHomeView } from './views/admin.js';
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

async function run(action) {
  try {
    await action();
  } catch (err) {
    // ปิด popup เอง ไม่ต้องแจ้ง
    if (err?.code !== 'auth/popup-closed-by-user' && err?.code !== 'auth/cancelled-popup-request') {
      alert('ทำรายการไม่สำเร็จ: ' + (err?.message || err));
    }
  }
}

subscribe((s) => {
  const name = s.config?.groupName ? `ก๊วน ${s.config.groupName}` : 'ก๊วนแบด';
  brand.textContent = name;
  document.title = name;

  if (!s.user) return render(topnav);
  if (s.user.isAnonymous) {
    render(topnav, h('button', { class: 'btn small', onclick: () => run(signInAdmin) }, 'Admin'));
  } else {
    render(topnav,
      s.isAdmin ? h('a', { href: '#/admin', class: 'btn small' }, 'จัดการ') : null,
      h('button', { class: 'btn small', onclick: () => run(signOutAdmin) }, 'ออกจากระบบ'),
    );
  }
});

// ---------- แถบเมนูล่าง (สมาชิก) ----------
const tabbar = document.getElementById('tabbar');
function drawTabbar() {
  let lastSid = null;
  try { lastSid = localStorage.getItem(LAST_SID_KEY); } catch { /* โหมดส่วนตัวบางเบราว์เซอร์ */ }
  const t = tabState(currentPath(), lastSid);
  if (t.sid && t.sid !== lastSid) {
    try { localStorage.setItem(LAST_SID_KEY, t.sid); } catch { /* ไม่เป็นไร */ }
  }
  tabbar.hidden = !t.visible;
  document.body.classList.toggle('has-tabbar', t.visible);
  render(tabbar, t.items.map((it) => h('a', {
    class: `tab${it.active ? ' on' : ''}`, href: it.href, 'aria-current': it.active ? 'page' : null,
  }, icon(it.icon), h('span', {}, it.label))));
}
window.addEventListener('hashchange', drawTabbar);
drawTabbar();

// ---------- routes ----------
route('/', homeView);
route('/status', statusView);
route('/s/:sid', sessionView);
route('/s/:sid/queue', queueView);
route('/s/:sid/bill', billView);
route('/s/:sid/stats', sessionStatsView);
route('/stats', (o) => statsView(o, { range: 'month' }));
route('/stats/all', (o) => statsView(o, { range: 'all' }));
route('/admin', adminOnly(adminHomeView));
route('/admin/members', adminOnly(adminMembersView));
route('/admin/admins', adminOnly(adminAdminsView));
route('/admin/session/new', adminOnly(newSessionView));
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

startAppState();
startRouter(document.getElementById('app'));

// PWA: service worker (network-first, cache app shell — ดู sw.js)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((err) => console.warn('ลงทะเบียน service worker ไม่สำเร็จ:', err));
  });
}
