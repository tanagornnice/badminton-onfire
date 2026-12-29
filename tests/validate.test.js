// Unit tests: js/validate.js — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateMemberName, validatePromptpayPhone, validateCapacity, validateGroupName, validateUid,
  validateSession, validateGuestName, validateNote,
} from '../js/validate.js';

describe('validateSession', () => {
  const ok = { date: '2026-12-13', startTime: '17:00', endTime: '19:00', venue: 'สปอร์ตทาวน์', courts: '2', capacity: '12' };
  it('ข้อมูลครบผ่าน', () => assert.equal(validateSession(ok), null));
  it('ขาดวันที่ / เวลา / สนาม ไม่ผ่าน', () => {
    assert.ok(validateSession({ ...ok, date: '' }));
    assert.ok(validateSession({ ...ok, startTime: '' }));
    assert.ok(validateSession({ ...ok, venue: '  ' }));
  });
  it('เวลาจบต้องหลังเวลาเริ่ม', () => {
    assert.match(validateSession({ ...ok, endTime: '17:00' }), /หลังเวลาเริ่ม/);
    assert.match(validateSession({ ...ok, endTime: '16:00' }), /หลังเวลาเริ่ม/);
  });
  it('คอร์ท 1–2 เท่านั้น, capacity ใช้กติกาเดียวกับ config', () => {
    assert.equal(validateSession({ ...ok, courts: 1 }), null);
    assert.ok(validateSession({ ...ok, courts: '3' }));
    assert.ok(validateSession({ ...ok, capacity: '2' }));
  });
  it('ชื่อคอร์ทไม่บังคับ แต่ถ้าใส่ต้องถูกกติกา; เปิดคอร์ทเดียวไม่สนช่องที่สอง', () => {
    assert.equal(validateSession({ ...ok, courtNames: ['5', ''] }), null);
    assert.match(validateSession({ ...ok, courtNames: ['5', '5'] }), /ซ้ำกัน/);
    assert.equal(validateSession({ ...ok, courts: '1', courtNames: ['5', '5'] }), null);
  });
});

describe('validateGuestName / validateNote', () => {
  it('ชื่อแขก: มีช่องว่างได้, ห้ามว่าง, ≤ 30', () => {
    assert.equal(validateGuestName('เพื่อน รุ่ง'), null);
    assert.ok(validateGuestName(' '));
    assert.ok(validateGuestName('ก'.repeat(31)));
  });
  it('หมายเหตุ ≤ 30 (นับหลัง trim)', () => {
    assert.equal(validateNote(''), null);
    assert.equal(validateNote(` ${'x'.repeat(30)} `), null);
    assert.ok(validateNote('x'.repeat(31)));
  });
});
import { parseLineList } from '../js/line-text.js';

const MEMBERS = [{ id: 'm1', name: 'รุ่ง' }, { id: 'm2', name: 'มุก' }];

describe('validateMemberName', () => {
  it('ชื่อปกติผ่าน (trim ให้)', () => {
    assert.equal(validateMemberName('  เพชรชมพู ', MEMBERS), null);
  });
  it('ว่าง / ยาวเกิน 30 ไม่ผ่าน', () => {
    assert.match(validateMemberName('  ', MEMBERS), /ใส่ชื่อ/);
    assert.match(validateMemberName('ก'.repeat(31), MEMBERS), /ยาวเกิน/);
  });
  it('มีช่องว่างไม่ผ่าน — เพราะ parse จาก LINE ใช้คำแรกเป็นชื่อ จะจับคู่ไม่ได้', () => {
    assert.match(validateMemberName('พี่ รุ่ง', MEMBERS), /ช่องว่าง/);
    // ยืนยันเหตุผล: ชื่อที่มีช่องว่างจะจับคู่จาก LINE ไม่ได้จริง
    const [item] = parseLineList('1. พี่ รุ่ง', [{ id: 'x', name: 'พี่ รุ่ง' }]);
    assert.equal(item.memberId, null);
  });
  it('ขึ้นต้นด้วยตัวเลขไม่ผ่าน (parse จาก LINE จะข้ามบรรทัดนี้)', () => {
    assert.match(validateMemberName('9ทอง', MEMBERS), /ตัวเลข/);
  });
  it('ชื่อซ้ำไม่ผ่าน แต่แก้ชื่อตัวเองเป็นชื่อเดิมได้', () => {
    assert.match(validateMemberName('มุก', MEMBERS), /อยู่แล้ว/);
    assert.equal(validateMemberName('มุก', MEMBERS, 'm2'), null);
  });
});

describe('validatePromptpayPhone', () => {
  it('10 หลักขึ้นต้น 0 ผ่าน (มีขีด/ช่องว่างได้) / ว่างได้', () => {
    assert.equal(validatePromptpayPhone('0812345678'), null);
    assert.equal(validatePromptpayPhone('081-234-5678'), null);
    assert.equal(validatePromptpayPhone(''), null);
  });
  it('รูปแบบอื่นไม่ผ่าน (รวมเลขบัตรประชาชน 13 หลัก)', () => {
    for (const bad of ['812345678', '08123456789', '1234567890123', '08x2345678']) {
      assert.ok(validatePromptpayPhone(bad), bad);
    }
  });
});

describe('validateCapacity / validateGroupName / validateUid', () => {
  it('capacity 4–40 จำนวนเต็ม', () => {
    assert.equal(validateCapacity('12'), null);
    for (const bad of ['3', '41', '12.5', 'abc', '']) assert.ok(validateCapacity(bad), bad);
  });
  it('ชื่อก๊วน', () => {
    assert.equal(validateGroupName('สปอร์ตทาวน์'), null);
    assert.ok(validateGroupName(' '));
    assert.ok(validateGroupName('ก'.repeat(41)));
  });
  it('UID', () => {
    assert.equal(validateUid('DuXJyH4BITlUwrn23X7R1rtYPDu5'), null);
    assert.ok(validateUid(''));
    assert.ok(validateUid('abc def ghi jkl'));
    assert.match(validateUid('DuXJyH4BITlUwrn23X7R1rtYPDu5', [{ id: 'DuXJyH4BITlUwrn23X7R1rtYPDu5' }]), /อยู่แล้ว/);
  });
});
