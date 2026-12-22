import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { byThaiName } from '../js/names.js';

const sorted = (names) => names.map((name) => ({ name })).sort(byThaiName).map((m) => m.name);

describe('เรียงชื่อ', () => {
  it('ตัวเลขในชื่อเรียงตามค่า ไม่ใช่ตามตัวอักษร', () => {
    assert.deepEqual(sorted(['คน10', 'คน2', 'คน1', 'คน11']), ['คน1', 'คน2', 'คน10', 'คน11']);
  });
  it('ชื่อไทยเรียงตามพจนานุกรม (สระหน้าไม่นำพยัญชนะ)', () => {
    assert.deepEqual(sorted(['เขียว', 'กบ', 'แก้ว', 'ขวด']), ['กบ', 'แก้ว', 'ขวด', 'เขียว']);
  });
});
