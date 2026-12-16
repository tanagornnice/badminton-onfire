// Unit test: js/seasons.js — ซีซันของก๊วน
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  seasonsOf, seasonPeriods, currentSeason, nextSeasonName, validateSeason,
  addSeason, renameSeason, removeSeason, seasonFields, periodText,
} from '../js/seasons.js';

const A = { name: 'เปิดสนาม', from: '2026-06-01' };
const B = { name: 'ปลายปี', from: '2026-10-01' };
const C = { name: 'ปีใหม่', from: '2027-01-01' };
const today = '2026-12-16';

describe('seasonsOf', () => {
  it('เรียงตามวันเริ่ม ตัดรายการเสีย', () => {
    assert.deepEqual(seasonsOf({ seasons: [B, A, null, { name: 'x' }, { name: '', from: '2026-01-01' }, { name: 'y', from: '1/1/2026' }] }), [A, B]);
  });
  it('เคยกดรีเซ็ตไว้ (statsFrom) → ซีซัน 1; ไม่เคยตั้ง → ว่าง; ลบซีซันหมดแล้วไม่กลับไปใช้ statsFrom', () => {
    assert.deepEqual(seasonsOf({ statsFrom: '2026-12-16' }), [{ name: 'ซีซัน 1', from: '2026-12-16' }]);
    for (const c of [null, {}, { statsFrom: null }, { seasons: [], statsFrom: '2026-12-16' }]) assert.deepEqual(seasonsOf(c), []);
  });
});

describe('seasonPeriods / currentSeason', () => {
  it('ใหม่ → เก่า, จบก่อนซีซันถัดไป, ซีซันที่ยังไม่เริ่มไม่ขึ้น', () => {
    assert.deepEqual(seasonPeriods([A, B, C], today), [
      { key: '2026-10-01', name: 'ปลายปี', from: '2026-10-01', to: '2027-01-01' },
      { key: '2026-06-01', name: 'เปิดสนาม', from: '2026-06-01', to: '2026-10-01' },
      { key: 'before', name: 'ก่อนเริ่มซีซัน', from: null, to: '2026-06-01' },
      { key: 'all', name: 'ทุกซีซัน', from: null, to: null },
    ]);
    assert.equal(currentSeason([A, B, C], today).name, 'ปลายปี');
    assert.equal(currentSeason([A, B, C], '2027-01-01').name, 'ปีใหม่');
  });
  it('ไม่มีซีซันที่เริ่มแล้ว → ว่าง (หน้าสถิติเหมือนเดิม)', () => {
    assert.deepEqual(seasonPeriods([], today), []);
    assert.deepEqual(seasonPeriods([C], today), []);
    assert.equal(currentSeason([C], today), null);
  });
  it('periodText: to เป็นวันเริ่มของซีซันถัดไป → แสดงวันก่อนหน้า', () => {
    assert.equal(periodText({ from: '2026-10-01', to: '2027-01-01' }), '1 ต.ค. 2569 – 31 ธ.ค. 2569');
    assert.equal(periodText({ from: '2026-10-01', to: null }), 'ตั้งแต่ 1 ต.ค. 2569');
    assert.equal(periodText({ from: null, to: '2026-06-01' }), 'ถึง 31 พ.ค. 2569');
    assert.equal(periodText({ from: null, to: null }), 'ทุกรอบ');
  });
});

describe('แก้รายการซีซัน', () => {
  it('validateSeason', () => {
    assert.equal(validateSeason([A], 'ใหม่', '2026-12-16'), null);
    assert.match(validateSeason([A], '  ', '2026-12-16'), /ชื่อ/);
    assert.match(validateSeason([A], 'ก'.repeat(31), '2026-12-16'), /30/);
    assert.match(validateSeason([A], 'ใหม่', ''), /วัน/);
    assert.match(validateSeason([A], 'ใหม่', A.from), /เริ่มวันนี้อยู่แล้ว/);
  });
  it('เพิ่ม / แก้ชื่อ / ลบ ไม่แก้ของเดิม', () => {
    const list = [B];
    assert.deepEqual(addSeason(list, ' เปิดสนาม ', A.from), [A, B]);
    assert.deepEqual(renameSeason([A, B], B.from, ' ชื่อใหม่ '), [A, { name: 'ชื่อใหม่', from: B.from }]);
    assert.deepEqual(removeSeason([A, B], A.from), [B]);
    assert.deepEqual(list, [B]);
  });
  it('nextSeasonName ไม่ซ้ำชื่อที่มี', () => {
    assert.equal(nextSeasonName([]), 'ซีซัน 1');
    assert.equal(nextSeasonName([A]), 'ซีซัน 2');
    assert.equal(nextSeasonName([A, { name: 'ซีซัน 3', from: '2026-07-01' }]), 'ซีซัน 4');
  });
  it('seasonFields: statsFrom = วันเริ่มของซีซันปัจจุบัน (แอปเวอร์ชันเก่านับตรงกัน)', () => {
    assert.deepEqual(seasonFields([A, B, C], today), { seasons: [A, B, C], statsFrom: B.from });
    assert.deepEqual(seasonFields([], today), { seasons: [], statsFrom: null });
  });
});
