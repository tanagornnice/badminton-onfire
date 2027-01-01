// แอดมินหลายก๊วน (js/person-admin.js): เพิ่มคนจากก๊วนอื่น + แก้ครั้งเดียวมีผลทุกก๊วนที่ดูแล
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { addablePeople, sameNamePicked, managedDocs, renameError, leftIn, scopeText } from '../js/person-admin.js';
import { copyMember } from '../js/person.js';

const K = 'a'.repeat(64), K2 = 'b'.repeat(64);
const P = (id, groupId, name, x = {}) => ({ id, ...(groupId === 'main' ? {} : { groupId }), name, level: 2, active: true, ...x });
const title = (gid) => `ก๊วน ${{ main: 'ตัวอย่าง', fri: 'วันศุกร์', sat: 'วันเสาร์' }[gid]}`;
const ids = (list) => list.map((m) => m.id);

describe('เพิ่มคนจากก๊วนอื่น', () => {
  it('เฉพาะก๊วนที่ดูแล คนที่ยังใช้งาน เรียงตามชื่อ', () => {
    const all = [P('b', 'main', 'ผู้เล่น2'), P('a', 'main', 'ผู้เล่น1'), P('c', 'sat', 'ผู้เล่น3'), P('d', 'main', 'ผู้เล่น4', { active: false }), P('e', 'main', 'อดีตสมาชิก1', { removed: true })];
    assert.deepEqual(ids(addablePeople(all, 'fri', ['main', 'fri']).people), ['a', 'b']);
    assert.deepEqual(ids(addablePeople(all, 'fri', ['main', 'fri', 'sat']).people), ['a', 'b', 'c']);
  });
  it('คนที่อยู่ในก๊วนนี้แล้วไม่แสดง แต่นับไว้: LINE เดียวกัน (แม้ชื่อต่าง) หรือชื่อเดียวกัน', () => {
    const all = [P('a', 'main', 'ผู้เล่น1', { lineKey: K }), P('b', 'main', 'ผู้เล่น2'), P('c', 'main', 'ผู้เล่น3'),
      P('x', 'fri', 'ชื่ออื่น', { lineKey: K, active: false }), P('y', 'fri', 'ผู้เล่น2')];
    const r = addablePeople(all, 'fri', ['main', 'fri']);
    assert.deepEqual(ids(r.people), ['c']);
    assert.equal(r.hidden, 2);
  });
  it('คนเดียวกันอยู่ 2 ก๊วนอื่น แสดงแถวเดียว บอกทั้ง 2 ก๊วน', () => {
    const r = addablePeople([P('a', 'main', 'ผู้เล่น1', { lineKey: K }), P('b', 'sat', 'ผู้เล่น1', { lineKey: K, profile: { bio: 'x' } })], 'fri', ['main', 'sat', 'fri']);
    assert.equal(r.people.length, 1);
    assert.equal(r.people[0].id, 'b', 'ใช้อันที่มีโปรไฟล์');
    assert.deepEqual(r.people[0].from, ['main', 'sat']);
  });
  it('ยังไม่ผูก LINE ชื่อเหมือนกันคนละก๊วน แสดงทั้งคู่ แต่เลือกพร้อมกันไม่ได้', () => {
    const [a, b] = [P('a', 'main', 'ผู้เล่น1'), P('b', 'sat', 'ผู้เล่น1')];
    assert.equal(addablePeople([a, b], 'fri', ['main', 'sat', 'fri']).people.length, 2);
    assert.equal(sameNamePicked([a], b), true);
    assert.equal(sameNamePicked([a], a), false);
    assert.equal(sameNamePicked([a], P('c', 'sat', 'ผู้เล่น2')), false);
  });
  it('คัดลอกเฉพาะที่ใช้ร่วมกัน', () => {
    const src = P('a', 'main', 'ผู้เล่น1', { level: 3, lineKey: K, uids: ['u1'], profile: { bio: 'x' }, figure: 'f', voiceSay: 'เพลเยอร์', voiceSkip: true, createdAt: 1, other: 2 });
    assert.deepEqual(copyMember(src, 'fri'), { groupId: 'fri', name: 'ผู้เล่น1', level: 3, active: true, lineKey: K, uids: ['u1'], profile: { bio: 'x' }, figure: 'f', voiceSay: 'เพลเยอร์', voiceSkip: true });
  });
  it('ไม่ส่ง field ที่ไม่มีค่า และไม่เอาเครื่องมาถ้ายังไม่ผูก LINE', () => {
    assert.deepEqual(copyMember(P('a', 'main', 'ผู้เล่น1', { uids: ['u1'] }), 'fri'), { groupId: 'fri', name: 'ผู้เล่น1', level: 2, active: true });
  });
});

describe('แก้ครั้งเดียวมีผลทุกก๊วนที่ดูแล', () => {
  const a = P('a', 'main', 'ผู้เล่น1', { lineKey: K }), b = P('b', 'fri', 'ผู้เล่น1', { lineKey: K }), c = P('c', 'sat', 'ผู้เล่น1', { lineKey: K }), z = P('z', 'fri', 'ผู้เล่น9', { lineKey: K2 });
  const all = [a, b, c, z];
  it('ชื่อที่กดมาก่อนเสมอ แล้วเฉพาะก๊วนที่ดูแล', () => {
    assert.deepEqual(ids(managedDocs(all, b, () => true)), ['b', 'a', 'c']);
    assert.deepEqual(ids(managedDocs(all, b, (g) => g !== 'sat')), ['b', 'a']);
    assert.deepEqual(ids(managedDocs(all, P('q', 'main', 'ผู้เล่น1'), () => true)), ['q']);
  });
  it('แก้ชื่อ: ซ้ำในก๊วนไหนก็ไม่ผ่านทั้งหมด และบอกว่าก๊วนไหน', () => {
    assert.equal(renameError(all, [a, b], 'ผู้เล่น7', title), null);
    assert.equal(renameError(all, [a, b], 'ผู้เล่น9', title), 'มีสมาชิกชื่อ "ผู้เล่น9" อยู่แล้วในก๊วน วันศุกร์');
    assert.equal(renameError(all, [a], 'ผู้เล่น9', title), null);
    assert.equal(renameError(all, [a, b], 'มี ช่องว่าง', title), renameError(all, [a], 'มี ช่องว่าง', title));
    assert.equal(renameError(all, [z], 'ผู้เล่น1', title), 'มีสมาชิกชื่อ "ผู้เล่น1" อยู่แล้ว');
  });
  it('ข้อความบอกขอบเขต', () => {
    assert.equal(scopeText([a], title), '');
    assert.equal(scopeText([b, a], title), 'มีผลในก๊วน วันศุกร์ และก๊วน ตัวอย่าง');
    assert.equal(scopeText([b, a, c], title), 'มีผลในก๊วน วันศุกร์, ก๊วน ตัวอย่าง และก๊วน วันเสาร์');
  });
  it('ลบข้อมูลสมาชิก: บอกก๊วนที่ยังเหลือ ทุกก๊วน ไม่ใช่เฉพาะที่ดูแล', () => {
    assert.equal(leftIn(all, a, title), 'คนนี้ยังมีข้อมูลในก๊วน วันศุกร์ และก๊วน วันเสาร์ ต้องลบที่ก๊วนนั้นด้วย');
    assert.equal(leftIn(all, z, title), '');
  });
});
