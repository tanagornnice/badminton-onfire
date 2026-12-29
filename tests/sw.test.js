// Unit test: sw.js ต้อง cache ไฟล์แอปครบทุกไฟล์ (กันลืมเพิ่มไฟล์ใหม่) — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildOf, stamped } from '../scripts/stamp-sw.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8');
const shell = [...sw.match(/const SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

function walk(dir) {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]);
}

describe('sw.js SHELL', () => {
  it('มีไฟล์ .js/.css/.png/.svg/.woff2 ของแอปครบ', () => {
    const files = ['js', 'css', 'icons', 'fonts'].flatMap(walk)
      .map((f) => relative('.', f).split(sep).join('/'))
      .filter((f) => /\.(js|css|png|svg|woff2)$/.test(f));
    const missing = files.filter((f) => !shell.includes(f));
    assert.deepEqual(missing, [], `ยังไม่อยู่ใน SHELL: ${missing.join(', ')}`);
  });
  it('BUILD ตรงกับไฟล์ปัจจุบัน (ไม่ตรง = ผู้ใช้จะไม่ได้ของใหม่ → รัน npm run stamp)', () => {
    assert.equal(sw.match(/const BUILD = '([^']*)';/)[1], buildOf(sw));
  });
  it('เลขเวอร์ชันที่ผู้ใช้เห็น (index.html) ตรงกับชื่อชุดไฟล์ใน sw.js', () => {
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    assert.equal(sw.match(/`badminton-shell-v(\d+)-/)[1], html.match(/<meta name="app-version" content="(\d+)">/)[1]);
  });
  it('npm run stamp ตั้งเลขเวอร์ชันใน sw.js ตาม index.html ให้เอง', () => {
    const out = stamped("const BUILD = 'x';\nconst CACHE = `badminton-shell-v70-${BUILD}`;", '<meta name="app-version" content="99">', 'abc');
    assert.equal(out, "const BUILD = 'abc';\nconst CACHE = `badminton-shell-v99-${BUILD}`;");
  });
  it('ลายนิ้วมือ: เปลี่ยนเนื้อไฟล์ = เปลี่ยน, ต่างแค่ \\r = เท่าเดิม', () => {
    const one = "const SHELL = [\n'./',\n'a.js',\n];";
    const of = (text) => buildOf(one, () => Buffer.from(text));
    assert.equal(of('a\r\nb'), of('a\nb'));
    assert.notEqual(of('a\nb'), of('a\nc'));
  });
  it('ทุกไฟล์ใน SHELL มีอยู่จริง', () => {
    const local = shell.filter((u) => !u.startsWith('http') && u !== './');
    const gone = local.filter((u) => !existsSync(join(ROOT, u)));
    assert.deepEqual(gone, []);
  });
  it('มี index.html, manifest และ Firebase SDK เวอร์ชันเดียวกับ js/firebase.js', () => {
    assert.ok(shell.includes('index.html') && shell.includes('manifest.webmanifest'));
    const ver = readFileSync(join(ROOT, 'js/firebase.js'), 'utf8').match(/firebasejs\/([\d.]+)\//)[1];
    assert.ok(sw.includes(`firebasejs/${ver}/`), `sw.js ต้องใช้ SDK ${ver}`);
  });
});

describe('หน้าที่คนนอกแอปเห็น', () => {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  const meta = (p) => html.match(new RegExp(`<meta property="${p}" content="([^"]+)">`))?.[1];
  const HOME = 'https://tanagornnice.github.io/badminton-onfire/';

  it('ตัวอย่างลิงก์: มีชื่อ คำอธิบาย และภาพที่อยู่เต็มซึ่งมีไฟล์จริง ขนาดตรงกับที่บอก', () => {
    assert.ok(meta('og:title') && meta('og:description'));
    const url = meta('og:image');
    assert.ok(url.startsWith(HOME), 'ต้องเป็นที่อยู่เต็ม');
    const jpg = readFileSync(join(ROOT, url.slice(HOME.length)));
    let at = 2;   // JPEG: ไล่หาส่วน SOF ที่บอกขนาดภาพ
    while (!(jpg[at + 1] >= 0xc0 && jpg[at + 1] <= 0xc3)) at += 2 + jpg.readUInt16BE(at + 2);
    assert.deepEqual([jpg.readUInt16BE(at + 7), jpg.readUInt16BE(at + 5)], [1200, 630]);
    assert.deepEqual([meta('og:image:width'), meta('og:image:height')], ['1200', '630']);
    assert.ok(jpg.length < 300 * 1024, 'ภาพใหญ่เกินไป');
  });
  it('404.html: ที่อยู่ทุกอันนับจากราก (หน้าผิดอยู่ลึกกี่ชั้นก็ได้) ไฟล์มีจริง และมีทางไปหน้าแรก', () => {
    const page = readFileSync(join(ROOT, '404.html'), 'utf8');
    const urls = [...page.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(urls.includes('/badminton-onfire/'));
    for (const u of urls) {
      assert.ok(u.startsWith('/badminton-onfire/'), u);
      assert.ok(existsSync(join(ROOT, u.slice('/badminton-onfire/'.length))), u);
    }
  });
});
