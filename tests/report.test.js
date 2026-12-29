// Unit test: js/report.js — ข้อความที่สมาชิกส่งให้แอดมิน (แจ้งปัญหา / ขอลบข้อมูล) — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { lastPage, removeRequest, reportText, visited } from '../js/report.js';

const at = Date.UTC(2026, 11, 29, 13, 14);   // 20:14 ที่กรุงเทพฯ
const base = { what: ' กดจบเกมแล้วคอร์ทไม่ว่าง ', page: 'คิวสด', at, app: 'เวอร์ชัน 72 · iPhone · เปิดใน LINE' };

describe('ข้อความแจ้งปัญหา', () => {
  it('อาการ หน้า เวลากรุงเทพฯ เวอร์ชัน และข้อผิดพลาดล่าสุดพร้อมเวลา', () => {
    assert.equal(reportText({ ...base, error: { at: at - 120000, text: 'ฐานข้อมูลไม่อนุญาต' } }),
      'แจ้งปัญหาแอป ตบกัน\nกดจบเกมแล้วคอร์ทไม่ว่าง\n\nหน้า: คิวสด · 29 ธ.ค. 20:14\nเวอร์ชัน 72 · iPhone · เปิดใน LINE\nข้อผิดพลาดล่าสุด: ฐานข้อมูลไม่อนุญาต (29 ธ.ค. 20:12)');
  });
  it('ไม่มีข้อผิดพลาด / ไม่รู้หน้า → ไม่มีบรรทัดหรือช่องว่างค้าง', () => {
    assert.equal(reportText({ ...base, page: null, error: undefined }),
      'แจ้งปัญหาแอป ตบกัน\nกดจบเกมแล้วคอร์ทไม่ว่าง\n\nเวลา 29 ธ.ค. 20:14\nเวอร์ชัน 72 · iPhone · เปิดใน LINE');
  });
  it('เที่ยงคืนเป็น 00:05 ไม่ใช่ 24:05', () => {
    assert.match(reportText({ ...base, at: Date.UTC(2026, 11, 31, 17, 5) }), /1 ม\.ค\. 00:05/);
  });
});

describe('หน้าที่ใช้อยู่ก่อนมาแจ้งปัญหา', () => {
  it('จำหน้าล่าสุด ไม่นับทางผ่านมาหน้าแจ้งปัญหา และเก็บแค่ชื่อหน้า ไม่เก็บรหัสรอบ', () => {
    assert.equal(lastPage(), null);
    visited('/me');
    assert.equal(lastPage(), 'โปรไฟล์');
    for (const p of ['/s/SECRETROUND/queue', '/me', '/help', '/help/report', '/privacy']) visited(p);
    assert.equal(lastPage(), 'คิวสด');
    visited('/');
    assert.equal(lastPage(), 'หน้าแรก');
  });
});

describe('ขอลบข้อมูล', () => {
  it('บอกชื่อ ก๊วน และทางไปปุ่มของแอดมิน', () => {
    const t = removeRequest('ผู้เล่น3', 'ก๊วนตัวอย่าง');
    for (const s of ['ขอลบข้อมูล', 'ผู้เล่น3', 'ก๊วนตัวอย่าง', 'ลบข้อมูลสมาชิก']) assert.ok(t.includes(s), s);
  });
  it('ยังไม่รู้ว่าเป็นใคร → ให้พิมพ์ชื่อเอง', () => {
    assert.match(removeRequest(null, null), /ชื่อในก๊วน: \(พิมพ์ชื่อของคุณ\)/);
  });
});
