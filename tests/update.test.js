// Unit test: js/update.js — แถบ "มีเวอร์ชันใหม่" — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { watchUpdate, CHECK_EVERY_MS } from '../js/update.js';

const target = (o = {}) => { const on = {}; return { ...o, addEventListener: (k, fn) => { on[k] = fn; }, fire: (k) => on[k]?.() }; };
function setup(controller) {
  const sw = target({ controller }), doc = target({ hidden: false });
  let t = 1000, shown = 0, checks = 0;
  const u = watchUpdate({ sw, doc, now: () => t, onReady: () => { shown += 1; } });
  u.use({ update: async () => { checks += 1; } });
  return { sw, doc, wait: (ms) => { t += ms; }, shown: () => shown, checks: () => checks };
}

describe('watchUpdate', () => {
  it('ชุดใหม่เข้าแทนชุดเก่าขณะเปิดอยู่ → บอก', () => {
    const p = setup({});
    p.sw.fire('controllerchange');
    assert.equal(p.shown(), 1);
  });
  it('เปิดแอปครั้งแรกในเครื่อง → ไม่บอก, แต่ครั้งถัดไปบอก', () => {
    const p = setup(null);
    p.sw.fire('controllerchange');
    assert.equal(p.shown(), 0);
    p.sw.fire('controllerchange');
    assert.equal(p.shown(), 1);
  });
  it('กลับมาเปิดหลังพักเกิน 1 ชั่วโมง → ถามหาของใหม่ครั้งเดียว', () => {
    const p = setup({});
    p.doc.fire('visibilitychange');
    assert.equal(p.checks(), 0, 'เพิ่งเปิด เบราว์เซอร์ถามให้แล้ว');
    p.wait(CHECK_EVERY_MS + 1);
    p.doc.hidden = true; p.doc.fire('visibilitychange');
    assert.equal(p.checks(), 0, 'กำลังออกจากแอป');
    p.doc.hidden = false; p.doc.fire('visibilitychange'); p.doc.fire('visibilitychange');
    assert.equal(p.checks(), 1);
  });
  it('เน็ตหลุดตอนถาม → เงียบ', async () => {
    const sw = target({ controller: {} }), doc = target({ hidden: false });
    let t = 0;
    const u = watchUpdate({ sw, doc, now: () => t, onReady() {} });
    u.use({ update: () => Promise.reject(new Error('offline')) });
    t = CHECK_EVERY_MS + 1;
    doc.fire('visibilitychange');
    await new Promise((r) => setTimeout(r, 5));   // ไม่มีใครรับ = node ทำให้เทสต์ล้ม
  });
});
