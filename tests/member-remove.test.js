// Unit test: js/member-remove.js — ลบข้อมูลสมาชิก: ต้องแก้อะไรบ้าง และเมื่อไรยังลบไม่ได้ — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { blockedText, forgetEntries, isRemoved, removeBody, removePlan } from '../js/member-remove.js';

const ME = { id: 'm3', name: 'ผู้เล่น3', uids: ['uidA', 'uidB'] };
const members = [{ id: 'm1', name: 'ผู้เล่น1' }, ME];
const closed = (id, x = {}) => ({ id, date: '2026-12-15', status: 'closed', perHead: 84.5, ...x });
const came = (x = {}) => ({ id: 'm3', name: 'ผู้เล่น3', note: '', status: 'arrived', arrivedAt: 1, paid: true, ...x });
const plan = (rounds, list = members) => removePlan(ME, list, rounds);

describe('ชื่อใหม่', () => {
  it('คนแรก = อดีตสมาชิก1 คนต่อไปนับต่อจากเลขมากสุด', () => {
    assert.equal(plan([]).name, 'อดีตสมาชิก1');
    assert.equal(plan([], [...members, { id: 'x', name: 'อดีตสมาชิก2' }, { id: 'y', name: 'อดีตสมาชิก10' }]).name, 'อดีตสมาชิก11');
  });
  it('ไม่นับชื่อที่แค่คล้ายกัน', () => {
    assert.equal(plan([], [...members, { id: 'x', name: 'อดีตสมาชิก' }, { id: 'y', name: 'อดีตสมาชิก5ดาว' }]).name, 'อดีตสมาชิก1');
  });
});

describe('รอบที่ต้องแก้', () => {
  it('ทุกรอบที่มีชื่อ รวมรอบที่ยกเลิกลงชื่อ และไม่แตะรอบที่ไม่มี', () => {
    const p = plan([
      { session: closed('s1'), entry: came() },
      { session: closed('s2'), entry: null },
      { session: closed('s3'), entry: came({ status: 'cancelled', name: 'ชื่อเก่า' }) },
    ]);
    assert.deepEqual(p.writes, [{ sid: 's1', entry: true, shuttle: false }, { sid: 's3', entry: true, shuttle: false }]);
  });
  it('กดซ้ำหลังหลุดกลางทาง: รอบที่แก้แล้วไม่แก้อีก ยกเว้นยังมีหมายเหตุ', () => {
    const p = plan([
      { session: closed('s1'), entry: came({ name: 'อดีตสมาชิก1' }) },
      { session: closed('s2'), entry: came({ name: 'อดีตสมาชิก1', note: 'มาสาย' }) },
    ]);
    assert.deepEqual(p.writes.map((w) => w.sid), ['s2']);
  });
  it('ชื่อคนนับลูกล่าสุด: จากรหัสสมาชิก จากเครื่อง หรือจากชื่อ (รอบเก่าไม่มีรหัส)', () => {
    const last = (x) => ({ session: closed('s', { shuttleLast: { by: 'uidZ', name: 'ผู้เล่น3', ...x } }), entry: null });
    const touched = (x) => plan([last(x)]).writes;
    const yes = [{ sid: 's', entry: false, shuttle: true }];
    assert.deepEqual(touched({ mid: 'm3', name: 'ชื่อเก่า' }), yes);
    assert.deepEqual(touched({ by: 'uidB', name: 'ชื่อเก่า' }), yes);
    assert.deepEqual(touched({}), yes);
    assert.deepEqual(touched({ mid: 'm1', name: 'ผู้เล่น1' }), []);
    assert.deepEqual(touched({ name: 'ผู้เล่น1' }), []);
    assert.deepEqual(touched({ mid: 'm3', name: 'อดีตสมาชิก1' }), []);
  });
});

describe('ยังลบไม่ได้', () => {
  const open = (x) => ({ session: { id: 'o', date: '2026-12-29', status: 'open' }, entry: came(x) });
  it('ยังมีชื่อในรอบที่เปิดอยู่ → บอกวันของรอบ', () => {
    for (const status of ['signed', 'arrived', 'resting', 'left']) assert.deepEqual(plan([open({ status })]).open, ['2026-12-29'], status);
    assert.match(blockedText(plan([open()])), /อ\. 29 ธ\.ค\./);
  });
  it('ยกเลิกลงชื่อแล้ว → ลบได้ และแก้ชื่อในรอบนั้นด้วย', () => {
    const p = plan([open({ status: 'cancelled' })]);
    assert.deepEqual([p.open, p.writes.length, blockedText(p)], [[], 1, null]);
  });
});

describe('กล่องยืนยัน', () => {
  it('ค้างจ่าย → บอกยอดรวมและจำนวนรอบ', () => {
    const p = plan([
      { session: closed('s1'), entry: came({ paid: false }) },
      { session: closed('s2'), entry: came({ paid: false, paidClaimedAt: 5 }) },
      { session: closed('s3'), entry: came() },
    ]);
    assert.deepEqual(p.owed, { total: 169, rounds: 2 });
    assert.match(removeBody(p), /ค้างจ่าย 169 บาท \(2 รอบ\)/);
  });
  it('ไม่ค้าง → ไม่พูดเรื่องเงิน แต่บอกชื่อใหม่และไฟล์สำรอง', () => {
    const text = removeBody(plan([{ session: closed('s1'), entry: came() }]));
    assert.match(text, /“อดีตสมาชิก1”/);
    assert.match(text, /ไฟล์สำรอง/);
    assert.doesNotMatch(text, /ค้างจ่าย/);
  });
});

describe('คนที่ลบแล้ว', () => {
  it('รู้จากเครื่องหมาย removed ไม่ใช่จากชื่อ', () => {
    assert.equal(isRemoved({ name: 'อดีตสมาชิก1', removed: true }), true);
    assert.equal(isRemoved({ name: 'อดีตสมาชิก1', active: false }), false);
  });
  it('รายชื่อจากไฟล์เก่า: ใช้ชื่อใหม่และไม่เอาหมายเหตุกลับมา คนอื่นไม่เปลี่ยน', () => {
    const list = [{ id: 'm3', name: 'ผู้เล่น3', note: 'มาสาย', paid: true }, { id: 'm1', name: 'ผู้เล่น1', note: 'ก' }];
    assert.deepEqual(forgetEntries(list, [{ id: 'm3', name: 'อดีตสมาชิก1', removed: true }, { id: 'm1', name: 'ชื่อใหม่' }]),
      [{ id: 'm3', name: 'อดีตสมาชิก1', note: '', paid: true }, { id: 'm1', name: 'ผู้เล่น1', note: 'ก' }]);
  });
});
