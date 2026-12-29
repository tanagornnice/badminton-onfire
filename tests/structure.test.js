// Unit test: โครงสร้างโค้ดที่พังเงียบ ๆ ได้ — โค้ดแอดมินไม่ปนกับของสมาชิก + สีอยู่ในชุดกลางที่เดียว — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (f) => readFileSync(ROOT + f, 'utf8');
const importsOf = (f) => [...read(f).matchAll(/^\s*(?:import|export)\b[^;]*?from\s*'(\.[^']+)'/gm)].map((m) => posix.join(posix.dirname(f), m[1]));
function reach(root) {
  const seen = new Set();
  const queue = [root];
  while (queue.length) {
    const f = queue.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    queue.push(...importsOf(f));
  }
  return seen;
}

describe('โค้ดแอดมินแยกจากของสมาชิก', () => {
  it('ไฟล์ที่ทุกคนโหลดตอนเปิดแอป ไม่มีหน้าจัดการปน', () => {
    const files = [...reach('js/app.js')];
    assert.ok(files.length > 50, 'ต้องไล่ import ได้จริง');
    assert.deepEqual(files.filter((f) => /^js\/views\/admin/.test(f)), []);
  });
  it('ชื่อหน้าที่ app.js เรียก มีใน admin-all.js ครบ', () => {
    const names = [...read('js/app.js').matchAll(/adminView\('(\w+)'\)/g)].map((m) => m[1]);
    const exported = [...read('js/views/admin-all.js').matchAll(/export \{([^}]+)\}/g)].flatMap((m) => m[1].split(',').map((x) => x.trim()));
    assert.ok(names.length >= 8);
    assert.deepEqual(names.filter((n) => !exported.includes(n)), []);
  });
});

describe('ชื่อคอร์ท', () => {
  it('ทุกที่ใช้ชื่อที่แอดมินตั้ง (js/courts.js) ไม่เขียนเลขคอร์ทตรง ๆ', () => {
    const files = readdirSync(ROOT + 'js', { recursive: true }).map((f) => 'js/' + f.replaceAll('\\', '/')).filter((f) => f.endsWith('.js') && f !== 'js/courts.js');
    const raw = files.flatMap((f) => (read(f).match(/คอร์ท ?\$\{(?!formatBaht)[^}]*\}/g) || []).map((c) => `${f} ${c}`));
    assert.deepEqual(raw, []);
  });
});

describe('สีอยู่ในชุดกลาง (:root ใน css/app.css)', () => {
  const css = read('css/app.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const [, root] = css.match(/:root \{([\s\S]*?)\}/);
  const tokens = new Set([...root.matchAll(/(--[\w-]+):/g)].map((m) => m[1]));
  const files = readdirSync(ROOT + 'js', { recursive: true }).map((f) => 'js/' + f.replaceAll('\\', '/')).filter((f) => f.endsWith('.js'));

  it('นอก :root ไม่มีค่าสีเขียนตรง ๆ', () => {
    const rest = css.replace(root, '');
    assert.deepEqual(rest.match(/:[^;{}]*(#[0-9a-f]{3,8}\b|rgba?\(|hsla?\()[^;{}]*/gi) || [], []);
  });
  it('ไฟล์ js ไม่มีค่าสีเขียนตรง ๆ', () => {
    // QR ต้องขาว-ดำล้วนให้สแกนติด, รูปถ่ายพื้นใสรองด้วยขาวก่อนเป็น JPEG — ไม่ใช่สีของแอป
    const plain = ['js/qr.js', 'js/qr-image.js', 'js/photo.js'];
    const found = files.filter((f) => !plain.includes(f) && !f.startsWith('js/vendor/')).flatMap((f) => (read(f).match(/['"`](#[0-9a-f]{3}|#[0-9a-f]{6}|rgba?\([^'"`]*)['"`]/gi) || []).map((c) => `${f} ${c}`));
    assert.deepEqual(found, []);
  });
  it('สีที่เรียกด้วย token() และ var() มีอยู่จริง', () => {
    const used = [...files.flatMap((f) => [...read(f).matchAll(/(?:token|color)\('(--[\w-]+)'\)/g)]), ...css.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1]);
    // ตัวแปรที่ตั้งเฉพาะจุดใน css หรือจาก js (เช่น --cols ของจอข้างสนาม)
    const own = new Set([css, ...files.map(read)].flatMap((t) => [...t.matchAll(/(--[\w-]+)['"]?\s*[:,]/g)]).map((m) => m[1]));
    assert.deepEqual([...new Set(used)].filter((n) => !tokens.has(n) && !own.has(n)), []);
  });
});
