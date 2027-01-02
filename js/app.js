// entry point: เริ่ม state + router + แถบด้านบน
import { USE_EMULATOR } from './firebase.js';
import { startAppState, subscribe, getState, afterSignIn } from './state.js';
import { groupTitle, groupIdOf, canAdminGroup, soleGroup } from './groups.js';
import { getMyMemberId } from './me.js';
import { route, setNotFound, setFailed, startRouter, currentPath } from './router.js';
import { tabState, lastSidKey } from './tabbar.js';
import { pickLive } from './rounds.js';
import { watchOpenSessions } from './data.js';
import { formatThaiDate } from './line-text.js';
import { roundLine, manageHref, pageTitle, currentRound, onRoundChange } from './header.js';
import { icon } from './icons.js';
import { h, render, toast } from './dom.js';
import { slidePill, startFolds } from './motion.js';
import { startOffline } from './offline.js';
import { trackBars } from './bars.js';
import { homeView, groupsView, groupHomeView } from './views/home.js';
import { statusView } from './views/status.js';
import { sessionView } from './views/session.js';
import { queueView } from './views/queue.js';
import { boardView } from './views/board.js';
import { billView } from './views/bill.js';
import { statsView, sessionStatsView } from './views/stats.js';
import { profileView, myProfileView } from './views/profile.js';
import { helpView, reportView, privacyView } from './views/help.js';
import { pairIdFrom, pairDevFrom } from './pair-request.js';
import { resumePairing } from './pair.js';
import { pairView } from './views/pair.js';
import { adminOnly, groupAdminOnly } from './views/guard.js';
import { adminView, loadAdmin } from './views/lazy-admin.js';
import { pageBand } from './views/page.js';
import { takeInvite, followCode } from './invite-data.js';
import { watchUpdate } from './update.js';
import { visited } from './report.js';

takeInvite();   // ก่อนเข้าสู่ระบบ LINE (หน้าเว็บจะถูกเปลี่ยน)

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
  // หลายก๊วน: กดชื่อก๊วน = ไปหน้าเลือกก๊วน / ก๊วนเดียว = หน้าแรก
  brand.setAttribute('href', (s.groups?.length ?? 0) > 1 ? '#/groups' : '#/');

  const path = currentPath();
  const round = currentRound();
  const title = pageTitle(path, name);
  document.getElementById('app').setAttribute('aria-label', title.split(' · ')[0]);   // โปรแกรมอ่านหน้าจอบอกชื่อหน้าเมื่อเปลี่ยนหน้า
  document.title = title;   // แท็บ/ประวัติเห็นชื่อหน้าและชื่อแอปเสมอ
  subline.textContent = roundLine(path, round) || greeting();   // หน้าที่ไม่ผูกกับรอบ → คำทักทาย
  // ปุ่ม "จัดการ" เห็นเฉพาะ admin — เข้า/ออกระบบแอดมินอยู่ในหน้าโปรไฟล์ (#/me)
  const href = s.isAdmin ? manageHref(path, round, round && canAdminGroup(s, groupIdOf(round)), soleGroup(s)) : null;
  render(topnav, href ? h('a', { href, class: 'btn small' }, 'จัดการ') : null);
}

/** คำทักทายตามเวลาเครื่อง */
function greeting() {
  const hr = new Date().getHours();
  return 'สวัสดี' + (hr >= 5 && hr < 12 ? 'ตอนเช้า' : hr < 16 && hr >= 12 ? 'ตอนบ่าย' : hr >= 16 && hr < 19 ? 'ตอนเย็น' : 'ตอนค่ำ');
}
subscribe(drawHeader);
subscribe((s) => { if (s.isAdmin) loadAdmin().catch((err) => console.warn('โหลดโค้ดหน้าจัดการล่วงหน้าไม่สำเร็จ:', err)); });
subscribe(followCode);
window.addEventListener('hashchange', drawHeader);
document.addEventListener('visibilitychange', () => { if (!document.hidden) drawHeader(); });

// ---------- แถบเมนูล่าง (สมาชิก) ----------
const tabbar = document.getElementById('tabbar');
const roundNote = document.getElementById('round-note');
let openRounds = null;   // { gid, list } รอบที่เปิดอยู่ของก๊วนปัจจุบัน; null = ยังไม่รู้
function drawTabbar() {
  const path = currentPath();
  const { groupId } = getState();
  const known = openRounds?.gid === groupId && (!path.startsWith('/g/') || path.split('/')[2] === encodeURIComponent(groupId));
  const rounds = known ? { open: openRounds.list.map((x) => x.id), live: pickLive(openRounds.list) } : null;
  let lastSid = null;
  try { lastSid = localStorage.getItem(lastSidKey(groupId)); } catch { /* โหมดส่วนตัวบางเบราว์เซอร์ */ }
  const t = tabState(path, lastSid, getMyMemberId(groupId), rounds);
  // จำเฉพาะรอบที่เปิดอยู่ — เปิดบิลเก่าดูต้องไม่ทำให้แท็บย้ายไปรอบนั้น
  if (t.sid !== lastSid && rounds?.open.includes(t.sid)) {
    try { localStorage.setItem(lastSidKey(groupId), t.sid); } catch { /* ไม่เป็นไร */ }
  }
  slidePill(tabbar, () => {
    tabbar.hidden = !t.visible;
    document.body.classList.toggle('has-tabbar', t.visible);
    render(tabbar, t.items.map((it) => h('a', {
      class: `tab${it.active ? ' on' : ''}`, href: it.href, 'aria-current': it.active ? 'page' : null,
    }, icon(it.icon), h('span', {}, it.label))));
  });
  drawRoundNote(path, rounds);
}
/** ดูรอบที่ปิดแล้วอยู่ → ทางกลับไปรอบปัจจุบัน */
function drawRoundNote(path, rounds) {
  const round = currentRound();
  const live = rounds?.live;
  const show = Boolean(live && path.startsWith('/s/') && round && round.status !== 'open' && roundLine(path, round) && live.id !== round.id);
  roundNote.hidden = !show;
  if (!show) return;
  roundNote.href = `#/s/${encodeURIComponent(live.id)}`;
  render(roundNote, h('span', {}, `กำลังดูรอบ ${formatThaiDate(round.date)} (ปิดแล้ว)`),
    h('strong', {}, live.today ? 'ไปรอบวันนี้' : `ไปรอบ ${formatThaiDate(live.date)}`, icon('chevron')));
}

let watching = null;   // ก๊วนที่กำลังฟังรอบที่เปิดอยู่
let stopRounds = null;
subscribe((s) => {
  const key = s.user && s.groups ? `${s.user.uid}|${s.groupId}` : null;
  if (key !== watching) {
    watching = key;
    stopRounds?.(); stopRounds = null; openRounds = null;
    if (key) {
      const gid = s.groupId;
      stopRounds = watchOpenSessions(gid, (list) => { openRounds = { gid, list }; drawTabbar(); },
        (err) => console.warn('โหลดรอบที่เปิดอยู่ไม่สำเร็จ:', err));
    }
  }
  drawTabbar();
});
onRoundChange(() => { drawHeader(); drawTabbar(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) drawTabbar(); });   // ข้ามวันแล้วกลับมาเปิด
window.addEventListener('hashchange', drawTabbar);

// ---------- routes ----------
route('/', homeView);
route('/groups', groupsView);
route('/g/:gid', groupHomeView);
route('/g/:gid/stats', (o, p) => statsView(o, { range: 'month', gid: p.gid }));
route('/g/:gid/stats/all', (o, p) => statsView(o, { range: 'all', gid: p.gid }));
route('/status', statusView);
route('/s/:sid', sessionView);
route('/s/:sid/queue', queueView);
route('/s/:sid/board', boardView);
route('/s/:sid/bill', billView);
route('/s/:sid/stats', sessionStatsView);
route('/p/:mid', profileView);
route('/me', myProfileView);
route('/help', helpView);
route('/help/report', reportView);
route('/privacy', privacyView);
// ลิงก์เดิมก่อนมีหลายก๊วน → พาไปก๊วนปัจจุบัน (ก๊วนแรก ถ้ายังไม่เคยเลือก)
const redirect = (to) => () => { location.replace(`#${to(getState().groupId)}`); };
route('/stats', redirect((g) => `/g/${g}/stats`));
route('/stats/all', redirect((g) => `/g/${g}/stats/all`));
route('/admin', adminOnly(adminView('adminHomeView')));
route('/admin/g/:gid', adminOnly(adminView('adminGroupView')));
route('/admin/g/:gid/members', adminOnly(adminView('adminMembersView')));
route('/admin/g/:gid/voice', adminOnly(groupAdminOnly(adminView('adminVoiceView'))));
route('/admin/g/:gid/session/new', adminOnly(groupAdminOnly(adminView('newSessionView'))));
route('/admin/members', redirect(() => '/admin/g/main/members'));
route('/admin/session/new', redirect(() => '/admin/g/main/session/new'));
route('/admin/admins', adminOnly(adminView('adminAdminsView')));
route('/admin/s/:sid', adminOnly(adminView('adminSessionView')));
route('/admin/s/:sid/import', adminOnly(adminView('adminImportView')));
route('/admin/s/:sid/queue', adminOnly(adminView('adminQueueView')));
setNotFound((outlet) => {
  render(outlet,
    h('div', { class: 'card center' },
      h('p', {}, 'ไม่พบหน้านี้'),
      h('a', { href: '#/', class: 'btn secondary' }, 'กลับหน้าแรก'),
    ),
  );
});

// ---------- error (js/boot-error.js ดักและจำไว้ให้) ----------
setFailed((outlet, err) => {
  console.error(err);
  window.appErrors?.note(err.message);
  render(outlet, pageBand(null, 'หน้านี้เปิดไม่สำเร็จ'), h('div', { class: 'sheet boot-error' },
    h('p', {}, 'ลองใหม่อีกครั้ง หรือไปหน้าอื่นก่อน'),
    h('button', { class: 'btn block', type: 'button', onclick: () => location.reload() }, 'ลองใหม่'),
    h('a', { href: '#/', class: 'btn secondary block' }, 'กลับหน้าแรก')));
});
let told = null;   // บอกครั้งเดียวต่อหน้า
window.addEventListener('app-error', () => {
  if (told === currentPath()) return;
  told = currentPath();
  toast('มีบางอย่างผิดพลาด ถ้าหน้านี้ค้าง ให้โหลดใหม่', 'error', { label: 'โหลดใหม่', onclick: () => location.reload() });
});
window.addEventListener('hashchange', () => { told = null; visited(currentPath()); });
visited(currentPath());

startFolds();
trackBars(tabbar, document.getElementById('app'), document.querySelector('.topbar'));
startAppState();
startOffline(document.getElementById('net-badge'));
const pairId = pairIdFrom(location.search);   // เปิดใน LINE เพื่อเชื่อมแอปหน้าโฮม → หน้ายืนยันหน้าเดียว ไม่ใช้ router
if (pairId) pairView(document.getElementById('app'), pairId, pairDevFrom(location.search));
else {
  startRouter(document.getElementById('app'));
  afterSignIn(() => { resumePairing(); });   // ไปยืนยันใน LINE แล้วระบบปิดแอปนี้ระหว่างทาง → รับผลต่อ
}
if (window.appErrors) window.appErrors.started = true;   // จากนี้ error ต้องไม่ลบหน้าที่เปิดอยู่

// PWA: service worker (เปิดจากสำเนาในเครื่อง — ดู sw.js)
if ('serviceWorker' in navigator) {
  const bar = document.getElementById('new-version');
  const update = watchUpdate({
    sw: navigator.serviceWorker, doc: document,
    onReady: () => {
      render(bar, h('span', {}, 'มีเวอร์ชันใหม่แล้ว'), h('button', { class: 'btn small', type: 'button', onclick: () => location.reload() }, 'ใช้เวอร์ชันใหม่'));
      bar.hidden = false;
    },
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').then(update.use).catch((err) => console.warn('ลงทะเบียน service worker ไม่สำเร็จ:', err));
  });
}
