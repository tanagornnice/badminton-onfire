// Unit test: จำว่าเครื่องนี้เคยเห็นว่าฉันเป็นสำรอง (js/waited.js) — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { noteWait } from '../js/waited.js';

function memory(start) {
  const map = new Map(start ? [['badminton.waited', start]] : []);
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
}
const E = (id, at, status = 'signed') => ({ id, status, signedAt: at });
const full = [E('a', 1), E('b', 2), E('me', 3)];
const note = (store, entries, sid = 's1', id = 'me') => noteWait({ sid, id, entries, capacity: 2 }, store);

describe('noteWait: ได้ที่เพราะเลื่อนจากสำรองไหม', () => {
  it('เคยเป็นสำรอง แล้วได้ที่ → true จนกว่าจะมาถึงสนาม', () => {
    const store = memory();
    assert.equal(note(store, full), false, 'ยังเป็นสำรองอยู่');
    const up = [E('a', 1, 'cancelled'), E('b', 2), E('me', 3)];
    assert.equal(note(store, up), true);
    assert.equal(note(store, up), true, 'เปิดใหม่ก็ยังบอก');
    assert.equal(note(store, [E('b', 2), E('me', 3, 'arrived')]), false);
    assert.equal(note(store, up), false, 'มาถึงแล้วลืมไปเลย');
  });
  it('ได้ที่ตั้งแต่แรก → false', () => assert.equal(note(memory(), [E('a', 1), E('me', 2)]), false));
  it('ยกเลิกแล้วลงใหม่ได้ที่เลย → ไม่ใช่เลื่อนจากสำรอง', () => {
    const store = memory();
    note(store, full);
    note(store, [E('a', 1), E('b', 2), E('me', 3, 'cancelled')]);
    assert.equal(note(store, [E('a', 1), E('me', 9)]), false);
  });
  it('แยกตามรอบและตามคน', () => {
    const store = memory();
    note(store, full);
    const up = [E('b', 2), E('me', 3), E('c', 4)];
    assert.equal(note(store, up, 's2'), false);
    assert.equal(note(store, up, 's1', 'b'), false);
    assert.equal(note(store, up), true);
  });
  it('ไม่เก็บเกิน 10 รอบล่าสุด', () => {
    const store = memory();
    for (let i = 0; i < 14; i++) note(store, full, `s${i}`);
    assert.equal(JSON.parse(store.getItem('badminton.waited')).length, 10);
    assert.equal(note(store, [E('b', 2), E('me', 3)], 's13'), true);
  });
  it('ที่เก็บของเครื่องใช้ไม่ได้ / ข้อมูลเสีย → ไม่ error', () => {
    const broken = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } };
    assert.equal(note(broken, full), false);
    assert.equal(note(memory('{พัง'), full), false);
    assert.equal(note(memory('{"a":1}'), full), false);
  });
});
