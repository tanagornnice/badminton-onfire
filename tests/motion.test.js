// Unit test: js/motion.js — ขยับเฉพาะตอนข้อมูลเปลี่ยนจริง — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { courtChanges, barChange, justListed } from '../js/motion.js';

const courts = (o) => new Map(Object.entries(o));

describe('courtChanges', () => {
  it('วาดใหม่โดยเกมเดิม = ไม่มีอะไรเปลี่ยน', () => {
    assert.deepEqual(courtChanges(courts({ 1: 'g1', 2: null }), courts({ 1: 'g1', 2: null })), []);
  });
  it('เกมลงคอร์ทว่าง = start, จบเกม = end', () => {
    assert.deepEqual(courtChanges(courts({ 1: null, 2: 'g2' }), courts({ 1: 'g1', 2: null })), [['1', 'start'], ['2', 'end']]);
  });
  it('เกมใหม่ต่อจากเกมเก่าในคอร์ทเดิม = start', () => {
    assert.deepEqual(courtChanges(courts({ 1: 'g1' }), courts({ 1: 'g9' })), [['1', 'start']]);
  });
  it('เปิดคอร์ทเพิ่มโดยยังไม่มีเกม = ไม่ขยับ, ปิดคอร์ทที่ว่าง = ไม่ขยับ', () => {
    assert.deepEqual(courtChanges(courts({ 1: null }), courts({ 2: null })), []);
  });
});

describe('justListed', () => {
  const at = (id, listed) => ({ id, listed });
  it('ลงชื่อ = ใช่, วาดใหม่/ยกเลิก = ไม่ใช่', () => {
    assert.equal(justListed(at('a', false), at('a', true)), true);
    assert.equal(justListed(at('a', true), at('a', true)), false);
    assert.equal(justListed(at('a', true), at('a', false)), false);
  });
  it('สลับไปเป็นคนที่ลงชื่ออยู่แล้ว = ไม่ใช่', () => {
    assert.equal(justListed(at('a', false), at('b', true)), false);
    assert.equal(justListed(at(null, false), at('b', true)), false);
  });
});

describe('barChange', () => {
  const wait = (big, sub = '') => ({ title: 'รอคิวอยู่', action: 'rest', big, sub });
  it('เลขคิวเปลี่ยน = roll', () => assert.equal(barChange(wait('5'), wait('4')), 'roll'));
  it('เปลี่ยนแค่ข้อความรอง (จำนวนคน) = ไม่ขยับ', () => assert.equal(barChange(wait('5', 'จาก 8 คน'), wait('5', 'จาก 9 คน')), null));
  it('ถึงตาเล่น / พัก = swap', () => {
    assert.equal(barChange(wait('1'), { title: 'กำลังเล่น คอร์ท 1', action: 'finish', big: null }), 'swap');
    assert.equal(barChange(wait('3'), { title: 'พักอยู่', action: 'resume', big: null }), 'swap');
  });
  it('ทีมเดิมแต่จากรอคิวเป็นครองคอร์ท (ชื่อและปุ่มเหมือนเดิม) = swap', () => {
    const team = (big) => ({ title: 'ทีม ฝน + เจ', action: 'rest', big });
    assert.equal(barChange(team('1'), team(null)), 'swap');
  });
  it('เพิ่งมีแถบ / ไม่มีแถบ = ไม่ขยับ', () => {
    assert.equal(barChange(null, wait('1')), null);
    assert.equal(barChange(wait('1'), null), null);
  });
});
