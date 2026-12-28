// ความสูงจริงของหัวจอและแถบล่าง (เมนู + แถบส้ม) → ตัวแปร CSS
// ตัวหนังสือใหญ่ทำให้แถบสูงขึ้น: เนื้อหา แถบส้ม toast และระยะเลื่อนตอนโฟกัส ต้องเผื่อตามจริง (ค่าเริ่มต้นอยู่ใน css/app.css)
export function trackBars(tabbar, outlet, topbar) {
  const root = document.documentElement.style;
  let bar = null;
  const size = new ResizeObserver(() => {
    if (topbar.offsetHeight) root.setProperty('--topbar-h', `${topbar.offsetHeight}px`);
    if (tabbar.offsetHeight) root.setProperty('--tabbar-h', `${tabbar.offsetHeight}px`);
    if (bar?.offsetHeight) root.setProperty('--mebar-h', `${bar.offsetHeight}px`);
  });
  size.observe(topbar);
  size.observe(tabbar);
  // แถบส้มถูกวาดใหม่ทุกครั้งที่ข้อมูลเปลี่ยน → ตามตัวล่าสุด
  new MutationObserver(() => {
    const now = outlet.querySelector('.mebar');
    if (now === bar) return;
    if (bar) size.unobserve(bar);
    bar = now;
    if (bar) size.observe(bar);
  }).observe(outlet, { childList: true, subtree: true });
}
