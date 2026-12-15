// Unit test: js/line-key.js — LIFF แบบ A (hash ของ LINE userId)
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isLineUserId, lineKeyOf, mockUserIdFrom, parseMock, lineStep, toHex, resolveMe } from '../js/line-key.js';

const U1 = 'U' + '0123456789abcdef'.repeat(2);
const U2 = 'U' + 'fedcba9876543210'.repeat(2);

describe('line-key', () => {
  it('รูปแบบ LINE userId', () => {
    assert.equal(isLineUserId(U1), true);
    assert.equal(isLineUserId('U123'), false);
    assert.equal(isLineUserId(U1.toUpperCase()), false);
    assert.equal(isLineUserId(null), false);
  });
  it('lineKey = hex 64 ตัว (ตรงกับ rules) / คงที่ / คนละคนได้คนละค่า / ไม่มี userId อยู่ในนั้น', async () => {
    const k1 = await lineKeyOf(U1);
    assert.match(k1, /^[0-9a-f]{64}$/);
    assert.equal(await lineKeyOf(U1), k1);
    assert.notEqual(await lineKeyOf(U2), k1);
    assert.ok(!k1.includes(U1.slice(1)));
  });
  it('userId ผิดรูปแบบ → error (ไม่ hash ของแปลก ๆ)', async () => {
    await assert.rejects(() => lineKeyOf('ใครก็ได้'));
  });
  it('toHex', () => {
    assert.equal(toHex(new Uint8Array([0, 15, 255]).buffer), '000fff');
  });
  it('ตัวจำลอง ?liffmock=', () => {
    assert.equal(mockUserIdFrom(`?liffmock=${U1}`), U1);
    assert.equal(mockUserIdFrom('?liffmock=off'), null);
    assert.equal(mockUserIdFrom('?liffmock=bad'), undefined);
    assert.equal(mockUserIdFrom('?prod'), undefined);
  });
  it('ตัวจำลองคนที่ยังไม่ได้เข้าสู่ระบบ ?liffmock=guest:U…', () => {
    assert.equal(mockUserIdFrom(`?liffmock=guest:${U1}`), `guest:${U1}`);
    assert.equal(mockUserIdFrom('?liffmock=guest:bad'), undefined);
    assert.deepEqual(parseMock(`guest:${U1}`), { userId: U1, loggedIn: false });
    assert.deepEqual(parseMock(U1), { userId: U1, loggedIn: true });
    assert.equal(parseMock(null), null);
  });
  it('lineStep: เฉพาะคนที่ไม่ได้เข้าสู่ระบบและเครื่องไม่รู้จัก → การ์ดต้อนรับ', () => {
    assert.equal(lineStep({ loggedIn: true, storedId: null }), 'login');
    assert.equal(lineStep({ loggedIn: true, storedId: 'm01' }), 'login');
    assert.equal(lineStep({ loggedIn: false, storedId: 'm01' }), 'login');
    assert.equal(lineStep({ loggedIn: false, storedId: null }), 'welcome');
  });
  it('resolveMe: ผูกแล้ว / ผูกอัตโนมัติจากชื่อที่เคยเลือก (ครั้งเดียว) / ให้เลือก', () => {
    const K = 'k'.repeat(64);
    const ms = [
      { id: 'a', name: 'ก', active: true },
      { id: 'b', name: 'ข', active: true, lineKey: 'x'.repeat(64) },
      { id: 'c', name: 'ค', active: false },
      { id: 'd', name: 'ง', active: true },
    ];
    assert.equal(resolveMe([...ms, { id: 'e', active: true, lineKey: K }], K, 'a', true).member.id, 'e');
    assert.deepEqual(resolveMe(ms, K, 'a', true), { kind: 'autobind', member: ms[0] });
    assert.equal(resolveMe(ms, K, 'a', false).kind, 'pick');           // เคยตัดสินแล้ว → ไม่ผูกเองอีก
    assert.equal(resolveMe(ms, K, 'b', true).kind, 'pick');            // ชื่อนั้นมีคนผูกแล้ว
    assert.equal(resolveMe(ms, K, 'c', true).kind, 'pick');            // ปิดใช้งาน
    assert.deepEqual(resolveMe(ms, K, null, true).choices.map((m) => m.id), ['a', 'd']);
  });
});
