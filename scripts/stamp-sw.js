// ประทับลายนิ้วมือของไฟล์แอปทั้งหมดลงใน sw.js (const BUILD) — รันหลังแก้ไฟล์แอปทุกครั้ง: npm run stamp
// แอปเปิดจากสำเนาในเครื่องก่อน: ถ้า BUILD ไม่เปลี่ยน ผู้ใช้จะไม่ได้ไฟล์ใหม่ (tests/sw.test.js ฟ้องถ้าลืม)
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (f) => fileURLToPath(new URL(`../${f}`, import.meta.url));

export const shellFiles = (sw) => [...sw.match(/const SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)]
  .map((m) => m[1]).filter((f) => f !== './');

/** วิธีคิดต้องตรงกับ fingerprint() ใน sw.js: ต่อทุกไฟล์ตามลำดับ SHELL ไม่นับ \r (git แปลงท้ายบรรทัดต่างกันแต่ละเครื่อง) */
export function buildOf(sw, read = (f) => readFileSync(at(f))) {
  const hash = createHash('sha256');
  for (const f of shellFiles(sw)) hash.update(read(f).filter((b) => b !== 13));
  return hash.digest('hex').slice(0, 12);
}

/** sw.js ที่ตั้ง BUILD และเลขเวอร์ชัน (จาก index.html) แล้ว */
export const stamped = (sw, html, build) => sw
  .replace(/const BUILD = '[^']*';/, `const BUILD = '${build}';`)
  .replace(/`badminton-shell-v\d+-/, `\`badminton-shell-v${html.match(/<meta name="app-version" content="(\d+)">/)[1]}-`);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const sw = readFileSync(at('sw.js'), 'utf8');
  const build = buildOf(sw);
  writeFileSync(at('sw.js'), stamped(sw, readFileSync(at('index.html'), 'utf8'), build));
  console.log('BUILD', build);
}
