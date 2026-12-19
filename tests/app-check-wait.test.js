import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { limitWait } from '../js/app-check-wait.js';

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('App Check: จำกัดเวลารอ', () => {
  it('ได้ token / ได้ error ทันเวลา → ส่งต่อตามเดิม', async () => {
    assert.equal(await limitWait(async () => 'tok', 1000)(), 'tok');
    await assert.rejects(limitWait(async () => { throw new Error('403'); }, 1000)(), /403/);
  });
  it('ค้าง → error เมื่อครบเวลา, ครั้งต่อไปไม่รอเต็มเวลา และไม่ขอซ้ำ', async () => {
    let calls = 0;
    const get = limitWait(() => { calls++; return new Promise(() => {}); }, 60);
    await assert.rejects(get(), /ไม่ตอบกลับ/);
    const t = performance.now();
    await assert.rejects(get(), /ไม่ตอบกลับ/);
    assert.ok(performance.now() - t < 50);
    assert.equal(calls, 1);
  });
  it('ตัวที่ค้างตอบกลับมาทีหลัง → ครั้งต่อไปขอใหม่ได้ปกติ', async () => {
    const jobs = [];
    const get = limitWait(() => new Promise((r) => jobs.push(r)), 10);
    await assert.rejects(get());
    jobs[0]('late');
    await tick();
    const next = get();
    jobs[1]('fresh');
    assert.equal(await next, 'fresh');
  });
});
