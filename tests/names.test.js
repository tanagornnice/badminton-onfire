import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { byThaiName, isLongName } from '../js/names.js';

const sorted = (names) => names.map((name) => ({ name })).sort(byThaiName).map((m) => m.name);

describe('เรียงชื่อ', () => {
  it('ตัวเลขในชื่อเรียงตามค่า ไม่ใช่ตามตัวอักษร', () => {
    assert.deepEqual(sorted(['คน10', 'คน2', 'คน1', 'คน11']), ['คน1', 'คน2', 'คน10', 'คน11']);
  });
  it('ชื่อไทยเรียงตามพจนานุกรม (สระหน้าไม่นำพยัญชนะ)', () => {
    assert.deepEqual(sorted(['เขียว', 'กบ', 'แก้ว', 'ขวด']), ['กบ', 'แก้ว', 'ขวด', 'เขียว']);
  });
});

it('ชื่อยาว: นับตัวอักษรที่กินที่จริง ไม่นับสระบน–ล่างและวรรณยุกต์', () => {
  assert.equal(isLongName('ผู้เล่น10'), false);
  assert.equal(isLongName('สมเกียรติยศ'), true);
  assert.equal(isLongName('Alexandra'), true);
  assert.equal(isLongName('Somchai1'), false);
});
