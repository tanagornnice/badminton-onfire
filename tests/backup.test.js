import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { backupFileName, backupStatus, buildBackup, openBackup, pack, planRestore, restoreSummary, roundWrites, unpack } from '../js/backup.js';

class Ts {
  constructor(seconds, nanoseconds) { this.seconds = seconds; this.nanoseconds = nanoseconds; }
  toMillis() { return this.seconds * 1000 + Math.floor(this.nanoseconds / 1e6); }
}
const ts = (s, n = 0) => new Ts(s, n);
const NOW = Date.UTC(2026, 11, 22);
const input = () => ({
  now: NOW,
  group: { id: 'main', groupName: 'ก๊วนทดสอบ', promptpayPhone: '0800000000', createdBy: 'uid1', lastBackupAt: ts(1) },
  members: [{ id: 'm1', name: 'ผู้เล่น1', level: 2, figure: 'f', lineKey: 'k'.repeat(64), uids: ['uid1'], joinedFrom: 'idOfOtherGroup', profile: { bio: 'x', updatedAt: ts(5, 123456789) } }],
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
    assert.equal(data.members[0].figure, 'f');
  });
  it('ไม่มีกุญแจ LINE รหัสเครื่อง หรือรหัสบัญชีในไฟล์', async () => {
    const text = await buildBackup(input());
    for (const s of ['uid1', 'kkkk', 'lineKey', 'uids', 'shuttleLast', 'endedBy', 'joinedFrom', 'idOfOtherGroup']) assert.ok(!text.includes(s), s);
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

describe('นำกลับ', () => {
  const data = () => ({
    group: { id: 'old', groupName: 'เก่า', promptpayPhone: '0800000000', seasons: [{ name: 'S1', from: '2026-12-01' }], talliesReady: 2 },
    members: [{ id: 'm1', name: 'ก' }, { id: 'm2', name: 'ข' }],
    rounds: [
      { id: 's2', date: '2026-12-15', groupId: 'old', entries: [], games: [] },
      { id: 's1', date: '2026-12-08', groupId: 'old', entries: [], games: [] },
    ],
  });
  const ids = (list) => list.map((x) => x.id);

  it('เอาเฉพาะที่หายไป เรียงตามวันที่', () => {
    const p = planRestore(data(), { group: { id: 'old' }, members: [{ id: 'm1', name: 'ก', groupId: 'old' }], sessions: [{ id: 's3', groupId: 'old' }] });
    assert.deepEqual([ids(p.members), ids(p.rounds), p.keptMembers, p.keptRounds, p.settings, p.foreign], [['m2'], ['s1', 's2'], 1, 0, {}, false]);
  });
  it('ของที่ยังอยู่ในก๊วนอื่นก็ไม่แตะ', () => {
    const p = planRestore(data(), { group: { id: 'new' }, members: [{ id: 'm1', groupId: 'old' }, { id: 'm2', groupId: 'old' }], sessions: [{ id: 's1', groupId: 'old' }, { id: 's2', groupId: 'old', restoring: true }] });
    assert.deepEqual([ids(p.members), ids(p.rounds)], [[], []]);
  });
  it('รอบที่ค้างกลางทาง ทำต่อ', () => {
    const p = planRestore(data(), { group: { id: 'old' }, members: [], sessions: [{ id: 's1', groupId: 'old', restoring: true }, { id: 's2', groupId: 'old' }] });
    assert.deepEqual(ids(p.rounds), ['s1']);
  });
  it('ก๊วนใหม่ที่ว่าง: เติมเฉพาะค่าตั้งที่ยังไม่ได้ใส่ / มีรอบแล้ว = ไม่แตะ', () => {
    const now = { group: { id: 'new', groupName: 'ใหม่', promptpayPhone: '', payVia: 'khunthong' }, members: [{ id: 'x', name: 'ก', groupId: 'new' }], sessions: [] };
    const p = planRestore(data(), now);
    assert.deepEqual(p.settings, { promptpayPhone: '0800000000', seasons: [{ name: 'S1', from: '2026-12-01' }] });
    assert.deepEqual(p.sameNames, ['ก']);
    assert.deepEqual(planRestore(data(), { ...now, sessions: [{ id: 'z', groupId: 'new' }] }).settings, {});
  });
  it('คนที่ลบข้อมูลไปแล้ว ไม่กลับมาเป็นชื่อเดิมจากไฟล์เก่า', () => {
    const file = { ...data(), rounds: [{ id: 's1', date: '2026-12-08', groupId: 'old', games: [], entries: [{ id: 'm1', name: 'ก', note: 'มาสาย', paid: true }, { id: 'm2', name: 'ข', note: 'ข' }] }] };
    const p = planRestore(file, { group: { id: 'old' }, sessions: [], members: [{ id: 'm1', name: 'อดีตสมาชิก1', removed: true, active: false, groupId: 'old' }] });
    assert.deepEqual(ids(p.members), ['m2']);
    assert.deepEqual(p.rounds[0].entries, [{ id: 'm1', name: 'อดีตสมาชิก1', note: '', paid: true }, { id: 'm2', name: 'ข', note: 'ข' }]);
  });
  it('id แปลก = ไม่รับ', () => {
    const now = { group: { id: 'old' }, members: [], sessions: [] };
    for (const id of ['', 'a/b', 5, undefined]) assert.throws(() => planRestore({ ...data(), members: [{ id }] }, now), /ถูกแก้/);
    assert.throws(() => planRestore({ ...data(), rounds: [{ id: 's9' }] }, now), /ถูกแก้/);
  });
  it('วิธีจัดคู่และคู่ที่ล็อกกลับมาครบ', async () => {
    const x = input();
    Object.assign(x.rounds[0], { pairStyle: 'near', pairLocks: [{ a: 'm1', b: 'm2' }] });
    const [round] = (await openBackup(await buildBackup(x))).rounds;
    const { session } = roundWrites(round, 'main');
    assert.deepEqual([session.pairStyle, session.pairLocks], ['near', [{ a: 'm1', b: 'm2' }]]);
  });
  it('เกมที่กำลังเล่นไม่เอากลับ และแยกผู้ชนะ', () => {
    const w = roundWrites({
      id: 's1', date: 'd', restoring: true,
      entries: [{ id: 'm1', currentGame: 'g2' }],
      games: [{ id: 'g1', status: 'done', winner: 'A' }, { id: 'g2', status: 'playing' }, { id: 'g3', status: 'done', winner: null }],
    }, 'new');
    assert.deepEqual(w, {
      session: { date: 'd', groupId: 'new' }, entries: [{ id: 'm1', currentGame: null }],
      games: [{ id: 'g1', status: 'done' }, { id: 'g3', status: 'done' }], winners: [{ id: 'g1', winner: 'A' }],
    });
    assert.deepEqual(roundWrites({ id: 's1', date: 'd', entries: [], games: [] }, 'main').session, { date: 'd' });
  });
  it('สรุปบอกจำนวน วันที่ และเตือนคนละก๊วน', () => {
    const p = planRestore(data(), { group: { id: 'new' }, members: [], sessions: [] });
    const text = restoreSummary(p, { from: 'เก่า', savedOn: 'วันนี้', formatDay: (d) => d });
    for (const s of ['2 รอบ: 2026-12-08, 2026-12-15', 'สมาชิก 2 คน: ก, ข', 'คนละก๊วน']) assert.ok(text.includes(s), s);
  });
});
