// วาด QR เป็น SVG (ใช้ qrcode-generator ที่เก็บไว้ใน js/vendor — ไม่โหลดจาก CDN)
import qrcode from './vendor/qrcode-generator-2.0.4.js';

/** text → ตาราง boolean[][] (true = จุดดำ); error correction 'M' */
export function qrMatrix(text) {
  const qr = qrcode(0, 'M'); // 0 = เลือกขนาดอัตโนมัติ
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}

/** สร้าง <svg> ของ QR (มีขอบขาว 4 ช่องตามมาตรฐาน) — ใช้ใน browser เท่านั้น */
export function qrSvg(text, { size = 240, label = 'QR code' } = {}) {
  const m = qrMatrix(text);
  const quiet = 4;
  const n = m.length + quiet * 2;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${n} ${n}`);
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label);
  svg.setAttribute('shape-rendering', 'crispEdges');
  const bg = document.createElementNS(NS, 'rect');
  bg.setAttribute('width', n);
  bg.setAttribute('height', n);
  bg.setAttribute('fill', '#fff');
  svg.append(bg);
  // รวมจุดเป็น path เดียว (เบากว่าทำ rect ทีละจุด)
  let d = '';
  m.forEach((row, r) => row.forEach((dark, c) => { if (dark) d += `M${c + quiet} ${r + quiet}h1v1h-1z`; }));
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', d);
  path.setAttribute('fill', '#000');
  svg.append(path);
  return svg;
}
