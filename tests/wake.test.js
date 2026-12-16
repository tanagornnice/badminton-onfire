// Unit test: js/wake.js — จอค้างเฉพาะตอนที่ต้องการ และคืนล็อกเมื่อออกจากหน้า
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createWake } from '../js/wake.js';

function fake({ fail = false } = {}) {
  const locks = [];
  const doc = new EventTarget();
  doc.hidden = false;
  const nav = { wakeLock: { request: async () => {
    if (fail) throw new Error('NotAllowed');
    const l = { released: false, release: async () => { l.released = true; } };
    locks.push(l);
    return l;
  } } };
  return { nav, doc, locks, held: () => locks.filter((l) => !l.released).length };
}
const tick = () => new Promise((r) => setTimeout(r, 2));

describe('createWake', () => {
  it('ขอครั้งเดียวแม้วาดหน้าซ้ำ และคืนเมื่อออกจากหน้า', async () => {
    const f = fake(); const w = createWake(f);
    await w.want(true); await w.want(true);
    assert.equal(f.locks.length, 1);
    w.stop(); await tick();
    assert.equal(f.held(), 0);
  });
  it('สลับแอปแล้วกลับมา → ขอใหม่', async () => {
    const f = fake(); const w = createWake(f);
    await w.want(true);
    f.locks[0].released = true;
    f.doc.dispatchEvent(new Event('visibilitychange')); await tick();
    assert.equal(f.held(), 1);
  });
  it('ออกจากหน้าก่อนได้ล็อก → ไม่ค้าง', async () => {
    const f = fake(); const w = createWake(f);
    w.want(true); w.stop(); await tick();
    assert.equal(f.held(), 0);
  });
  it('ไม่รองรับ / ขอไม่ได้ → ไม่ error', async () => {
    const none = createWake({ nav: {}, doc: new EventTarget() });
    assert.equal(none.supported, false);
    await none.want(true); none.stop();
    await createWake(fake({ fail: true })).want(true);
  });
});
