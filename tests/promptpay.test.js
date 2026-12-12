// Unit tests: js/promptpay.js — เทียบกับ npm promptpay-qr@0.5.0 (spec ข้อ 8) — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { promptpayPayload, crc16, formatPhoneTarget } from '../js/promptpay.js';

const require = createRequire(import.meta.url);
const reference = require('promptpay-qr'); // generatePayload(target, { amount })

describe('crc16 (CCITT-FALSE)', () => {
  it('ค่ามาตรฐาน "123456789" = 29B1', () => {
    assert.equal(crc16('123456789'), '29B1');
  });
});

describe('formatPhoneTarget', () => {
  it('0812345678 → 0066812345678', () => {
    assert.equal(formatPhoneTarget('0812345678'), '0066812345678');
    assert.equal(formatPhoneTarget('081-234-5678'), '0066812345678');
  });
  it('ไม่ใช่เบอร์ 10 หลักขึ้นต้น 0 → null', () => {
    assert.equal(formatPhoneTarget('812345678'), null);
    assert.equal(formatPhoneTarget('08123456789'), null);
    assert.equal(formatPhoneTarget(''), null);
  });
});

describe('promptpayPayload ตรงกับ promptpay-qr ทุกตัวอักษร', () => {
  const phones = ['0812345678', '0899999999', '0600000001', '0912345678'];
  const amounts = [1, 145, 121, 373.75, 0.5, 1450, 9999.99, 12.3];
  for (const phone of phones) {
    for (const amount of amounts) {
      it(`${phone} ยอด ${amount}`, () => {
        assert.equal(promptpayPayload(phone, amount), reference(phone, { amount }));
      });
    }
    it(`${phone} ไม่ระบุยอด (static)`, () => {
      assert.equal(promptpayPayload(phone), reference(phone, {}));
    });
  }
  it('ยอด 0 → static เหมือน promptpay-qr', () => {
    assert.equal(promptpayPayload('0812345678', 0), reference('0812345678', { amount: 0 }));
  });
});

describe('promptpayPayload — โครงสร้าง', () => {
  it('ระบุยอด → POI 12 + tag 54', () => {
    const p = promptpayPayload('0812345678', 145);
    assert.ok(p.startsWith('000201010212'));
    assert.ok(p.includes('29370016A000000677010111011300668123456785802TH5303764'));
    assert.ok(p.includes('5406145.00'));
    assert.match(p, /6304[0-9A-F]{4}$/);
  });
  it('เบอร์ผิด / ยอดติดลบ → throw', () => {
    assert.throws(() => promptpayPayload('12345', 1));
    assert.throws(() => promptpayPayload('0812345678', -1));
    assert.throws(() => promptpayPayload('0812345678', 'abc'));
  });
});
