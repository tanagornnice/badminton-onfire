// error ที่ไม่มีใครรับ: แอปยังเริ่มไม่ได้ → หน้า "เปิดแอปไม่สำเร็จ", แอปเปิดอยู่แล้ว → เนื้อหาเดิมอยู่ครบ แจ้ง js/app.js ให้ขึ้นแถบ
// เป็นสคริปต์ธรรมดา ไม่ import อะไร: ต้องทำงานได้แม้โมดูลของแอปโหลดไม่ขึ้น
// แยกจาก index.html เพราะ Content-Security-Policy ไม่อนุญาตสคริปต์ที่เขียนในหน้าเว็บตรง ๆ
(function () {
  var KEY = 'badminton.errors';
  var KEEP = 5;
  var SLOW_MS = 20000;
  var SDK = 'https://www.gstatic.com/firebasejs/';

  // js/app.js ตั้ง started = true เมื่อหน้าแรกวาดแล้ว
  var api = window.appErrors = { started: false, list: list, note: note, info: info, report: report };

  function list() {
    try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; }
  }
  /** ตัดส่วนท้ายของที่อยู่ออก (อาจมีรหัสเชิญ รหัสรอบ รหัสสมาชิก หรือรหัสเครื่อง) */
  function clean(text) {
    return String(text).replace(/(https?:\/\/[^\s?#]+)[?#]\S*/g, '$1').replace(/(\/documents\/\w+)\/\S+/g, '$1/…').slice(0, 200);
  }
  function note(text) {
    var all = list().concat({ at: Date.now(), text: clean(text) }).slice(-KEEP);
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { api.list = function () { return all; }; }
  }

  function version() {
    var m = document.querySelector('meta[name="app-version"]');
    return m ? m.content : '-';
  }
  function device() {
    var ua = navigator.userAgent;
    var kind = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad'
      : /Android/.test(ua) ? 'Android' : 'คอมพิวเตอร์';
    var home = navigator.standalone || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    return kind + ' · ' + (/\bLine\//i.test(ua) ? 'เปิดใน LINE' : home ? 'เปิดจากหน้าโฮม' : 'เปิดในเบราว์เซอร์');
  }
  function info() { return 'เวอร์ชัน ' + version() + ' · ' + device(); }
  /** ข้อความแจ้งปัญหา — ห้ามมีชื่อ รหัสเครื่อง หรือลิงก์ */
  function report() {
    var last = api.list().slice(-1)[0];
    return ['แจ้งปัญหาแอป ตบกัน', '(พิมพ์อาการที่เจอตรงนี้)', '', info(),
      last ? 'ข้อผิดพลาดล่าสุด: ' + last.text : ''].join('\n').trim();
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }
  function page(title, body, detail) {
    var app = document.getElementById('app');
    if (!app) return;
    var band = el('div', 'band'), sheet = el('div', 'sheet boot-error');
    band.append(el('h1', 'band-mid', title));
    var retry = el('button', 'btn block', 'ลองใหม่');
    retry.addEventListener('click', function () { location.reload(); });
    var tell = el('a', 'btn secondary block', 'แจ้งปัญหาทาง LINE');
    tell.href = 'https://line.me/R/share?text=' + encodeURIComponent(report());
    sheet.append(el('p', '', body), retry, tell, el('p', 'muted small', (detail ? 'รายละเอียด: ' + clean(detail) + ' · ' : '') + 'เวอร์ชัน ' + version()));
    app.replaceChildren(band, sheet);
  }

  /** ที่มาของ error: 'own' = ของแอป, 'other' = สคริปต์ของที่อื่น (จำไว้แต่ไม่รบกวน), 'skip' = ไม่ใช่ปัญหา */
  function sourceOf(text, file, stack) {
    if (/^ResizeObserver loop/.test(text)) return 'skip';
    if (/^Script error\.?$/.test(text)) return 'other';
    // ตัดข้อความออกก่อน: อาจมีลิงก์เว็บอื่นอยู่ในข้อความ
    var from = file || (String(stack || '').replace(text, '').match(/[a-z-]+:\/\/[^\s)]+/) || [''])[0];
    // หน้าเว็บนี้ไม่มีสคริปต์ในตัว → ที่มาเป็นตัวหน้าเอง = แอปที่เปิดเว็บนี้แทรกเข้ามา
    if (from.indexOf(location.origin) === 0) return /\.js\b/.test(from) ? 'own' : 'other';
    if (!from || from.indexOf(SDK) === 0) return 'own';
    return /^https?:/.test(from) ? 'other' : 'skip';
  }
  function onError(text, file, stack) {
    var from = sourceOf(text, file, stack);
    if (from === 'skip') return;
    note(text);
    if (from === 'other') return;
    if (api.started) window.dispatchEvent(new window.CustomEvent('app-error'));
    else page('เปิดแอปไม่สำเร็จ', 'เน็ตอาจหลุดหรือช้า เช็กสัญญาณแล้วลองใหม่', text);
  }

  // capture: โหลดไฟล์สคริปต์ไม่ได้ = error เกิดที่แท็ก script และไม่ส่งต่อมาถึงหน้าต่าง
  window.addEventListener('error', function (e) {
    var tag = e.target && e.target.tagName;
    if (!tag) return onError(e.message, e.filename);
    if (tag === 'SCRIPT' && !api.started) onError('โหลดไฟล์แอปไม่ได้', e.target.src);
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    if (e.reason == null) return;
    // แอปและ Firebase โยน Error เสมอ ที่โยนเป็นข้อความเปล่าคือ reCAPTCHA หรือสคริปต์อื่น
    if (typeof e.reason !== 'object') return note(e.reason);
    onError(e.reason.message || String(e.reason), '', e.reason.stack);
  });
  setTimeout(function () {
    if (!api.started && !document.querySelector('.boot-error')) page('ยังเปิดไม่เสร็จ', 'เน็ตอาจช้า รอต่ออีกสักครู่ หรือกดลองใหม่');
  }, SLOW_MS);
})();
