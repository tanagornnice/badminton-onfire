// Unit tests: js/qr.js (ตาราง QR จาก qrcode-generator ใน js/vendor) — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { qrMatrix } from '../js/qr.js';
import { promptpayPayload } from '../js/promptpay.js';

describe('qrMatrix', () => {
  const m = qrMatrix(promptpayPayload('0812345678', 145));
  it('เป็นตารางจัตุรัสขนาดตามมาตรฐาน (21 + 4k)', () => {
    assert.ok(m.length >= 21 && (m.length - 21) % 4 === 0);
    assert.ok(m.every((row) => row.length === m.length));
  });
  it('มี finder pattern 3 มุม (กรอบดำ 7×7)', () => {
    const n = m.length;
    for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
      for (let i = 0; i < 7; i++) {
        assert.equal(m[r0][c0 + i], true);
        assert.equal(m[r0 + 6][c0 + i], true);
        assert.equal(m[r0 + i][c0], true);
        assert.equal(m[r0 + i][c0 + 6], true);
      }
    }
  });
  it('ข้อความเดียวกัน → ผลเหมือนเดิมทุกครั้ง', () => {
    assert.deepEqual(qrMatrix(promptpayPayload('0812345678', 145)), m);
  });
});
