// บันทึก QR เป็นรูป — จ่ายด้วยมือถือเครื่องเดียวกับที่เปิดหน้านี้: บันทึกรูป → เปิดแอปธนาคาร → สแกนจากรูป
import { qrMatrix } from './qr.js';
import { h } from './dom.js';
import { pngOf, saveImage } from './save-image.js';

/** วาดรูป PNG: ยอดเงิน + QR + บรรทัดใต้ QR */
async function drawPng({ payload, title, lines, name }) {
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
  return pngOf(canvas, name);
}

/** @param {{payload:string, title:string, lines:string[], name:string}} qr */
export async function saveQrImage(qr) {
  await saveImage(await drawPng(qr), {
    alt: `QR PromptPay ${qr.title}`,
    savedMsg: 'บันทึกรูป QR แล้ว — เปิดแอปธนาคารแล้วเลือกสแกนจากรูป',
  });
}
