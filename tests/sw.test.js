// Unit test: sw.js ต้อง cache ไฟล์แอปครบทุกไฟล์ (กันลืมเพิ่มไฟล์ใหม่) — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildOf } from '../scripts/stamp-sw.js';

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
