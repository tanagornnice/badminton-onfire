// Unit tests: js/import-plan.js — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseLineList } from '../js/line-text.js';
import { planImport } from '../js/import-plan.js';

const NAMES = ['รุ่ง', 'มุก', 'ต้น', 'เอ', 'บี', 'ซี', 'ดี', 'มีนนี่', 'อี', 'เอฟ', 'จี', 'เพชรชมพู'];
const MEMBERS = NAMES.map((name, i) => ({ id: `m${i + 1}`, name, level: (i % 3) + 1, active: true }));
const TEXT = NAMES.map((n, i) => `${i + 1}. ${n}${i === 0 ? ' 17.30' : ''}`).join('\n') + '\n——closed——';

describe('planImport', () => {
  it('ทุกชื่อจับคู่ได้ → เขียน 12 คนตามลำดับเดิม, ใช้ชื่อ/ระดับจาก members, เก็บ note', () => {
    const items = parseLineList(TEXT, MEMBERS);
    const plan = planImport(items, {}, MEMBERS, []);
    assert.equal(plan.writes.length, 12);
    assert.deepEqual(plan.writes.map((w) => w.memberId), MEMBERS.map((m) => m.id));
    assert.deepEqual(plan.writes[0], { index: 0, memberId: 'm1', name: 'รุ่ง', level: 1, isGuest: false, note: '17.30' });
    assert.equal(plan.writes[1].level, 2);
    assert.deepEqual(plan.unresolved, []);
  });

  it('คนที่ลงชื่อในแอปไว้แล้ว → ข้าม (ยกเลิกแล้ว = ลงใหม่ได้)', () => {
    const items = parseLineList(TEXT, MEMBERS);
    const plan = planImport(items, {}, MEMBERS, [{ id: 'm1', status: 'signed' }, { id: 'm2', status: 'cancelled' }]);
    assert.equal(plan.writes.length, 11);
    assert.equal(plan.writes[0].memberId, 'm2');
    assert.deepEqual(plan.skipped, [{ index: 0, name: 'รุ่ง', reason: 'ลงชื่อในแอปไว้แล้ว' }]);
  });

  it('ชื่อไม่รู้จัก → unresolved จนกว่า admin จะเลือก', () => {
    const items = parseLineList('1. รุ่ง\n2. ใครไม่รู้ 18.00', MEMBERS);
    assert.deepEqual(planImport(items, {}, MEMBERS, []).unresolved, [1]);
  });

  it('admin เลือก: จับคู่กับสมาชิก / เพิ่มเป็นแขก / ข้าม', () => {
    const items = parseLineList('1. พี่รุ่ง\n2. เพื่อน 18.00\n3. ไม่มา', MEMBERS);
    const plan = planImport(items, {
      0: { kind: 'member', memberId: 'm1' },
      1: { kind: 'guest', level: 3 },
      2: { kind: 'skip' },
    }, MEMBERS, []);
    assert.deepEqual(plan.writes, [
      { index: 0, memberId: 'm1', name: 'รุ่ง', level: 1, isGuest: false, note: '' },
      { index: 1, memberId: null, name: 'เพื่อน', level: 3, isGuest: true, note: '18.00' },
    ]);
    assert.equal(plan.skipped[0].index, 2);
  });

  it('สมาชิกคนเดียวกันซ้ำในข้อความ → เขียนครั้งเดียว อันหลังข้าม', () => {
    const items = parseLineList('1. รุ่ง\n2. พี่รุ่ง', MEMBERS);
    const plan = planImport(items, { 1: { kind: 'member', memberId: 'm1' } }, MEMBERS, []);
    assert.equal(plan.writes.length, 1);
    assert.match(plan.skipped[0].reason, /ซ้ำ/);
  });

  it('waitlist ใน LINE ต่อท้ายรายชื่อหลัก (ลำดับใน writes = ลำดับในข้อความ)', () => {
    const items = parseLineList(`${TEXT}\n1. นก`, MEMBERS);
    const plan = planImport(items, { 12: { kind: 'guest', level: 2 } }, MEMBERS, []);
    assert.equal(plan.writes.length, 13);
    assert.equal(plan.writes[12].name, 'นก');
  });
});
