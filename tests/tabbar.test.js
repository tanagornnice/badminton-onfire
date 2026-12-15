// Unit test: js/tabbar.js — แท็บไหน active / ลิงก์ชี้ไปรอบไหน / ซ่อนในหน้า admin
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { tabState } from '../js/tabbar.js';

const active = (t) => t.items.find((i) => i.active)?.key ?? null;
const href = (t, key) => t.items.find((i) => i.key === key).href;

describe('tabState', () => {
  it('ซ่อนในหน้า admin', () => {
    assert.equal(tabState('/admin').visible, false);
    assert.equal(tabState('/admin/s/x/queue', 'x').visible, false);
  });
  it('หน้าในรอบ: active ตาม path และใช้ sid จาก path', () => {
    assert.equal(active(tabState('/s/abc')), 'signup');
    assert.equal(active(tabState('/s/abc/queue')), 'queue');
    assert.equal(active(tabState('/s/abc/stats')), 'stats');
    assert.equal(active(tabState('/s/abc/bill')), 'pay');
    const t = tabState('/s/abc/queue', 'old');
    assert.equal(t.sid, 'abc');
    assert.equal(href(t, 'pay'), '#/s/abc/bill');
  });
  it('หน้าสถิติรวม: active สถิติ, ลิงก์อื่นใช้รอบล่าสุด', () => {
    const t = tabState('/stats/all', 'abc');
    assert.equal(active(t), 'stats');
    assert.equal(href(t, 'queue'), '#/s/abc/queue');
  });
  it('ยังไม่รู้รอบ → แท็บที่ต้องใช้รอบพาไปหน้าแรก, สถิติไปสถิติรวม', () => {
    const t = tabState('/', null);
    assert.equal(active(t), 'signup');
    assert.equal(href(t, 'queue'), '#/');
    assert.equal(href(t, 'pay'), '#/');
    assert.equal(href(t, 'stats'), '#/stats');
  });
  it('หน้าก๊วน (#/g/:gid): ไม่ใช้รอบล่าสุด ลิงก์ไปหน้าก๊วน / สถิติของก๊วน', () => {
    const home = tabState('/g/gB', 'old');
    assert.equal(active(home), 'signup');
    assert.equal(home.sid, null);
    assert.equal(href(home, 'queue'), '#/g/gB');
    assert.equal(href(home, 'stats'), '#/g/gB/stats');
    assert.equal(active(tabState('/g/gB/stats/all', 'old')), 'stats');
  });
  it('โปรไฟล์แทนช่องก๊วน: 5 ช่อง คิวสดอยู่กลาง', () => {
    const t = tabState('/s/abc');
    assert.deepEqual(t.items.map((i) => i.key), ['signup', 'stats', 'queue', 'pay', 'profile']);
    assert.equal(href(t, 'profile'), '#/me');
  });
  it('โปรไฟล์: active เฉพาะของตัวเอง, แท็บอื่นยังชี้รอบล่าสุด', () => {
    const t = tabState('/me', 'abc');
    assert.equal(active(t), 'profile');
    assert.equal(href(t, 'queue'), '#/s/abc/queue');
    assert.equal(active(tabState('/p/m01', 'abc', 'm01')), 'profile');
    assert.equal(active(tabState('/p/m02', 'abc', 'm01')), null);
    assert.equal(active(tabState('/p/m02', 'abc', null)), null);
  });
  it('หน้าสถานะระบบ: ไม่มีแท็บ active', () => {
    assert.equal(active(tabState('/status', 'abc')), null);
  });
});
