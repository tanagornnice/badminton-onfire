// Unit test: js/tabbar.js — แท็บไหน active / ลิงก์ชี้ไปรอบไหน / ซ่อนในหน้า admin
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { tabState, lastSidKey } from '../js/tabbar.js';

const active = (t) => t.items.find((i) => i.active)?.key ?? null;
const href = (t, key) => t.items.find((i) => i.key === key).href;

describe('tabState', () => {
  it('ลิงก์ที่ตัวอักษรขาด (%E0%B8) → เมนูยังขึ้น เหมือนหน้าที่ไม่รู้รอบ', () => {
    for (const path of ['/s/%E0%B8', '/g/%E0%B8']) {
      const t = tabState(path);
      assert.equal(t.visible, true);
      assert.equal(t.sid, null);
      assert.equal(t.items[0].href, '#/');
    }
  });
  it('ซ่อนในหน้า admin', () => {
    assert.equal(tabState('/admin').visible, false);
    assert.equal(tabState('/admin/s/x/queue', 'x').visible, false);
  });
  it('ซ่อนในจอข้างสนาม', () => {
    assert.equal(tabState('/s/x/board', 'y').visible, false);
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
    for (const p of ['/help', '/help/report', '/privacy']) assert.equal(active(tabState(p, 'abc')), 'profile', p);
    assert.equal(active(tabState('/p/m02', 'abc', null)), null);
  });
  it('หน้าสถานะระบบ: ไม่มีแท็บ active', () => {
    assert.equal(active(tabState('/status', 'abc')), null);
  });

  // รู้รอบที่เปิดอยู่แล้ว
  const today = { open: ['now', 'next'], live: { id: 'now', today: true } };
  const hrefs = (t) => Object.fromEntries(t.items.map((i) => [i.key, i.href]));
  it('ดูบิลรอบที่ปิดแล้ว → ลงชื่อ/คิวสดกลับไปรอบวันนี้ แต่สถิติ/จ่ายเงินยังเป็นรอบที่ดู', () => {
    const t = hrefs(tabState('/s/old/bill', 'now', null, today));
    assert.deepEqual([t.signup, t.queue, t.stats, t.pay], ['#/s/now', '#/s/now/queue', '#/s/old/stats', '#/s/old/bill']);
  });
  it('ดูรอบสัปดาห์หน้าขณะวันนี้กำลังเล่น → คิวสด = วันนี้, ลงชื่อ = รอบที่ดู', () => {
    const t = hrefs(tabState('/s/next', 'now', null, today));
    assert.deepEqual([t.signup, t.queue], ['#/s/next', '#/s/now/queue']);
  });
  it('วันนี้ไม่มีรอบ → คิวสดตามรอบที่เปิดดู', () => {
    const r = { open: ['n1', 'n2'], live: { id: 'n1', today: false } };
    assert.equal(hrefs(tabState('/s/n2', null, null, r)).queue, '#/s/n2/queue');
    assert.equal(hrefs(tabState('/me', 'n2', null, r)).signup, '#/s/n2');
    assert.equal(hrefs(tabState('/me', 'gone', null, r)).signup, '#/s/n1');
  });
  it('ปิดรอบหมดแล้ว → จ่ายเงินยังไปบิลล่าสุด, ลงชื่อ/คิวสดไปหน้าแรก', () => {
    const t = hrefs(tabState('/me', 'old', null, { open: [], live: null }));
    assert.deepEqual([t.signup, t.queue, t.pay], ['#/', '#/', '#/s/old/bill']);
    assert.equal(hrefs(tabState('/g/main', 'old', null, { open: [], live: null })).pay, '#/s/old/bill');
  });
  it('หน้าก๊วน: ลงชื่อ = รายการรอบ, คิวสด = รอบวันนี้', () => {
    const t = hrefs(tabState('/g/main', null, null, today));
    assert.deepEqual([t.signup, t.queue, t.stats], ['#/g/main', '#/s/now/queue', '#/g/main/stats']);
  });
  it('เพิ่งดูรอบสัปดาห์หน้า แล้วไปหน้าโปรไฟล์ → จ่ายเงิน = รอบวันนี้', () => {
    assert.equal(hrefs(tabState('/me', 'next', null, today)).pay, '#/s/now/bill');
    assert.equal(hrefs(tabState('/me', 'old', null, today)).pay, '#/s/old/bill');
  });
  it('จำรอบล่าสุดแยกต่อก๊วน', () => {
    assert.equal(lastSidKey('main'), 'badminton.lastSid');
    assert.notEqual(lastSidKey('gB'), lastSidKey('main'));
  });
});
