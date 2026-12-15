// Unit test: ตรรกะโปรไฟล์สมาชิก — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { initialOf, profileLine, validateProfile, cropSquare, canEditProfile } from '../js/profile.js';

describe('โปรไฟล์สมาชิก', () => {
  it('initialOf: ข้ามสระนำหน้า', () => {
    assert.equal(initialOf('เอ'), 'อ');
    assert.equal(initialOf('นก'), 'น');
    assert.equal(initialOf('bank'), 'B');
    assert.equal(initialOf('🏸นก'), '🏸');
    assert.equal(initialOf(''), '?');
  });
  it('profileLine: รวมเฉพาะข้อมูลที่มี', () => {
    assert.equal(profileLine({ hand: 'right', spot: 'front' }), 'ถนัดขวา · ชอบเล่นหน้าเน็ต');
    assert.equal(profileLine({ hand: '', spot: 'both' }), 'เล่นได้ทั้งหน้าและท้าย');
    assert.equal(profileLine(undefined), '');
  });
  it('validateProfile', () => {
    assert.equal(validateProfile({ bio: '', hand: '', spot: '' }), null);
    assert.equal(validateProfile({ bio: 'ก'.repeat(80), hand: 'left', spot: 'back' }), null);
    assert.match(validateProfile({ bio: 'ก'.repeat(81), hand: '', spot: '' }), /80/);
    assert.ok(validateProfile({ bio: '', hand: 'foot', spot: '' }));
    assert.ok(validateProfile({ bio: '', hand: '', spot: 'toString' }));
  });
  it('cropSquare: กลางรูป', () => {
    assert.deepEqual(cropSquare(400, 300), { sx: 50, sy: 0, side: 300 });
    assert.deepEqual(cropSquare(300, 500), { sx: 0, sy: 100, side: 300 });
  });
  it('canEditProfile: ต้องใช้ LINE เป็นชื่อตัวเอง ผูกแล้ว และยังใช้งาน', () => {
    const member = { id: 'm01', active: true, lineKey: 'k' };
    const can = (over) => canEditProfile({ usesLine: true, myId: 'm01', member, ...over });
    assert.equal(can({}), true);
    assert.equal(can({ usesLine: false }), false);
    assert.equal(can({ myId: 'm02' }), false);
    assert.equal(can({ member: { ...member, lineKey: undefined } }), false);
    assert.equal(can({ member: { ...member, active: false } }), false);
    assert.equal(can({ member: null }), false);
  });
});
