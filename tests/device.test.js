import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { deviceCode, deviceStep, requestFresh, myMemberIds, membersToApprove, isUid, wrongDevice, REQUEST_MS, MAX_DEVICES } from '../js/device.js';

const K = 'a'.repeat(64), K2 = 'b'.repeat(64);

describe('ผูกเครื่องกับชื่อ', () => {
  it('รหัสเครื่อง 4 หลัก คงที่ต่อเครื่อง และต่างกันระหว่างเครื่อง', () => {
    assert.match(deviceCode('abcDEF1234567890'), /^\d{4}$/);
    assert.equal(deviceCode('u1aaaaaaaaaa'), deviceCode('u1aaaaaaaaaa'));
    const codes = new Set(Array.from({ length: 50 }, (_, i) => deviceCode(`uid${i}xxxxxxxxxx`)));
    assert.ok(codes.size > 45);
  });
  it('uid จากลิงก์ต้องเป็นตัวอักษร/ตัวเลขล้วน', () => {
    assert.equal(isUid('AbCdEf0123456789XyZ01234567'), true);
    for (const bad of ['', 'short', 'a/b'.repeat(5), 'x'.repeat(65), null, 12345678901]) assert.equal(isUid(bad), false);
  });
  it('ขั้นของเครื่อง: อยู่ในรายการ / ชื่อยังไม่จำเครื่อง / ต้องขอ', () => {
    assert.equal(deviceStep({ lineKey: K, uids: ['me', 'x'] }, 'me'), 'ok');
    assert.equal(deviceStep({ lineKey: K }, 'me'), 'claim');
    assert.equal(deviceStep({ lineKey: K, uids: [] }, 'me'), 'claim');
    assert.equal(deviceStep({ lineKey: K, uids: ['x'] }, 'me'), 'ask');
    assert.equal(deviceStep({}, 'me'), 'ask');
    assert.equal(deviceStep({ lineKey: K, uids: ['x'] }, null), 'ask');
  });
  it('รู้แน่ว่าเครื่องนี้ใช้ชื่อนี้ไม่ได้ (ยังไม่รู้จักชื่อ = ยังไม่ห้าม ให้ฐานข้อมูลตัดสิน)', () => {
    assert.equal(wrongDevice({ uids: ['me', 'x'] }, 'me'), false);
    assert.equal(wrongDevice({ uids: ['x'] }, 'me'), true);
    assert.equal(wrongDevice({}, 'me'), true);
    assert.equal(wrongDevice(undefined, 'me'), false);
  });
  it('คำขอหมดอายุใน 10 นาที (ยังไม่มีเวลา server = เพิ่งส่ง)', () => {
    assert.equal(requestFresh(null, 5), true);
    assert.equal(requestFresh(1000, 1000), true);
    assert.equal(requestFresh(1000, 999 + REQUEST_MS), true);
    assert.equal(requestFresh(1000, 1000 + REQUEST_MS), false);
  });
  it('ชื่อที่เครื่องนี้ต้องคอยดูคำขอ = ชื่อของ LINE นี้ที่เครื่องนี้ใช้ได้', () => {
    const ms = [{ id: 'b', lineKey: K, uids: ['me'] }, { id: 'a', lineKey: K, uids: ['me', 'x'] }, { id: 'c', lineKey: K, uids: ['x'] }, { id: 'd', lineKey: K2, uids: ['me'] }];
    assert.deepEqual(myMemberIds(ms, K, 'me'), ['a', 'b']);
    assert.deepEqual(myMemberIds(ms, null, 'me'), []);
  });
  it('อนุญาตแล้วเพิ่มให้ทุกชื่อของ LINE เดียวกันที่เครื่องนี้ใช้ได้ ข้ามชื่อที่มีแล้ว/เต็ม', () => {
    const full = Array.from({ length: MAX_DEVICES }, (_, i) => (i ? `u${i}` : 'me'));
    const ms = [
      { id: 'g1', lineKey: K, uids: ['me'] }, { id: 'g2', lineKey: K, uids: ['me', 'new'] },
      { id: 'g3', lineKey: K, uids: full }, { id: 'g4', lineKey: K, uids: ['other'] }, { id: 'g5', lineKey: K2, uids: ['me'] },
    ];
    assert.deepEqual(membersToApprove(ms, 'g1', 'new', 'me'), ['g1']);
    assert.deepEqual(membersToApprove(ms, 'nope', 'new', 'me'), []);
  });
});
