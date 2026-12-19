// Service worker (Week 3 Q7): network-first + fallback cache — cache เฉพาะ app shell
//   - ไฟล์ของแอปเอง (same-origin) + Firebase JS SDK จาก gstatic (เวอร์ชันล็อก 13.4.0)
//   - ไม่แตะ request ข้อมูล Firestore/Auth (ข้อมูลออฟไลน์ใช้ persistentLocalCache ของ Firestore แทน)
// มีเน็ต → โหลดใหม่จาก network เสมอ (deploy แล้วเห็นของใหม่ทันที) แล้วเก็บสำเนาลง cache
// ไม่มีเน็ต/ช้าเกิน → ใช้สำเนาใน cache
// เพิ่มไฟล์ใหม่ในแอป → ต้องเพิ่มใน SHELL ด้วย (tests/sw.test.js เช็คให้)
const CACHE = 'badminton-shell-v57';
const SDK = 'https://www.gstatic.com/firebasejs/13.4.0/';
const NETWORK_TIMEOUT_MS = 6000;
// Wi-Fi ติดแต่เน็ตไม่มี: ไฟล์แรกรอครบเวลาแล้ว ไฟล์ต่อ ๆ ไปไม่ต้องรออีก (ไม่งั้นเปิดแอปช้าหลายสิบวินาที)
const SLOW_TIMEOUT_MS = 300;
const SLOW_FOR_MS = 30000;
let slowUntil = 0;

const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'fonts/k2d-latin-500-normal.woff2',
  'fonts/k2d-thai-500-normal.woff2',
  'fonts/k2d-latin-700-normal.woff2',
  'fonts/k2d-thai-700-normal.woff2',
  'fonts/k2d-latin-800-normal.woff2',
  'fonts/k2d-thai-800-normal.woff2',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/favicon-32.png',
  'icons/logo.svg',
  'icons/badges/rounds.svg',
  'icons/badges/rounds-locked.png',
  'icons/badges/wins.svg',
  'icons/badges/wins-locked.png',
  'icons/badges/streak.svg',
  'icons/badges/streak-locked.png',
  'icons/badges/pair.svg',
  'icons/badges/pair-locked.png',
  'icons/badges/perfect.svg',
  'icons/badges/perfect-locked.png',
  'icons/badges/champion.svg',
  'icons/badges/champion-locked.png',
  'js/app.js',
  'js/cost.js',
  'js/data.js',
  'js/dom.js',
  'js/firebase-config.js',
  'js/liff-config.js',
  'js/app-check-config.js',
  'js/app-check-wait.js',
  'js/boot-error.js',
  'js/liff.js',
  'js/line-key.js',
  'js/line-share.js',
  'js/firebase.js',
  'js/icons.js',
  'js/tabbar.js',
  'js/groups.js',
  'js/header.js',
  'js/my-bar.js',
  'js/motion.js',
  'js/games.js',
  'js/import-plan.js',
  'js/line-text.js',
  'js/me.js',
  'js/onsite.js',
  'js/pairing.js',
  'js/partners.js',
  'js/promptpay.js',
  'js/qr.js',
  'js/queue-state.js',
  'js/team-queue.js',
  'js/roster.js',
  'js/router.js',
  'js/session-delete.js',
  'js/group-delete.js',
  'js/stats.js',
  'js/my-stats.js',
  'js/stories.js',
  'js/board.js',
  'js/views/story.js',
  'js/views/board.js',
  'js/story-data.js',
  'js/tally.js',
  'js/tally-data.js',
  'js/achievements.js',
  'js/shuttle.js',
  'js/owed.js',
  'js/dialogs.js',
  'js/outbox.js',
  'js/offline.js',
  'js/wake.js',
  'js/month-image.js',
  'js/card-canvas.js',
  'js/night-image.js',
  'js/highlights.js',
  'js/guesses.js',
  'js/pair-request.js',
  'js/pair.js',
  'js/views/pair.js',
  'js/device.js',
  'js/device-data.js',
  'js/views/device.js',
  'js/views/guess.js',
  'js/views/image-maker.js',
  'js/month-summary.js',
  'js/repeat.js',
  'js/rounds.js',
  'js/error-text.js',
  'js/qr-image.js',
  'js/session-create.js',
  'js/views/month-summary.js',
  'js/views/repeat.js',
  'js/views/add-person.js',
  'js/owed-data.js',
  'js/shuttle-data.js',
  'js/state.js',
  'js/validate.js',
  'js/vendor/qrcode-generator-2.0.4.js',
  'js/views/admin-close.js',
  'js/views/admin-import.js',
  'js/views/admin-members.js',
  'js/views/admin-queue.js',
  'js/views/admin-session.js',
  'js/views/admin-teams.js',
  'js/views/admin.js',
  'js/views/announce.js',
  'js/views/bill.js',
  'js/views/court.js',
  'js/views/guard.js',
  'js/views/home.js',
  'js/views/queue.js',
  'js/views/mebar.js',
  'js/views/page.js',
  'js/views/roster.js',
  'js/views/score.js',
  'js/views/session.js',
  'js/save-image.js',
  'js/seasons.js',
  'js/views/seasons.js',
  'js/views/stats.js',
  'js/views/shuttle.js',
  'js/views/teams.js',
  'js/views/status.js',
  'js/views/welcome.js',
  'js/views/avatar.js',
  'js/views/profile.js',
  'js/views/tally-row.js',
  'js/views/badges.js',
  'js/profile.js',
  'js/profile-data.js',
  'js/photo.js',
  `${SDK}firebase-app.js`,
  `${SDK}firebase-auth.js`,
  `${SDK}firebase-firestore.js`,
  `${SDK}firebase-app-check.js`,
];

self.addEventListener('install', (event) => {
  // cache: 'reload' = ข้าม HTTP cache ของ browser ให้ได้ไฟล์ล่าสุด
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('badminton-shell-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const isShell = (url) => url.origin === self.location.origin || url.href.startsWith(SDK);

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (!isShell(url)) return; // Firestore / Auth / อื่น ๆ → ปล่อยผ่านตามปกติ
  event.respondWith(networkFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  const isPage = req.mode === 'navigate';
  // ?prod / #hash ไม่มีผลกับไฟล์ → ค้น cache แบบไม่สน query
  const cached = () => cache.match(isPage ? 'index.html' : req, { ignoreSearch: true });

  if (!self.navigator.onLine) {
    const c = await cached();
    if (c) return c;
  }

  let done = false;
  const network = fetch(req).then((res) => {
    done = true;
    slowUntil = 0;
    if (res.ok && (res.type === 'basic' || res.type === 'cors')) cache.put(isPage ? 'index.html' : req, res.clone());
    return res;
  });
  network.catch(() => { done = true; }); // ถ้าใช้สำเนาไปแล้ว แล้ว network พังทีหลัง — ไม่ต้องแจ้ง error

  // เน็ตช้ามาก + มีสำเนา → ใช้สำเนาไปก่อน (network ยังอัปเดต cache ต่อเบื้องหลัง)
  const wait = Date.now() < slowUntil ? SLOW_TIMEOUT_MS : NETWORK_TIMEOUT_MS;
  const timeout = new Promise((resolve) => setTimeout(resolve, wait)).then(() => {
    if (!done) slowUntil = Date.now() + SLOW_FOR_MS;
    return cached();
  });
  try {
    const res = await Promise.race([network, timeout.then((c) => c || network)]);
    return res;
  } catch {
    const c = await cached();
    if (c) return c;
    return new Response('ออฟไลน์ และยังไม่มีไฟล์นี้ในเครื่อง', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}
