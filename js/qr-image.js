// บันทึก QR เป็นรูป — จ่ายด้วยมือถือเครื่องเดียวกับที่เปิดหน้านี้: บันทึกรูป → เปิดแอปธนาคาร → สแกนจากรูป
import { qrMatrix } from './qr.js';
import { h, toast } from './dom.js';
import { openDialog } from './dialogs.js';

/** วาดรูป PNG: ยอดเงิน + QR + บรรทัดใต้ QR */
async function drawPng({ payload, title, lines }) {
  const W = 720, PAD = 60, TOP = 130;
  const m = qrMatrix(payload);
  const cell = Math.floor((W - PAD * 2) / m.length);
  const size = cell * m.length;
  const left = Math.round((W - size) / 2);
  const canvas = h('canvas');
  canvas.width = W;
  canvas.height = TOP + size + 60 + lines.length * 42;
  const c = canvas.getContext('2d');
  c.fillStyle = '#fff';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = '#000';
  c.textAlign = 'center';
  c.font = '800 60px K2D, sans-serif';
  c.fillText(title, W / 2, 85, W - 40);
  m.forEach((row, r) => row.forEach((dark, k) => { if (dark) c.fillRect(left + k * cell, TOP + r * cell, cell, cell); }));
  c.font = '500 30px K2D, sans-serif';
  lines.forEach((t, i) => c.fillText(t, W / 2, TOP + size + 60 + i * 42, W - 40));
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return { blob, url: canvas.toDataURL('image/png') };
}

/** เบราว์เซอร์ในแอป LINE ดาวน์โหลดไฟล์ไม่ได้ → โชว์รูปให้กดค้างบันทึกเอง */
const holdToSave = (url, alt) => openDialog((done, close) => h('div', { class: 'stack' },
  h('h2', { class: 'app-dialog-title' }, 'แตะรูปค้างไว้ แล้วเลือกบันทึกรูป'),
  h('img', { class: 'qr-save', src: url, alt: `QR PromptPay ${alt}` }),
  h('button', { class: 'btn secondary block', type: 'button', autofocus: true, onclick: close }, 'ปิด')));

/** @param {{payload:string, title:string, lines:string[], name:string}} qr */
export async function saveQrImage(qr) {
  const { blob, url } = await drawPng(qr);
  const ua = navigator.userAgent;
  const inLine = /\bLine\//i.test(ua);
  const apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (!inLine && apple) {
    // iPhone/iPad: หน้าต่างแชร์มี "บันทึกรูปภาพ" (ลิงก์ดาวน์โหลดจะไปอยู่ใน Files หาไม่เจอ)
    const files = [new File([blob], qr.name, { type: 'image/png' })];
    if (navigator.canShare?.({ files })) {
      try { await navigator.share({ files }); return; } catch (err) { if (err?.name === 'AbortError') return; }
    }
  } else if (!inLine) {
    const href = URL.createObjectURL(blob);
    const a = h('a', { href, download: qr.name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 10000);
    toast('บันทึกรูป QR แล้ว — เปิดแอปธนาคารแล้วเลือกสแกนจากรูป');
    return;
  }
  await holdToSave(url, qr.title);
}
