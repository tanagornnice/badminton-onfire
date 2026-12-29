// Unit test: js/router.js — หน้าเดียวพัง ต้องไม่ลากทั้งแอป — รันผ่าน: npm run test:unit
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';

const outlet = { focus() {}, replaceChildren() { this.shown = null; }, animate: () => ({}), getAnimations: () => [] };
let router, hashchange;
const go = (hash) => { globalThis.location.hash = hash; hashchange(); };

before(async () => {
  globalThis.location = { hash: '#/bad' };
  globalThis.window = { addEventListener: (k, fn) => { hashchange = fn; }, scrollTo() {} };
  globalThis.document = { activeElement: {}, body: null };
  globalThis.matchMedia = () => ({ matches: true });
  router = await import('../js/router.js');
  router.route('/ok', (o) => { o.shown = 'ok'; });
  router.route('/bad', () => { throw new Error('วาดไม่ได้'); });
  router.route('/s/:sid', (o, p) => { o.shown = p.sid; });
  router.setNotFound((o) => { o.shown = 'ไม่พบ'; });
});

describe('router', () => {
  it('หน้าแรกที่เปิดพัง → แสดงหน้า error แทน แอปยังเริ่มได้ และแจ้ง error', () => {
    const seen = [];
    router.setFailed((o, err) => { o.shown = 'พัง'; seen.push(err.message); });
    router.startRouter(outlet);
    assert.equal(outlet.shown, 'พัง');
    assert.deepEqual(seen, ['วาดไม่ได้']);
  });
  it('ไปหน้าอื่นต่อได้', () => {
    go('#/ok');
    assert.equal(outlet.shown, 'ok');
  });
  it('ลิงก์ที่ตัวอักษรขาด (%E0%) → ไม่พบหน้านี้', () => {
    go('#/s/%E0%B8');
    assert.equal(outlet.shown, 'ไม่พบ');
  });
});
