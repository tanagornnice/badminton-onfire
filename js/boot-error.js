// แสดง error ที่ทำให้แอปเริ่มไม่ได้ (เช่น ยังไม่ใส่ Firebase config, เน็ตโหลด SDK ไม่ได้)
// แยกจาก index.html เพราะ Content-Security-Policy ไม่อนุญาตสคริปต์ที่เขียนในหน้าเว็บตรง ๆ
(function () {
  function showFatal(msg) {
    var el = document.getElementById('app');
    if (!el) return;
    el.textContent = '';
    var p = document.createElement('p');
    p.className = 'error';
    p.textContent = 'เปิดแอปไม่สำเร็จ: ' + msg;
    el.appendChild(p);
  }
  window.addEventListener('error', function (e) { showFatal(e.message); });
  window.addEventListener('unhandledrejection', function (e) {
    showFatal((e.reason && e.reason.message) || String(e.reason));
  });
})();
