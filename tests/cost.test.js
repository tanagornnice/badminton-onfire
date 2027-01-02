// Unit tests: js/cost.js — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeBill, payersOf, validateCost, costState, costHint, formatBaht, formatBillSummary, payViaOf, khunthongBill } from '../js/cost.js';

const E = (id, over = {}) => ({ id, name: id, status: 'arrived', arrivedAt: 1, signedAt: Number(id.slice(1)), paid: false, ...over });

describe('payersOf', () => {
  it('นับเฉพาะคนที่ check-in จริง (รวมแขก, พัก, กลับแล้ว) ไม่นับ no-show / ยกเลิก', () => {
    const entries = [
      E('e1'), E('e2', { isGuest: true }), E('e3', { status: 'resting' }), E('e4', { status: 'left' }),
      E('e5', { status: 'signed', arrivedAt: null }), E('e6', { status: 'cancelled', arrivedAt: null }),
    ];
    assert.deepEqual(payersOf(entries).map((e) => e.id), ['e1', 'e2', 'e3', 'e4']);
  });
  it('เรียงตามเวลาลงชื่อ', () => {
    assert.deepEqual(payersOf([E('e3'), E('e1'), E('e2')]).map((e) => e.id), ['e1', 'e2', 'e3']);
  });
});

describe('computeBill', () => {
  const cost = { courtFee: 600, shuttleCount: 10, shuttlePrice: 85 }; // 600 + 850 = 1450
  it('ตัวอย่างหารลงตัว', () => {
    const entries = Array.from({ length: 10 }, (_, i) => E(`e${i + 1}`));
    const b = computeBill(cost, entries);
    assert.equal(b.total, 1450);
    assert.equal(b.count, 10);
    assert.equal(b.perHead, 145);
    assert.equal(b.surplus, 0);
  });
  it('หารไม่ลงตัว → ปัดขึ้นเป็นบาทเต็ม + แสดงเงินเกิน', () => {
    const entries = Array.from({ length: 12 }, (_, i) => E(`e${i + 1}`));
    const b = computeBill(cost, entries); // 1450 / 12 = 120.83 → 121
    assert.equal(b.perHead, 121);
    assert.equal(b.surplus, 2); // 121*12 = 1452
  });
  it('ไม่นับ no-show ในการหาร', () => {
    const entries = [...Array.from({ length: 10 }, (_, i) => E(`e${i + 1}`)), E('e11', { status: 'signed', arrivedAt: null })];
    assert.equal(computeBill(cost, entries).perHead, 145);
  });
  it('ทศนิยม (ราคาลูก 82.50) ไม่เพี้ยน', () => {
    const b = computeBill({ courtFee: 0.1, shuttleCount: 2, shuttlePrice: 0.2 }, [E('e1')]);
    assert.equal(b.total, 0.5);
    assert.equal(b.perHead, 1);
    assert.equal(b.surplus, 0.5);
    const c = computeBill({ courtFee: 500, shuttleCount: 3, shuttlePrice: 82.5 }, [E('e1'), E('e2')]); // 747.5 / 2 = 373.75
    assert.equal(c.total, 747.5);
    assert.equal(c.perHead, 374);
    assert.equal(c.surplus, 0.5);
  });
  it('ยังไม่มีคน check-in → perHead null', () => {
    const b = computeBill(cost, [E('e1', { status: 'signed', arrivedAt: null })]);
    assert.equal(b.count, 0);
    assert.equal(b.perHead, null);
  });
  it('ค่าใช้จ่าย 0 → คนละ 0', () => {
    assert.equal(computeBill({ courtFee: 0, shuttleCount: 0, shuttlePrice: 0 }, [E('e1')]).perHead, 0);
  });
});

describe('validateCost', () => {
  it('ค่าถูกต้อง (รับ string จาก input ได้)', () => {
    assert.equal(validateCost({ courtFee: '600', shuttleCount: '10', shuttlePrice: '82.50' }), null);
    assert.equal(validateCost({ courtFee: 0, shuttleCount: 0, shuttlePrice: 0 }), null);
  });
  it('ว่าง / ติดลบ / ไม่ใช่ตัวเลข → error', () => {
    assert.ok(validateCost({ courtFee: '', shuttleCount: 1, shuttlePrice: 1 }));
    assert.ok(validateCost({ courtFee: -1, shuttleCount: 1, shuttlePrice: 1 }));
    assert.ok(validateCost({ courtFee: 'abc', shuttleCount: 1, shuttlePrice: 1 }));
    assert.ok(validateCost({ courtFee: 1, shuttleCount: 1, shuttlePrice: '' }));
  });
  it('จำนวนลูกต้องเป็นจำนวนเต็ม', () => {
    assert.ok(validateCost({ courtFee: 1, shuttleCount: 1.5, shuttlePrice: 1 }));
  });
  it('ทศนิยมเกิน 2 ตำแหน่ง → error', () => {
    assert.ok(validateCost({ courtFee: 1.234, shuttleCount: 1, shuttlePrice: 1 }));
  });
  it('ช่องที่ยังว่าง → บอกว่ายังไม่ได้ใส่อะไร', () => {
    assert.equal(validateCost({ courtFee: '600', shuttleCount: '', shuttlePrice: '85' }), 'ยังไม่ได้ใส่จำนวนลูก');
    assert.equal(validateCost({ courtFee: '', shuttleCount: null, shuttlePrice: ' ' }), 'ยังไม่ได้ใส่ค่าคอร์ท จำนวนลูก และราคาลูก');
  });
});

describe('costState — ช่องว่างไม่ใช่กรอกผิด', () => {
  it('ค่าคอร์ทกับราคาลูกเติมมาจากรอบก่อน จำนวนลูกยังว่าง → ไม่ใช่ error', () => {
    assert.deepEqual(costState({ courtFee: '600', shuttleCount: '', shuttlePrice: '85' }), { error: null, field: 'shuttleCount', missing: ['จำนวนลูก'] });
  });
  it('ครบและถูก → ไม่มีอะไรต้องแก้', () => {
    assert.deepEqual(costState({ courtFee: '600', shuttleCount: '0', shuttlePrice: '85' }), { error: null, field: null, missing: [] });
  });
  it('กรอกผิดจริง → error ชี้ช่องที่ผิด แม้ยังมีช่องว่าง และไม่ใช้สัญลักษณ์', () => {
    const st = (f) => { const { error, field } = costState({ courtFee: '600', shuttleCount: '10', shuttlePrice: '85', ...f }); return [field, error]; };
    assert.deepEqual(st({ courtFee: '-1', shuttleCount: '' }), ['courtFee', 'ค่าคอร์ทต้องเป็นตัวเลข 0 ขึ้นไป']);
    assert.deepEqual(st({ shuttleCount: '1.5' }), ['shuttleCount', 'จำนวนลูกต้องเป็นจำนวนเต็ม 0 ขึ้นไป']);
    assert.deepEqual(st({ shuttlePrice: 'abc' }), ['shuttlePrice', 'ราคาลูกต้องเป็นตัวเลข 0 ขึ้นไป']);
    assert.deepEqual(st({ shuttlePrice: '85.123' }), ['shuttlePrice', 'ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง']);
    assert.deepEqual(st({ shuttleCount: '1001' }), ['shuttleCount', 'ตัวเลขมากผิดปกติ — ตรวจอีกครั้ง']);
  });
  it('คำแนะนำบอกเฉพาะช่องที่ยังว่าง', () => {
    assert.equal(costHint(['จำนวนลูก']), 'ใส่จำนวนลูก แล้วจะเห็นยอดคนละเท่าไร');
    assert.equal(costHint(['จำนวนลูก', 'ราคาลูก']), 'ใส่จำนวนลูกและราคาลูก แล้วจะเห็นยอดคนละเท่าไร');
    assert.equal(costHint(['ค่าคอร์ท', 'จำนวนลูก', 'ราคาลูก']), 'ใส่ค่าคอร์ท จำนวนลูก และราคาลูก แล้วจะเห็นยอดคนละเท่าไร');
  });
});

describe('formatBaht', () => {
  it('ใส่ comma / ทศนิยมเมื่อจำเป็น', () => {
    assert.equal(formatBaht(1450), '1,450');
    assert.equal(formatBaht(82.5), '82.50');
    assert.equal(formatBaht(0), '0');
    assert.equal(formatBaht(null), '-');
  });
});

describe('formatBillSummary (spec ข้อ 7)', () => {
  const session = { date: '2026-12-13', courtFee: 600, shuttleCount: 10, shuttlePrice: 85, perHead: 145 };
  const entries = Array.from({ length: 10 }, (_, i) => E(`e${i + 1}`, { name: `คน${i + 1}`, paid: i >= 2 }));
  it('ตรงรูปแบบ', () => {
    const text = formatBillSummary({ groupName: 'ตบทีมีสะดุ้ง', session, entries, url: 'https://x/#/s/s1/bill' });
    assert.equal(text, [
      '🏸 ก๊วน ตบทีมีสะดุ้ง — อา. 13 ธ.ค.',
      'คนมา 10 คน | ค่าคอร์ท 600 + ลูก 10×85 = 1,450',
      'คนละ 145 บาท',
      'ยังไม่จ่าย: คน1, คน2',
      'จ่ายผ่าน: https://x/#/s/s1/bill',
    ].join('\n'));
  });
  it('จ่ายครบ → "จ่ายครบแล้ว ✅"', () => {
    const all = entries.map((e) => ({ ...e, paid: true }));
    assert.match(formatBillSummary({ groupName: 'ก', session, entries: all }), /จ่ายครบแล้ว ✅$/);
  });
  it('มีบรรทัดผลเล่น → ต่อหลังยอดค้าง ก่อนลิงก์ (2026-12-14)', () => {
    const text = formatBillSummary({ groupName: 'ก', session, entries, url: 'U', results: 'เล่น 12 เกม · ชนะเยอะสุด: คน3 (5)' });
    assert.deepEqual(text.split('\n').slice(-3), ['ยังไม่จ่าย: คน1, คน2', '🏆 เล่น 12 เกม · ชนะเยอะสุด: คน3 (5)', 'จ่ายผ่าน: U']);
  });
  it('มีนักทาย → ต่อจากเหรียญ ก่อนลิงก์', () => {
    const lines = formatBillSummary({ groupName: 'ก', session, entries, url: 'U', badges: 'B', guesses: 'ทายแม่นสุด: คน1 (ถูก 1 จาก 1)' }).split('\n');
    assert.deepEqual(lines.slice(-3), ['🏅 B', '🎯 ทายแม่นสุด: คน1 (ถูก 1 จาก 1)', 'จ่ายผ่าน: U']);
  });
  it('มีเหรียญใหม่ → ต่อจากผลเล่น ก่อนลิงก์', () => {
    const text = formatBillSummary({ groupName: 'ก', session, entries, url: 'U', results: 'เล่น 12 เกม', badges: 'เหรียญใหม่: คน3 (คืนไร้พ่าย)' });
    assert.deepEqual(text.split('\n').slice(-3), ['🏆 เล่น 12 เกม', '🏅 เหรียญใหม่: คน3 (คืนไร้พ่าย)', 'จ่ายผ่าน: U']);
  });
  it('ใช้ perHead ที่บันทึกไว้ใน session (ไม่คำนวณทับ)', () => {
    const text = formatBillSummary({ groupName: 'ก', session: { ...session, perHead: 150 }, entries });
    assert.match(text, /คนละ 150 บาท/);
  });
  it('ก๊วนที่เก็บผ่านขุนทอง → บอกให้จ่ายที่บิลในกลุ่ม ลิงก์ใช้ดูยอด', () => {
    const text = formatBillSummary({ groupName: 'ก', session, entries, url: 'U', via: 'khunthong' });
    assert.deepEqual(text.split('\n').slice(-3), ['ยังไม่จ่าย: คน1, คน2', 'จ่ายที่บิลขุนทองในกลุ่ม', 'ดูยอด: U']);
    const all = formatBillSummary({ groupName: 'ก', session, entries: entries.map((e) => ({ ...e, paid: true })), url: 'U', via: 'khunthong' });
    assert.doesNotMatch(all, /ขุนทอง/);
  });
});

describe('เก็บเงินผ่านขุนทอง', () => {
  it('payViaOf: ไม่มีค่า / ค่าแปลก = promptpay', () => {
    for (const c of [null, undefined, {}, { payVia: 'x' }, { payVia: 'promptpay' }]) assert.equal(payViaOf(c), 'promptpay');
    assert.equal(payViaOf({ payVia: 'khunthong' }), 'khunthong');
  });
  const session = { date: '2026-12-13', courtFee: 600, shuttleCount: 10, shuttlePrice: 85, perHead: 1450 };
  it('khunthongBill: เฉพาะคนที่มาและยังไม่จ่าย ไม่รวมคนที่แจ้งโอนแล้ว', () => {
    const entries = [
      E('e1', { name: 'ผู้เล่น1' }), E('e2', { name: 'ผู้เล่น2', paid: true }),
      E('e3', { name: 'ผู้เล่น3', paidClaimedAt: 5 }), E('e4', { name: 'ผู้เล่น4', arrivedAt: null }), E('e5', { name: 'ผู้เล่น5' }),
    ];
    const r = khunthongBill(session, entries);
    assert.equal(r.text, 'ค่าแบด อา. 13 ธ.ค.\nคนละ 1,450 บาท · 2 คน\nผู้เล่น1, ผู้เล่น5');
    assert.equal(r.count, 2);
    assert.equal(r.claimed, 1);
  });
  it('ไม่มีใครต้องเรียกเก็บ → count 0', () => {
    assert.equal(khunthongBill(session, [E('e2', { paid: true })]).count, 0);
  });
});
