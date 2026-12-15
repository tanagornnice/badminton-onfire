// ย่อรูปในเครื่องก่อนบันทึก: ครอปกลางเป็นจัตุรัส → JPEG 2 ขนาด
// วาดใหม่ผ่าน canvas = ข้อมูลที่ฝังในไฟล์เดิม (เช่น ตำแหน่งที่ถ่าย) ไม่ติดไปด้วย
import { cropSquare, THUMB, LARGE } from './profile.js';

function openImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    const settle = (fn, value) => { URL.revokeObjectURL(url); fn(value); };
    img.onload = () => (img.naturalWidth && img.naturalHeight
      ? settle(resolve, img) : settle(reject, new Error('เปิดรูปนี้ไม่ได้ ลองเลือกรูปอื่น')));
    img.onerror = () => settle(reject, new Error('เปิดรูปนี้ไม่ได้ ลองเลือกรูปอื่น'));
    img.src = url;
  });
}

function shrink(img, { size, max }) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';   // รูปพื้นโปร่งใส → พื้นขาว (JPEG ไม่มีโปร่งใส)
  ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingQuality = 'high';
  const { sx, sy, side } = cropSquare(img.naturalWidth, img.naturalHeight);
  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
  for (let q = 8; q >= 3; q--) {
    const data = canvas.toDataURL('image/jpeg', q / 10);
    if (data.length <= max) return data;
  }
  throw new Error('รูปนี้ใหญ่เกินไป ลองเลือกรูปอื่น');
}

/** @returns {Promise<{ thumb: string, large: string }>} data URL แบบ JPEG */
export async function readPhoto(file) {
  const img = await openImage(file);
  return { thumb: shrink(img, THUMB), large: shrink(img, LARGE) };
}
