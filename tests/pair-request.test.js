import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pairIdFrom, pairDevFrom, pairFresh, PAIR_MS } from '../js/pair-request.js';

const ID = '0123456789abcdef0123456789abcdef';

describe('เชื่อมแอปหน้าโฮมกับ LINE', () => {
  it('อ่านรหัสจาก ?pair= และจาก liff.state ที่ LINE ห่อมา', () => {
    assert.equal(pairIdFrom(`?pair=${ID}`), ID);
    assert.equal(pairIdFrom(`?liff.state=${encodeURIComponent(`?pair=${ID}`)}`), ID);
    assert.equal(pairIdFrom(`?liff.state=${encodeURIComponent(`/?pair=${ID}#/x`)}&liff.referrer=x`), ID);
    assert.equal(pairIdFrom(`?pair=${ID}&code=abc&state=xyz&liffClientId=1`), ID);
  });
  it('ไม่มีรหัส / ผิดรูปแบบ → ไม่ใช่หน้ายืนยัน', () => {
    for (const s of ['', '?prod', '?pair=', '?pair=abc', `?pair=${ID}0`, '?liff.state=%2Fs%2Fabc', '?liff.state=%23%2Fs%2Fabc']) assert.equal(pairIdFrom(s), null);
  });
  it('uid ของแอปหน้าโฮมที่ขอ: จาก &dev= และจาก liff.state', () => {
    const U = 'AbCdEf0123456789XyZ01234567';
    assert.equal(pairDevFrom(`?pair=${ID}&dev=${U}`), U);
    assert.equal(pairDevFrom(`?liff.state=${encodeURIComponent(`?pair=${ID}&dev=${U}`)}`), U);
    for (const s of [`?pair=${ID}`, `?pair=${ID}&dev=a`, `?pair=${ID}&dev=${encodeURIComponent('<x>aaaaaaaaaa')}`]) assert.equal(pairDevFrom(s), null);
  });
  it('คำขอหมดอายุใน 10 นาที', () => {
    assert.equal(pairFresh({ id: ID, at: 1000 }, 1000), true);
    assert.equal(pairFresh({ id: ID, at: 1000 }, 999 + PAIR_MS), true);
    assert.equal(pairFresh({ id: ID, at: 1000 }, 1000 + PAIR_MS), false);
    assert.equal(pairFresh({ id: ID, at: 1000 }, 500), false);   // นาฬิกาเครื่องถูกย้อน
    assert.equal(pairFresh(null, 1000), false);
    assert.equal(pairFresh({ id: 'x', at: 1000 }, 1000), false);
  });
  it('เวลาหมดอายุตรงกับ firestore.rules', () => {
    const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
    assert.equal(Number(/data\.at \+ duration\.value\((\d+), 'm'\)/.exec(rules)?.[1]) * 60_000, PAIR_MS);
  });
});
