// Service worker: cache-first — เปิดแอปจากสำเนาในเครื่องทันที; cache เฉพาะ app shell
//   - ไฟล์ของแอปเอง (same-origin) + Firebase JS SDK จาก gstatic (เวอร์ชันล็อก 13.4.0)
//   - ไม่แตะ request ข้อมูล Firestore/Auth (ข้อมูลออฟไลน์ใช้ persistentLocalCache ของ Firestore แทน)
// deploy ใหม่ → browser เห็น sw.js เปลี่ยน โหลดชุดใหม่ทั้งชุดเบื้องหลัง แล้วใช้ตอนเปิดแอปครั้งถัดไป (ไม่ปนเวอร์ชัน)
// แก้ไฟล์แอปแล้วต้องรัน npm run stamp ให้ BUILD เปลี่ยน ไม่งั้นผู้ใช้ไม่ได้ของใหม่ (tests/sw.test.js เช็คให้)
// localhost (ตอนพัฒนา) + ไฟล์ที่ไม่มีในสำเนา → network-first ตามเดิม
// เพิ่มไฟล์ใหม่ในแอป → ต้องเพิ่มใน SHELL ด้วย (tests/sw.test.js เช็คให้)
const BUILD = '39c3879b8712';
const CACHE = `badminton-shell-v78-${BUILD}`;
// ภาพประกอบเก็บแยก: โหลดเฉพาะที่เปิดดู และไม่โหลดซ้ำเมื่อปล่อยเวอร์ชันใหม่ (เลขชุดต้องตรงกับ ART ใน js/art.js)
const ART_SET = 2;
const ART_CACHE = `tobgan-art-${ART_SET}`;
const DEV = ['localhost', '127.0.0.1'].includes(self.location.hostname);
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
  'js/bars.js',
  'js/path.js',
  'js/update.js',
  'js/colors.js',
  'js/views/admin-all.js',
  'js/views/lazy-admin.js',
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
  'js/courts.js',
  'js/voice.js',
  'js/voice-ai.js',
  'js/voice-audio.js',
  'js/voice-device.js',
  'js/voice-maker.js',
  'js/voice-player.js',
  'js/voice-record.js',
  'js/voice-store.js',
  'js/call-queue.js',
  'js/call-voice.js',
  'js/caller.js',
  'js/views/call-ui.js',
  'js/views/admin-voice.js',
  'js/views/voice-dialogs.js',
  'js/waited.js',
  'js/me.js',
  'js/onsite.js',
  'js/pairing.js',
  'js/pairing-text.js',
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
  'js/names.js',
  'js/stories.js',
  'js/board.js',
  'js/views/story.js',
  'js/views/board.js',
  'js/story-data.js',
  'js/tally.js',
  'js/tally-data.js',
  'js/art.js',
  'js/figure.js',
  'js/court-math.js',
  'js/court-meta.js',
  'js/court-scene.js',
  'js/backup.js',
  'js/backup-data.js',
  'js/achievements.js',
  'js/shuttle.js',
  'js/owed.js',
  'js/dialogs.js',
  'js/outbox.js',
  'js/person.js',
  'js/join-data.js',
  'js/person-admin.js',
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
  'js/views/help.js',
  'js/help.js',
  'js/report.js',
  'js/member-remove.js',
  'js/member-remove-data.js',
  'js/device.js',
  'js/device-data.js',
  'js/invite.js',
  'js/invite-data.js',
  'js/views/device.js',
  'js/views/invite.js',
  'js/views/join.js',
  'js/views/admin-add-others.js',
  'js/views/invite-row.js',
  'js/views/guess.js',
  'js/views/image-maker.js',
  'js/month-summary.js',
  'js/repeat.js',
  'js/rounds.js',
  'js/error-text.js',
  'js/qr-image.js',
  'js/session-create.js',
  'js/views/month-summary.js',
  'js/views/night-card.js',
  'js/views/repeat.js',
  'js/views/add-person.js',
  'js/owed-data.js',
  'js/shuttle-data.js',
  'js/state.js',
  'js/validate.js',
  'js/vendor/qrcode-generator-2.0.4.js',
  'js/views/admin-close.js',
  'js/views/admin-courts.js',
  'js/views/admin-import.js',
  'js/views/admin-members.js',
  'js/views/admin-pairing.js',
  'js/views/admin-queue.js',
  'js/views/admin-session.js',
  'js/views/admin-teams.js',
  'js/views/admin.js',
  'js/views/announce.js',
  'js/views/bill.js',
  'js/views/court.js',
  'js/views/guard.js',
  'js/views/hero.js',
  'js/views/home.js',
  'js/views/queue.js',
  'js/views/mebar.js',
  'js/views/page.js',
  'js/views/roster.js',
  'js/views/promoted.js',
  'js/views/end-pic.js',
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
  'js/views/backup-row.js',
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
  event.waitUntil(install().then(() => self.skipWaiting()));
});

/** โหลดทั้งชุด ตรวจว่าตรงกับ BUILD แล้วค่อยเก็บ — CDN ยังส่งไฟล์เก่าปนมา = ไม่ติดตั้ง ใช้เวอร์ชันเดิมต่อ แล้วลองใหม่ตอนเปิดครั้งหน้า */
async function install() {
  // cache: 'reload' = ข้าม HTTP cache ของ browser ให้ได้ไฟล์ล่าสุด
  const files = await Promise.all(SHELL.map(async (u) => {
    const res = await fetch(new Request(u, { cache: 'reload' }));
    if (!res.ok) throw new Error(`โหลด ${u} ไม่สำเร็จ (${res.status})`);
    // อ่านเนื้อไฟล์ทันที: ถ้ารอให้ครบทุกไฟล์ก่อน การเชื่อมต่อที่ยังอ่านไม่จบจะเต็ม แล้วไฟล์ที่เหลือรอไม่มีวันได้
    const copy = res.clone();
    return [u, copy, new Uint8Array(await res.arrayBuffer())];
  }));
  if (!DEV && await fingerprint(files) !== BUILD) throw new Error('ไฟล์แอปยังไม่ใช่ชุดเดียวกัน จะลองใหม่ครั้งหน้า');
  const cache = await caches.open(CACHE);
  await Promise.all(files.map(([u, res]) => cache.put(u, res)));
}

/** ต้องตรงกับ buildOf() ใน scripts/stamp-sw.js */
async function fingerprint(files) {
  const own = files.filter(([u]) => u !== './' && !u.startsWith('http'));
  const parts = own.map(([, , body]) => body.filter((b) => b !== 13));
  const hash = await crypto.subtle.digest('SHA-256', await new Blob(parts).arrayBuffer());
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 12);
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => (k.startsWith('badminton-shell-') && k !== CACHE) || (k.startsWith('tobgan-art-') && k !== ART_CACHE)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const isShell = (url) => url.origin === self.location.origin || url.href.startsWith(SDK);

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (!isShell(url)) return; // Firestore / Auth / อื่น ๆ → ปล่อยผ่านตามปกติ
  // หน้าอื่นในโดเมน (เช่น docs/) ไม่ใช่ตัวแอป → ปล่อยผ่าน ห้ามเก็บทับ index.html
  if (req.mode === 'navigate' && !HOME.includes(url.pathname)) return;
  if (url.pathname.startsWith(ART_PATH)) return event.respondWith(artFirst(req));
  event.respondWith(DEV ? networkFirst(req) : cacheFirst(req));
});

const ART_PATH = new URL('img/court/', self.location.href).pathname;

/** ภาพไม่เคยถูกแก้ทับชื่อเดิม → มีในเครื่องแล้วไม่ต้องถามเน็ตอีก */
async function artFirst(req) {
  const cache = await caches.open(ART_CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.status === 200) await cache.put(req, res.clone()).catch(() => {});   // ที่เก็บเต็ม = ใช้ภาพได้แต่ไม่จำ
  return res;
}

const HOME = ['./', 'index.html'].map((u) => new URL(u, self.location.href).pathname);

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req.mode === 'navigate' ? 'index.html' : req, { ignoreSearch: true });
  return hit ?? networkFirst(req);
}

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
