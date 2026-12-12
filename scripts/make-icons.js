// สร้างไอคอนแอป (ลูกขนไก่สีขาวบนพื้น teal #0f766e) เป็น PNG — ไม่มี dependency
// วาดเองด้วยรูปทรงเรขาคณิต (ไม่ใช้ฟอนต์ emoji เพื่อเลี่ยงเรื่องลิขสิทธิ์ glyph)
// รัน: node scripts/make-icons.js → icons/icon-180.png, icon-192.png, icon-512.png
// รูปอยู่ในวงกลางราว 70% ของภาพ → ใช้เป็น maskable icon ได้ (safe zone 80%)
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BG = [0x0f, 0x76, 0x6e];
const WHITE = [0xff, 0xff, 0xff];
const SS = 4; // supersampling ต่อแกน (ขอบเนียน)
const TILT = (-25 * Math.PI) / 180;

// พิกัดหน่วย 0..1 (y ลง) — หมุนรอบจุดกลางก่อนเช็ครูปทรง
function colorAt(x, y) {
  const cx = 0.5, cy = 0.5;
  const dx = x - cx, dy = y - cy;
  const ux = cx + dx * Math.cos(TILT) - dy * Math.sin(TILT);
  const uy = cy + dx * Math.sin(TILT) + dy * Math.cos(TILT);

  // หัวจุก (ครึ่งวงกลมด้านล่าง + แถบ)
  const corkY = 0.66, corkR = 0.105;
  if (uy >= corkY && (ux - 0.5) ** 2 + (uy - corkY) ** 2 <= corkR ** 2) return WHITE;
  if (uy >= corkY - 0.045 && uy < corkY && Math.abs(ux - 0.5) <= corkR) return WHITE;

  // กระโปรงขนนก: สี่เหลี่ยมคางหมูกว้างขึ้นด้านบน
  const top = 0.17, bottom = corkY - 0.075;
  if (uy >= top && uy <= bottom) {
    const t = (bottom - uy) / (bottom - top); // 0 ล่าง → 1 บน
    const half = 0.075 + t * 0.155;
    if (Math.abs(ux - 0.5) <= half) {
      // เส้นขนนก (สีพื้น) 4 เส้น + ขอบบนเป็นหยัก
      for (const k of [-0.6, -0.2, 0.2, 0.6]) {
        if (Math.abs(ux - (0.5 + k * half)) < 0.011) return BG;
      }
      const scallop = 0.025 * Math.abs(Math.sin(((ux - 0.5) / half) * Math.PI * 2.5));
      if (uy < top + scallop) return BG;
      return WHITE;
    }
  }
  return BG;
}

function render(size) {
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let py = 0; py < size; py++) {
    raw[py * (size * 3 + 1)] = 0; // filter: none
    for (let px = 0; px < size; px++) {
      const acc = [0, 0, 0];
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const c = colorAt((px + (sx + 0.5) / SS) / size, (py + (sy + 0.5) / SS) / size);
          acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2];
        }
      }
      const o = py * (size * 3 + 1) + 1 + px * 3;
      for (let i = 0; i < 3; i++) raw[o + i] = Math.round(acc[i] / (SS * SS));
    }
  }
  return png(size, size, raw);
}

// ---- PNG encoder (RGB 8-bit) ----
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, raw) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0; // 8-bit RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const outDir = fileURLToPath(new URL('../icons/', import.meta.url));
mkdirSync(outDir, { recursive: true });
for (const size of [180, 192, 512]) {
  const buf = render(size);
  writeFileSync(`${outDir}icon-${size}.png`, buf);
  console.log(`icons/icon-${size}.png  ${buf.length} bytes`);
}
