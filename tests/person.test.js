// คนเดียวกันในหลายก๊วน (js/person.js) — ผูก LINE เดียวกัน = คนเดียวกัน
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { personDocs, groupsOfPerson, savePlan, savedText, mismatch, photoWrites, knownHere, isBlankProfile, shortList, joinStep, joinDoc, copyMember } from '../js/person.js';

const K = 'a'.repeat(64), K2 = 'b'.repeat(64);
const at = (ms) => ({ toMillis: () => ms });
const prof = (x = {}) => ({ photo: 'data:A', bio: 'ตบหนัก', hand: 'right', spot: 'back', updatedAt: at(1), ...x });
const P = (id, groupId, x = {}) => ({ id, ...(groupId === 'main' ? {} : { groupId }), name: 'ผู้เล่น4', level: 2, active: true, lineKey: K, uids: ['me'], ...x });
const GROUPS = [{ id: 'main', groupName: 'ตัวอย่าง' }, { id: 'fri', groupName: 'วันศุกร์' }, { id: 'sat', groupName: 'วันเสาร์' }];
const title = (gid) => `ก๊วน ${GROUPS.find((g) => g.id === gid).groupName}`;

describe('ชื่อของคนเดียวกันทุกก๊วน', () => {
  it('LINE เดียวกัน ไม่เอาคนอื่นและชื่อที่ลบข้อมูลแล้ว', () => {
    const a = P('a', 'main'), b = P('b', 'fri');
    const all = [a, b, P('c', 'sat', { lineKey: K2 }), P('d', 'sat', { removed: true, active: false })];
    assert.deepEqual(personDocs(all, a), [a, b]);
  });
  it('ยังไม่ผูก LINE = รู้จักแค่ชื่อในก๊วนนี้ (ชื่อเหมือนกันไม่ใช่คนเดียวกัน)', () => {
    const a = P('a', 'main', { lineKey: undefined }), b = P('b', 'fri', { lineKey: undefined });
    assert.deepEqual(personDocs([a, b], a), [a]);
  });
  it('ก๊วนที่อยู่: เรียงตามรายชื่อก๊วน ไม่นับที่ถูกปิดใช้งาน ยกเว้นชื่อที่เปิดดูอยู่', () => {
    const docs = [P('b', 'fri'), P('a', 'main'), P('c', 'sat', { active: false })];
    assert.deepEqual(groupsOfPerson(docs, GROUPS, 'a').map((g) => [g.gid, g.name, g.member.id]), [['main', 'ตัวอย่าง', 'a'], ['fri', 'วันศุกร์', 'b']]);
    assert.deepEqual(groupsOfPerson(docs, GROUPS, 'c').map((g) => g.gid), ['main', 'fri', 'sat']);
  });
  it('มี 2 ชื่อในก๊วนเดียว นับก๊วนเดียว และใช้ชื่อที่เปิดดูอยู่', () => {
    assert.deepEqual(groupsOfPerson([P('a', 'main'), P('a2', 'main')], GROUPS, 'a2').map((g) => g.member.id), ['a2']);
  });
  it('ก๊วนที่ลบไปแล้วหรือไม่มีชื่อก๊วน ไม่ทำให้พัง', () => {
    assert.deepEqual(groupsOfPerson([P('a', 'main'), P('z', 'gone')], [{ id: 'main' }], 'a').map((g) => g.name), ['ตบกัน']);
  });
});

describe('บันทึกโปรไฟล์ครั้งเดียวทุกก๊วน', () => {
  it('เขียนเฉพาะก๊วนที่เครื่องนี้ใช้ชื่อได้ ที่เหลือบอกเหตุผล', () => {
    const a = P('a', 'main'), b = P('b', 'fri', { uids: ['other'] }), c = P('c', 'sat', { active: false });
    const { targets, skipped } = savePlan([a, b, c], a, 'me');
    assert.deepEqual(targets, [a]);
    assert.deepEqual(skipped, [{ gid: 'fri', why: 'device' }, { gid: 'sat', why: 'off' }]);
  });
  it('ชื่อที่เปิดอยู่ถูกเขียนเสมอ แม้ข้อมูลในจอยังไม่ทันเห็นว่าเพิ่งจำเครื่องนี้', () => {
    const a = P('a', 'main', { uids: undefined });
    assert.deepEqual(savePlan([a], a, 'me').targets, [a]);
    assert.deepEqual(savePlan([], a, 'me').targets, [a]);
  });
  it('ข้อความหลังบันทึก', () => {
    assert.equal(savedText('บันทึกโปรไฟล์แล้ว', { targets: [1], skipped: [] }, title), 'บันทึกโปรไฟล์แล้ว');
    assert.equal(savedText('บันทึกโปรไฟล์แล้ว', { targets: [1, 2], skipped: [] }, title), 'บันทึกโปรไฟล์แล้วทั้ง 2 ก๊วน');
    assert.equal(savedText('บันทึกโปรไฟล์แล้ว', { targets: [1], skipped: [{ gid: 'fri', why: 'device' }] }, title),
      'บันทึกโปรไฟล์แล้ว แต่ก๊วน วันศุกร์ ยังไม่เปลี่ยน เพราะเครื่องนี้ยังใช้ชื่อในก๊วนนั้นไม่ได้');
    assert.equal(savedText('บันทึกโปรไฟล์แล้ว', { targets: [1, 2], skipped: [{ gid: 'sat', why: 'off' }] }, title),
      'บันทึกโปรไฟล์แล้ว 2 ก๊วน แต่ก๊วน วันเสาร์ ยังไม่เปลี่ยน เพราะชื่อถูกปิดใช้งาน');
  });
  it('รูปใหญ่: รูปใหม่ใส่ทุกก๊วน, ลบรูปลบทุกก๊วน', () => {
    const t = [P('a', 'main', { profile: prof() }), P('b', 'fri')];
    assert.deepEqual(photoWrites(t, t[0], { set: {} }), ['set', 'set']);
    assert.deepEqual(photoWrites(t, t[0], { remove: true }), ['drop', 'drop']);
  });
  it('รูปใหญ่: ไม่เปลี่ยนรูป → คัดลอกเฉพาะก๊วนที่รูปไม่ตรง ไม่แตะก๊วนที่ตรงแล้ว', () => {
    const src = P('a', 'main', { profile: prof() });
    const t = [src, P('b', 'fri', { profile: prof({ photo: 'data:B' }) }), P('c', 'sat', { profile: prof() }), P('d', 'sun')];
    assert.deepEqual(photoWrites(t, src, { keep: true }), [null, 'copy', null, 'copy']);
  });
  it('รูปใหญ่: ต้นทางไม่มีรูป → ลบเฉพาะก๊วนที่มีรูป', () => {
    const src = P('a', 'main', { profile: prof({ photo: null }) });
    assert.deepEqual(photoWrites([src, P('b', 'fri', { profile: prof() }), P('c', 'sat')], src, { keep: true }), [null, 'drop', null]);
  });
});

describe('โปรไฟล์ไม่ตรงกัน', () => {
  it('แถบเตือน: ไม่เกิน 2 ก๊วนบอกชื่อ มากกว่านั้นบอกจำนวน (ชื่อก๊วนยาว แถบต้องไม่ยาวเกินจอ)', () => {
    assert.equal(shortList(['ก๊วน ก']), 'ก๊วน ก');
    assert.equal(shortList(['ก๊วน ก', 'ก๊วน ข']), 'ก๊วน ก และก๊วน ข');
    assert.equal(shortList(['ก๊วน ก', 'ก๊วน ข', 'ก๊วน ค']), 'อีก 3 ก๊วน');
  });
  const ids = (m) => m && { source: m.source.id, figure: m.figure, targets: m.targets.map((d) => d.id), figureOnly: m.figureOnly };
  it('ตรงกันแล้ว / อยู่ก๊วนเดียว / ว่างทั้งคู่ = ไม่มีอะไรให้ทำ (เวลาบันทึกต่างกันไม่นับ)', () => {
    assert.equal(mismatch([P('a', 'main', { profile: prof() })], 'a'), null);
    assert.equal(mismatch([P('a', 'main', { profile: prof(), figure: 'f' }), P('b', 'fri', { profile: prof({ updatedAt: at(9) }), figure: 'f' })], 'a'), null);
    assert.equal(mismatch([P('a', 'main'), P('b', 'fri', { profile: prof({ photo: null, bio: '', hand: '', spot: '' }) })], 'a'), null);
  });
  it('ตั้งไว้คนละแบบ → ใช้อันที่เปิดดูอยู่', () => {
    const docs = [P('a', 'main', { profile: prof(), figure: 'f' }), P('b', 'fri', { profile: prof({ bio: 'อื่น' }), figure: 'f' })];
    assert.deepEqual(ids(mismatch(docs, 'a')), { source: 'a', figure: 'f', targets: ['b'], figureOnly: false });
    assert.deepEqual(ids(mismatch(docs, 'b')), { source: 'b', figure: 'f', targets: ['a'], figureOnly: false });
  });
  it('อันที่เปิดดูอยู่ว่าง → ใช้ของก๊วนที่ตั้งไว้ล่าสุดแทน ไม่เอาของว่างไปทับ', () => {
    const docs = [P('a', 'main'), P('b', 'fri', { profile: prof({ updatedAt: at(5) }) }), P('c', 'sat', { profile: prof({ bio: 'ใหม่กว่า', updatedAt: at(8) }) })];
    assert.deepEqual(ids(mismatch(docs, 'a')), { source: 'c', figure: null, targets: ['a', 'b'], figureOnly: false });
  });
  it('ตัวในสนามอย่างเดียวไม่ตรง', () => {
    const docs = [P('a', 'main', { profile: prof(), figure: 'f' }), P('b', 'fri', { profile: prof(), figure: 'm' })];
    assert.deepEqual(ids(mismatch(docs, 'a')), { source: 'a', figure: 'f', targets: ['b'], figureOnly: true });
  });
  it('ที่นี่ยังไม่เลือกตัวในสนาม แต่อีกก๊วนเลือกแล้ว → ชวนเอามาใช้ที่นี่', () => {
    const docs = [P('a', 'main', { profile: prof() }), P('b', 'fri', { profile: prof(), figure: 'm' })];
    assert.deepEqual(ids(mismatch(docs, 'a')), { source: 'b', figure: 'm', targets: ['a'], figureOnly: true });
    assert.equal(ids(mismatch(docs, 'b')).source, 'b');
  });
  it('isBlankProfile', () => {
    assert.equal(isBlankProfile({}), true);
    assert.equal(isBlankProfile({ profile: prof({ photo: null, bio: '', hand: '', spot: '' }) }), true);
    assert.equal(isBlankProfile({ profile: prof({ photo: null, bio: '', hand: 'left', spot: '' }) }), false);
  });
});

describe('เข้าก๊วนใหม่: แอดมินใส่ชื่อไว้ให้แล้ว', () => {
  const free = (id, gid, x = {}) => P(id, gid, { lineKey: undefined, uids: undefined, ...x });
  it('ชื่อเดียวกันที่ยังไม่มีใครผูก = ชื่อที่จะถาม + บอกโปรไฟล์และเครื่องที่จะใช้ต่อ', () => {
    const me = P('a', 'main', { profile: prof(), figure: 'f', uids: ['me', 'phone'] });
    const k = knownHere([me, free('b', 'fri'), free('x', 'fri', { name: 'ผู้เล่น5' })], 'fri', K, 'me');
    assert.equal(k.here.id, 'b');
    assert.equal(k.source.id, 'a');
    assert.equal(k.figure, 'f');
    assert.deepEqual(k.devices, ['phone']);
  });
  it('ไม่ถาม: ไม่มีชื่อซ้ำ / ผูกแล้ว / ปิดใช้งาน / ลบข้อมูลแล้ว', () => {
    const me = P('a', 'main');
    for (const other of [free('b', 'fri', { name: 'ผู้เล่น5' }), P('b', 'fri', { lineKey: K2 }), free('b', 'fri', { active: false }), free('b', 'fri', { removed: true }), free('b', 'sat')]) {
      assert.equal(knownHere([me, other], 'fri', K, 'me').here, null);
    }
  });
  it('ไม่มีชื่อในก๊วนอื่น หรือชื่อนั้นถูกปิดใช้งาน = คนใหม่', () => {
    assert.equal(knownHere([free('b', 'fri')], 'fri', K, 'me').source, null);
    assert.equal(knownHere([P('a', 'main', { active: false }), free('b', 'fri')], 'fri', K, 'me').here, null);
  });
  it('เครื่องนี้ยังไม่ได้รับอนุญาตในก๊วนเดิม → ไม่เอาเครื่องอื่นมาด้วย', () => {
    assert.deepEqual(knownHere([P('a', 'main', { uids: ['phone'] }), free('b', 'fri')], 'fri', K, 'me').devices, []);
  });
  it('อยู่ 2 ก๊วนแล้ว ใช้โปรไฟล์ที่ตั้งล่าสุด และไม่เอาชื่อของก๊วนนี้เองเป็นต้นทาง', () => {
    const docs = [P('a', 'main'), P('c', 'sat', { profile: prof(), name: 'ชื่อเก่า' }), P('z', 'fri', { profile: prof({ updatedAt: at(99) }) })];
    assert.equal(knownHere(docs, 'fri', K, 'me').source.id, 'c');
  });
});

describe('เข้าร่วมก๊วนเองผ่านลิงก์เชิญ', () => {
  const step = (docs, { on = true, uid = 'me' } = {}) => { const r = joinStep(docs, 'fri', K, uid, on); return [r.kind, r.source?.id, r.here?.id].filter(Boolean).join(' '); };
  const mine = P('a', 'main', { profile: prof() });
  it('มีโปรไฟล์ในก๊วนอื่น ก๊วนนี้เปิดลิงก์เชิญ → เข้าได้ด้วยชื่อนั้น', () => {
    assert.equal(step([mine]), 'join a');
  });
  it('ไม่มีโปรไฟล์ในก๊วนไหน / ชื่อเดิมถูกปิดหรือลบไปแล้ว → เลือกชื่อแบบเดิม', () => {
    assert.equal(step([]), 'new');
    assert.equal(step([P('a', 'main', { lineKey: K2 })]), 'new');
    assert.equal(step([P('a', 'main', { active: false })]), 'new');
    assert.equal(step([P('a', 'main', { removed: true })]), 'new');
  });
  it('แอดมินใส่ชื่อเดียวกันไว้และยังไม่มีใครผูก → ถามก่อนว่าใช่ไหม', () => {
    assert.equal(step([mine, P('b', 'fri', { lineKey: undefined })]), 'known a b');
  });
  it('ชื่อเดียวกันเป็นของคนอื่นแล้ว หรือถูกปิดใช้งาน → เข้าเองไม่ได้', () => {
    assert.equal(step([mine, P('b', 'fri', { lineKey: K2 })]), 'taken a');
    assert.equal(step([mine, P('b', 'fri', { lineKey: undefined, active: false })]), 'taken a');
    assert.equal(step([mine, P('b', 'fri', { lineKey: undefined, active: false, removed: true })]), 'join a', 'ลบข้อมูลไปแล้ว ไม่นับ');
  });
  it('ก๊วนไม่ได้เปิดลิงก์เชิญ → เข้าเองไม่ได้', () => {
    assert.equal(step([mine], { on: false }), 'closed a');
  });
  it('เครื่องนี้ยังใช้ชื่อเดิมไม่ได้ → ขออนุญาตก่อน; ชื่อที่ยังไม่จำเครื่องไหนเลย → เข้าได้', () => {
    assert.equal(step([mine], { uid: 'new' }), 'device a');
    assert.equal(step([P('a', 'main', { uids: [] })], { uid: 'new' }), 'join a');
    assert.equal(step([P('a', 'main', { uids: undefined })], { uid: 'new' }), 'join a');
  });
  it('อยู่หลายก๊วน: ใช้ชื่อที่เครื่องนี้ใช้ได้ก่อน แล้วค่อยดูโปรไฟล์ล่าสุด', () => {
    const newer = P('b', 'sat', { profile: prof({ updatedAt: at(9) }) });
    assert.equal(step([mine, newer]), 'join b');
    assert.equal(step([mine, { ...newer, uids: ['other'] }]), 'join a');
    assert.equal(step([mine, { ...newer, uids: [] }]), 'join a');
  });
  it('ข้อมูลของชื่อใหม่ = คัดลอกทุกอย่างจากชื่อเดิม + บอกที่มา', () => {
    const src = P('a', 'main', { level: 3, profile: prof(), figure: 'f', voiceSkip: true, createdAt: 1, joinedFrom: 'x', other: 2 });
    assert.deepEqual(joinDoc(src, 'fri'), { groupId: 'fri', name: 'ผู้เล่น4', level: 3, active: true, lineKey: K, uids: ['me'], profile: src.profile, figure: 'f', voiceSkip: true, joinedFrom: 'a' });
    assert.ok(!('joinedFrom' in copyMember(src, 'fri')), 'แอดมินเพิ่มให้ = ไม่ใช่เข้าร่วมเอง');
  });
});
