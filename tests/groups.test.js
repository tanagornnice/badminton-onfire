// Unit test: js/groups.js — หลายก๊วน (ต้องตรงกับ firestore.rules: groupOfData / isGroupAdmin)
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAIN, groupIdOf, inGroup, adminGroupsOf, canAdminGroup, mergeGroups, groupTitle, memberKey, adminsAfterGroupDelete, roleName, soleGroup,
} from '../js/groups.js';

describe('groups', () => {
  it('doc เดิมที่ไม่มี groupId = ก๊วนแรก', () => {
    assert.equal(groupIdOf({}), MAIN);
    assert.equal(groupIdOf({ groupId: '' }), MAIN);
    assert.equal(groupIdOf(null), MAIN);
    assert.equal(groupIdOf({ groupId: 'gB' }), 'gB');
    const docs = [{ id: 1 }, { id: 2, groupId: 'gB' }, { id: 3, groupId: MAIN }];
    assert.deepEqual(docs.filter(inGroup(MAIN)).map((d) => d.id), [1, 3]);
    assert.deepEqual(docs.filter(inGroup('gB')).map((d) => d.id), [2]);
  });
  it('แอดมินที่ดูแลก๊วนเดียว → ก๊วนนั้น (หน้ารวมก๊วนไม่มีอะไรให้เลือก)', () => {
    const groups = [{ id: MAIN }, { id: 'gB' }, { id: 'gC' }];
    const co = (ids) => ({ isAdmin: true, adminGroups: ids, groups });
    assert.equal(soleGroup(co(['gB'])), 'gB');
    assert.equal(soleGroup(co(['gB', 'gC'])), null);
    assert.equal(soleGroup(co(['gB', 'ลบไปแล้ว'])), 'gB');
    assert.equal(soleGroup(co([])), null);
    assert.equal(soleGroup({ isAdmin: true, adminGroups: null, groups: [{ id: MAIN }] }), null);   // แอดมินหลัก: หน้ารวมมีสร้างก๊วน/แอดมิน
    assert.equal(soleGroup({ isAdmin: false, adminGroups: [], groups }), null);
    assert.equal(soleGroup({ isAdmin: true, adminGroups: ['gB'], groups: null }), null);
  });
  it('คำเรียกสิทธิ์', () => {
    assert.equal(roleName('owner'), 'แอดมินหลัก');
    assert.equal(roleName('coadmin'), 'แอดมินก๊วน');
  });
  it('สิทธิ์: owner ทุกก๊วน / co-admin เดิม = ก๊วนแรก / co-admin ตาม groups', () => {
    assert.equal(adminGroupsOf({ role: 'owner' }), null);
    assert.deepEqual(adminGroupsOf({ role: 'coadmin' }), [MAIN]);
    assert.deepEqual(adminGroupsOf({ role: 'coadmin', groups: ['gB'] }), ['gB']);
    assert.deepEqual(adminGroupsOf(undefined), []);
    const owner = { isAdmin: true, adminGroups: null };
    const coB = { isAdmin: true, adminGroups: ['gB'] };
    const anon = { isAdmin: false, adminGroups: [] };
    assert.equal(canAdminGroup(owner, 'gX'), true);
    assert.equal(canAdminGroup(coB, 'gB'), true);
    assert.equal(canAdminGroup(coB, MAIN), false);
    assert.equal(canAdminGroup(anon, MAIN), false);
  });
  it('รวมรายชื่อก๊วน: ก๊วนแรกก่อน แล้วเรียงชื่อ / ไม่ซ้ำ main', () => {
    const list = mergeGroups({ groupName: 'แรก' }, [
      { id: 'b', groupName: 'ข' }, { id: 'a', groupName: 'ก' }, { id: MAIN, groupName: 'ปลอม' },
    ]);
    assert.deepEqual(list.map((g) => g.id), [MAIN, 'a', 'b']);
    assert.equal(list[0].groupName, 'แรก');
    assert.equal(mergeGroups(null, [])[0].id, MAIN);
  });
  it('ชื่อแสดง + key จำชื่อในเครื่อง (ก๊วนแรกใช้ key เดิม)', () => {
    assert.equal(groupTitle({ groupName: 'ตบ' }), 'ก๊วน ตบ');
    assert.equal(groupTitle(null), 'ตบกัน');
    assert.equal(memberKey(MAIN), 'badminton.memberId');
    assert.equal(memberKey('gB'), 'badminton.memberId.gB');
  });
  it('ลบก๊วน: เอาก๊วนออกจาก co-admin เฉพาะคนที่ดูแลก๊วนนั้น', () => {
    const admins = [
      { id: 'own', role: 'owner' },
      { id: 'old', role: 'coadmin' },                          // ไม่มี groups = ก๊วนแรก → ไม่ต้องแก้
      { id: 'b', role: 'coadmin', groups: ['gB'] },
      { id: 'ab', role: 'coadmin', groups: [MAIN, 'gB'] },
      { id: 'c', role: 'coadmin', groups: ['gC'] },
    ];
    assert.deepEqual(adminsAfterGroupDelete(admins, 'gB'), [
      { id: 'b', groups: [] }, { id: 'ab', groups: [MAIN] },
    ]);
  });
});
