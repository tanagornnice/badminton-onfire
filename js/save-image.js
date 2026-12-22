// บันทึก / แชร์รูปที่วาดในเครื่อง (QR จ่ายเงิน, รูปสรุปประจำเดือน)
import { h, toast } from './dom.js';
import { openDialog } from './dialogs.js';

const ua = () => navigator.userAgent;
export const inLine = () => /\bLine\//i.test(ua());
export const apple = () => /iPhone|iPad|iPod/.test(ua()) || (/Macintosh/.test(ua()) && navigator.maxTouchPoints > 1);
const filesOf = (img) => [new File([img.blob], img.name, { type: 'image/png' })];

/** canvas → { blob, url, name } */
export async function pngOf(canvas, name) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('สร้างรูปไม่สำเร็จ');
  return { blob, url: canvas.toDataURL('image/png'), name };
}

/** เบราว์เซอร์ในแอป LINE ดาวน์โหลดไฟล์ไม่ได้ → โชว์รูปให้กดค้างบันทึกเอง */
const holdToSave = (url, alt) => openDialog((done, close) => h('div', { class: 'stack' },
  h('h2', { class: 'app-dialog-title' }, 'แตะรูปค้างไว้ แล้วเลือกบันทึกรูป'),
  h('img', { class: 'qr-save', src: url, alt }),
  h('button', { class: 'btn secondary block', type: 'button', autofocus: true, onclick: close }, 'ปิด')));

/** เครื่องนี้เปิดหน้าแชร์พร้อมรูปได้ไหม */
export const canShareImage = (img) => !inLine() && Boolean(navigator.canShare?.({ files: filesOf(img) }));

/** เปิดหน้าแชร์ของเครื่อง → true = จบแล้ว (แชร์หรือผู้ใช้ปิดเอง), false = เปิดไม่ได้ */
export async function shareImage(img) {
  try { await navigator.share({ files: filesOf(img) }); return true; } catch (err) { return err?.name === 'AbortError'; }
}

function download(blob, name) {
  const href = URL.createObjectURL(blob);
  const a = h('a', { href, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10000);
}

/** บันทึกไฟล์ทั่วไป: iPhone/iPad ใช้หน้าต่างแชร์ ("บันทึกไปยังไฟล์") นอกนั้นดาวน์โหลด → false = ผู้ใช้ปิดเอง */
export async function saveFile(file) {
  if (apple() && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (err) { if (err?.name === 'AbortError') return false; }
  }
  download(file, file.name);
  return true;
}

/** บันทึกรูปลงเครื่องด้วยวิธีที่เครื่องนั้นทำได้ */
export async function saveImage(img, { alt, savedMsg }) {
  if (!inLine() && apple()) {
    // iPhone/iPad: หน้าต่างแชร์มี "บันทึกรูปภาพ" (ลิงก์ดาวน์โหลดจะไปอยู่ใน Files หาไม่เจอ)
    if (canShareImage(img) && await shareImage(img)) return;
  } else if (!inLine()) {
    download(img.blob, img.name);
    toast(savedMsg);
    return;
  }
  await holdToSave(img.url, alt);
}
