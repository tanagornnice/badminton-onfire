// Unit test: js/help.js — ปุ่มที่วิธีใช้พูดถึงต้องมีอยู่จริงในแอป — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { HELP } from '../js/help.js';
import { ICONS } from '../js/icons.js';

const VIEWS = fileURLToPath(new URL('../js/', import.meta.url));
const code = readdirSync(VIEWS, { recursive: true }).map(String)
  .filter((f) => f.endsWith('.js') && !/^(help|vendor)/.test(f)).map((f) => readFileSync(VIEWS + f, 'utf8')).join('\n');

describe('วิธีใช้', () => {
  it('7 หัวข้อ มีเนื้อหาครบ', () => {
    assert.deepEqual(HELP.map((t) => t.title), ['ลงชื่อ', 'ถึงสนาม', 'จบเกมและสกอร์', 'จ่ายเงิน', 'เปลี่ยนมือถือ', 'อยู่หลายก๊วน', 'ติดตั้งบนหน้าโฮม']);
    for (const t of HELP) assert.ok(t.steps.length >= 2 && t.steps.every(Boolean), t.title);
  });
  it('ชื่อปุ่มใน “ ” ตรงกับปุ่มในแอปทุกตัวอักษร', () => {
    const labels = HELP.flatMap((t) => t.steps.flatMap((s) => [...s.matchAll(/“([^”]+)”/g)].map((m) => m[1])));
    assert.ok(labels.length >= 10);
    assert.deepEqual(labels.filter((l) => !code.includes(`'${l}'`)), []);
  });
  it('ไอคอนมีจริง', () => {
    assert.deepEqual(HELP.filter((t) => !ICONS[t.icon]).map((t) => t.title), []);
  });
});
