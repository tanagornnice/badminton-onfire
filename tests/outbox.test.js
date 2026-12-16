// Unit test: js/outbox.js — กดตอนออฟไลน์ต้องไม่ค้าง และนับรายการรอส่งถูก
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createOutbox, netLabel } from '../js/outbox.js';

const deferred = () => { let ok; let fail; const promise = new Promise((a, b) => { ok = a; fail = b; }); return { promise, ok, fail }; };
const tick = () => new Promise((r) => setTimeout(r, 5));

describe('outbox.send', () => {
  it('มีเน็ตและ server ตอบทัน = sent ไม่นับค้าง', async () => {
    const box = createOutbox();
    assert.equal(await box.send(Promise.resolve()), 'sent');
    assert.equal(box.count(), 0);
    assert.equal(box.offline(), false);
  });
  it('ออฟไลน์ = คืนทันที นับค้าง แล้วลดเมื่อส่งได้', async () => {
    const saves = [];
    const box = createOutbox({ online: () => false, waitMs: 1e6, save: (n) => saves.push(n) });
    const a = deferred(); const b = deferred();
    assert.equal(await box.send(a.promise), 'queued');
    assert.equal(await box.send(b.promise), 'queued');
    assert.equal(box.count(), 2);
    a.ok(); await tick();
    assert.equal(box.count(), 1);
    b.ok(); await tick();
    assert.deepEqual(saves, [1, 2, 1, 0]);
  });
  it('Wi-Fi ติดแต่ server ไม่ตอบ = รอแค่ครั้งแรก แล้วถือว่าออฟไลน์จนกว่าจะตอบ', async () => {
    const box = createOutbox({ waitMs: 10 });
    const a = deferred();
    assert.equal(await box.send(a.promise), 'queued');
    assert.equal(box.offline(), true);
    a.ok(); await tick();
    assert.equal(box.offline(), false);
  });
  it('server ไม่รับทันที = throw, ไม่รับทีหลัง = แจ้งผ่าน onFail', async () => {
    const box = createOutbox({ waitMs: 10 });
    await assert.rejects(box.send(Promise.reject(new Error('no'))), /no/);
    const errors = []; box.onFail((e) => errors.push(e.message));
    const a = deferred();
    await box.send(a.promise);
    a.fail(new Error('late')); await tick();
    assert.deepEqual(errors, ['late']);
    assert.equal(box.count(), 0);
  });
  it('ของค้างจากก่อนปิดแอปยังนับอยู่จนกว่าจะส่งครบ', () => {
    const box = createOutbox({ saved: 3 });
    assert.equal(box.count(), 3);
    assert.equal(box.offline(), false);
    box.clearLeftover();
    assert.equal(box.count(), 0);
  });
});

describe('netLabel', () => {
  it('ข้อความตามสถานะ', () => {
    assert.equal(netLabel(false, 0), null);
    assert.match(netLabel(true, 0), /^ออฟไลน์/);
    assert.equal(netLabel(true, 2), 'ออฟไลน์ · รอส่ง 2 รายการ');
    assert.match(netLabel(false, 2), /กำลังส่ง 2/);
  });
});
