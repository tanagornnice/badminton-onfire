import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { backupFileName, backupStatus, buildBackup, openBackup, pack, unpack } from '../js/backup.js';

class Ts {
  constructor(seconds, nanoseconds) { this.seconds = seconds; this.nanoseconds = nanoseconds; }
  toMillis() { return this.seconds * 1000 + Math.floor(this.nanoseconds / 1e6); }
}
const ts = (s, n = 0) => new Ts(s, n);
const NOW = Date.UTC(2026, 11, 22);
const input = () => ({
  now: NOW,
  group: { id: 'main', groupName: 'ก๊วนทดสอบ', promptpayPhone: '0800000000', createdBy: 'uid1', lastBackupAt: ts(1) },
  members: [{ id: 'm1', name: 'ผู้เล่น1', level: 2, lineKey: 'k'.repeat(64), uids: ['uid1'], profile: { bio: 'x', updatedAt: ts(5, 123456789) } }],
  rounds: [{
    id: 's1', date: '2026-12-15', courts: [{ id: 1, active: true }], shuttleLast: { by: 'uid1' }, createdBy: 'uid1', perHead: 112.5,
    entries: [{ id: 'm1', name: 'ผู้เล่น1', paid: true, arrivedAt: ts(9), waitSince: null }],
    games: [{ id: 'g1', teamA: ['m1'], teamB: ['m2'], scoreA: 21, scoreB: 15, endedBy: 'uid1' }],
  }],
});

describe('ไฟล์สำรอง', () => {
  it('เปิดกลับได้ข้อมูลเดิม รวมเวลาระดับนาโนวินาที', async () => {
    const data = await openBackup(await buildBackup(input()));
    assert.equal(data.createdAt, '2026-12-22T00:00:00.000Z');
    assert.deepEqual(data.group, { id: 'main', groupName: 'ก๊วนทดสอบ', promptpayPhone: '0800000000' });
    const [round] = data.rounds;
    assert.equal(round.perHead, 112.5);
    assert.deepEqual(unpack(round.entries[0], ts), { id: 'm1', name: 'ผู้เล่น1', paid: true, arrivedAt: ts(9), waitSince: null });
    assert.deepEqual(unpack(data.members[0].profile, ts).updatedAt, ts(5, 123456789));
    assert.equal(round.games[0].scoreA, 21);
  });
  it('ไม่มีกุญแจ LINE รหัสเครื่อง หรือรหัสบัญชีในไฟล์', async () => {
    const text = await buildBackup(input());
    for (const s of ['uid1', 'kkkk', 'lineKey', 'uids', 'shuttleLast', 'endedBy']) assert.ok(!text.includes(s), s);
  });
  it('ไม่รับไฟล์อื่น คนละรุ่น ถูกแก้ หรือขาด', async () => {
    const text = await buildBackup(input());
    await assert.rejects(openBackup('hello'), /ไม่ใช่ไฟล์สำรอง/);
    await assert.rejects(openBackup('null'), /ไม่ใช่ไฟล์สำรอง/);
    await assert.rejects(openBackup(text.slice(0, -20)), /ไม่ใช่ไฟล์สำรอง/);
    await assert.rejects(openBackup(text.replace('"version":1', '"version":9')), /คนละรุ่น/);
    await assert.rejects(openBackup(text.replace('"scoreA":21', '"scoreA":20')), /ถูกแก้/);
  });
  it('ชนิดข้อมูลที่ไม่รู้จัก = error ไม่เก็บผิดเงียบ ๆ', () => {
    assert.throws(() => pack({ a: new Map() }), /สำรองไม่ได้/);
    assert.throws(() => pack({ a: NaN }), /สำรองไม่ได้/);
  });
});

describe('ชื่อไฟล์และสถานะ', () => {
  it('ตัดอักขระที่ใช้ในชื่อไฟล์ไม่ได้', () => {
    assert.equal(backupFileName('ก๊วน A/B: วันอังคาร', '2026-12-22'), 'tobgan-ก๊วน-A-B-วันอังคาร-2026-12-22.json');
    assert.equal(backupFileName('', '2026-12-22'), 'tobgan-2026-12-22.json');
  });
  it('บอกวันล่าสุด และเตือนเมื่อเกิน 30 วัน', () => {
    const day = () => 'วันนั้น', D = 864e5;
    assert.equal(backupStatus(null, NOW, day), 'ยังไม่เคยสำรอง');
    assert.equal(backupStatus(NOW - 30 * D, NOW, day), 'ล่าสุด วันนั้น');
    assert.equal(backupStatus(NOW - 31 * D, NOW, day), 'ล่าสุด วันนั้น · เกิน 30 วันแล้ว');
  });
});
