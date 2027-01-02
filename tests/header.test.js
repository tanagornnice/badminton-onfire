// Unit test: js/header.js — บรรทัดย่อยบนหัวจอ + ปลายทางปุ่มจัดการ
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { roundLine, manageHref, pageName, pageTitle } from '../js/header.js';

const S = { id: 'a b', date: '2026-12-20', startTime: '17:00', endTime: '19:00' };

describe('roundLine', () => {
  it('ลิงก์ที่ตัวอักษรขาด (%E0%B8) → ว่าง ไม่พัง', () => {
    assert.equal(roundLine('/s/%E0%B8', { id: 'a', date: '2026-12-20', startTime: '17:00', endTime: '19:00' }), '');
  });
  it('หน้าของรอบนั้น (สมาชิกและ admin) → วันเวลา', () => {
    for (const p of ['/s/a%20b', '/s/a%20b/queue', '/admin/s/a%20b/queue']) {
      assert.equal(roundLine(p, S), 'อา. 20 ธ.ค. 17.00–19.00');
    }
  });
  it('หน้าอื่น / รอบอื่น / ยังไม่มีข้อมูล → ว่าง (ไม่โชว์วันเวลาของรอบเก่า)', () => {
    assert.equal(roundLine('/me', S), '');
    assert.equal(roundLine('/s/other/queue', S), '');
    assert.equal(roundLine('/s/a%20b', null), '');
  });
});

describe('manageHref', () => {
  it('หน้ารอบที่ดูแล → จัดการรอบนั้น', () => assert.equal(manageHref('/s/a%20b/queue', S, true), '#/admin/s/a%20b'));
  it('ไม่ได้ดูแลก๊วนนี้ / หน้าอื่น → หน้าจัดการก๊วน', () => {
    assert.equal(manageHref('/s/a%20b', S, false), '#/admin');
    assert.equal(manageHref('/me', S, true), '#/admin');
    assert.equal(manageHref('/s/other', S, true), '#/admin');
    assert.equal(manageHref('/admin/s/a%20b', S, true), '#/admin');
  });
  it('ดูแลก๊วนเดียว → ไปหน้าก๊วนนั้นเลย', () => {
    assert.equal(manageHref('/me', S, false, 'gB'), '#/admin/g/gB');
    assert.equal(manageHref('/admin/s/a%20b', S, true, 'gB'), '#/admin/g/gB');
    assert.equal(manageHref('/s/a%20b/queue', S, true, 'gB'), '#/admin/s/a%20b');
  });
  it('อยู่หน้าปลายทางแล้ว → ไม่มีปุ่ม', () => {
    assert.equal(manageHref('/admin', S, true), null);
    assert.equal(manageHref('/admin/g/gB', S, true, 'gB'), null);
    assert.equal(manageHref('/admin', null, false, 'gB'), null);   // กำลังพาไปหน้าก๊วน
    assert.equal(manageHref('/admin/g/gB', S, true), '#/admin');   // หลายก๊วน: กลับไปเลือกก๊วนได้
    assert.equal(manageHref('/admin/g/gB/members', S, true, 'gB'), '#/admin/g/gB');
  });
});

describe('pageTitle', () => {
  it('แต่ละหน้าชื่อไม่ซ้ำกัน', () => {
    assert.equal(pageTitle('/s/a/queue', 'ก๊วน ก'), 'คิวสด · ก๊วน ก · ตบกัน');
    assert.equal(pageTitle('/s/a/board', 'ก๊วน ก'), 'จอข้างสนาม · ก๊วน ก · ตบกัน');
    assert.equal(pageTitle('/admin/s/a/queue', 'ก๊วน ก'), 'จัดคิว · ก๊วน ก · ตบกัน');
    assert.equal(pageTitle('/admin/g/main/voice', 'ก๊วน ก'), 'เสียงเรียก · ก๊วน ก · ตบกัน');
    assert.equal(pageTitle('/g/main/stats/all', 'ตบกัน'), 'สถิติ · ตบกัน');
    assert.equal(pageTitle('/', 'ตบกัน'), 'ตบกัน');
    assert.deepEqual(['/help', '/help/report', '/privacy', '/me', '/'].map(pageName), ['วิธีใช้', 'แจ้งปัญหา', 'ข้อมูลของคุณ', 'โปรไฟล์', null]);
  });
});
