// Unit test: ชื่อคอร์ท (js/courts.js) — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { courtName, courtLabel, courtNames, courtNameError, nameCourts, newCourts, venueNames } from '../js/courts.js';

const S = (...names) => ({ courts: names.map((name, i) => ({ id: i + 1, active: true, ...(name == null ? {} : { name }) })) });

describe('courtName / courtLabel: ชื่อที่ใช้แสดง', () => {
  it('ตั้งชื่อแล้ว = ชื่อ, ยังไม่ตั้ง = เลขเดิม', () => {
    assert.equal(courtLabel(S('5', null), 1), 'คอร์ท 5');
    assert.equal(courtLabel(S('5', null), 2), 'คอร์ท 2');
  });
  it('รอบเก่าที่ไม่มีชื่อ / ยังไม่มีข้อมูลรอบ / คอร์ทที่ไม่อยู่ในรอบแล้ว = เลขเดิม', () => {
    assert.equal(courtName(S(null, null), 2), '2');
    assert.equal(courtName(undefined, 1), '1');
    assert.equal(courtName({}, 1), '1');
    assert.equal(courtName(S('5'), 3), '3');
    assert.equal(courtName(S('  '), 1), '1');
  });
});

describe('courtNameError: กติกาชื่อ', () => {
  it('เลข ตัวอักษรไทย/อังกฤษ ไม่เกิน 4 ตัว และเว้นว่างได้', () => {
    for (const names of [['5', '6'], ['A1', 'a2'], ['ก1', ''], ['', ''], ['VIP1', '12'], ['10', ' 11 ']]) assert.equal(courtNameError(names), null, names.join());
  });
  it('ยาวเกิน / มีช่องว่างหรือเครื่องหมาย', () => {
    assert.match(courtNameError(['12345', '']), /เกิน 4 ตัว/);
    for (const bad of ['A 1', 'A-1', '5/6', '🏸']) assert.match(courtNameError([bad, '']), /ตัวอักษรกับตัวเลข/, bad);
  });
  it('ซ้ำกันไม่ได้ ไม่สนตัวเล็กตัวใหญ่', () => {
    assert.match(courtNameError(['5', '5']), /คอร์ท 5 ซ้ำกัน/);
    assert.match(courtNameError(['a1', 'A1']), /คอร์ท A1 ซ้ำกัน/);
  });
  it('ซ้ำกับเลขเดิมของคอร์ทที่เว้นว่าง → บอกให้ใส่ชื่อคอร์ทนั้นด้วย', () => {
    assert.match(courtNameError(['2', '']), /คอร์ทที่สอง.*ใช้เลข 2/);
    assert.match(courtNameError(['', '1']), /คอร์ทแรก.*ใช้เลข 1/);
    assert.equal(courtNameError(['2', '1']), null);
    assert.equal(courtNameError(['2']), null, 'มีคอร์ทเดียว ไม่มีอะไรให้ซ้ำ');
  });
});

describe('nameCourts / newCourts / courtNames', () => {
  it('ตั้งชื่อแล้วค่าอื่นของคอร์ทอยู่ครบ, เว้นว่าง = ไม่มี field name', () => {
    const courts = [{ id: 1, active: false, x: 1 }, { id: 2, active: true, name: '6' }];
    assert.deepEqual(nameCourts(courts, [' a1 ', '']), [{ id: 1, active: false, x: 1, name: 'A1' }, { id: 2, active: true }]);
    assert.equal(courts[1].name, '6', 'ไม่แก้ของเดิม');
  });
  it('ชื่อเรียงตามเลขคอร์ท แม้ข้อมูลเรียงสลับ', () => {
    const courts = [{ id: 2, active: true }, { id: 1, active: true }];
    assert.deepEqual(nameCourts(courts, ['5', '6']).map((c) => [c.id, c.name]), [[2, '6'], [1, '5']]);
    assert.deepEqual(courtNames({ courts: nameCourts(courts, ['5', '6']) }), ['5', '6']);
  });
  it('คอร์ทของรอบใหม่', () => {
    assert.deepEqual(newCourts(2), [{ id: 1, active: true }, { id: 2, active: true }]);
    assert.deepEqual(newCourts('2', ['5', '']), [{ id: 1, active: true, name: '5' }, { id: 2, active: true }]);
    assert.deepEqual(newCourts(1, ['5', '6']), [{ id: 1, active: true, name: '5' }]);
  });
  it('รอบเดิมไม่มีชื่อ = ว่างทุกช่อง', () => {
    assert.deepEqual(courtNames(S(null, '6')), ['', '6']);
    assert.deepEqual(courtNames({}), []);
  });
});

describe('venueNames: ชื่อที่ใช้ครั้งล่าสุดของสนามนั้น', () => {
  const list = [{ venue: 'สนาม ก', ...S('5', '6') }, { venue: 'สนาม ข', ...S('A1', 'A2') }, { venue: 'สนาม ก', ...S('9', '10') }];
  it('สนามเดิม → ชื่อของรอบล่าสุดที่สนามนั้น (รายการเรียงใหม่ก่อน)', () => {
    assert.deepEqual(venueNames(list, ' สนาม ก '), ['5', '6']);
    assert.deepEqual(venueNames(list, 'สนาม ข'), ['A1', 'A2']);
  });
  it('สนามใหม่ / ยังไม่ใส่สนาม → ไม่มีชื่อ', () => {
    assert.deepEqual(venueNames(list, 'สนาม ค'), []);
    assert.deepEqual(venueNames([{ ...S('5') }], ''), []);
  });
});
