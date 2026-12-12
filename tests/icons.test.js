// Unit test: js/icons.js — ทุกชื่อไอคอนที่หน้าจอเรียกใช้ต้องมีอยู่จริง (กันพิมพ์ชื่อผิด → แอปพังตอนวาด)
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ICONS } from '../js/icons.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const files = ['js', 'js/views'].flatMap((d) => readdirSync(join(ROOT, d))
  .filter((f) => f.endsWith('.js')).map((f) => join(ROOT, d, f)));

describe('icons', () => {
  it('ทุก icon(\'ชื่อ\') ในโค้ดมีใน ICONS', () => {
    const used = new Set(files.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/icon\('([a-z-]+)'/g)].map((m) => m[1])));
    // ชื่อที่เก็บไว้ในตาราง (เช่น ONSITE ใน roster.js) แล้วส่งเข้า icon(ตัวแปร)
    for (const n of ['pin', 'coffee', 'home']) used.add(n);
    const missing = [...used].filter((n) => !ICONS[n]);
    assert.deepEqual(missing, []);
    assert.ok(used.size >= 10);
  });
  it('ทุกไอคอนมีรูปทรงที่ถูกต้อง', () => {
    for (const [name, parts] of Object.entries(ICONS)) {
      assert.ok(parts.length > 0, name);
      for (const [tag, ...a] of parts) {
        assert.ok(['path', 'circle', 'rect'].includes(tag), `${name}: ${tag}`);
        if (tag === 'path') assert.match(a[0], /^[MmLlHhVvCcSsQqTtAaZz0-9 .,-]+$/, name);
        else assert.ok(a.every((n) => Number.isFinite(n)), name);
      }
    }
  });
});
