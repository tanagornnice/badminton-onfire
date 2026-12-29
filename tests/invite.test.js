// Unit test: js/invite.js — ลิงก์เชิญของก๊วน (รูปแบบรหัสต้องตรงกับ firestore.rules: joinCodes)
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newCode, isCode, inviteFrom, withInvite, withoutInvite, inviteGate, inviteText } from '../js/invite.js';

const CODE = 'AbCdEfGh01234567';
const APP = 'https://example.test/app/';

describe('รหัสเชิญ', () => {
  it('สุ่ม 16 ตัว ไม่ซ้ำกัน และตรงกับรูปแบบในกฎ', () => {
    const many = Array.from({ length: 500 }, () => newCode());
    assert.ok(many.every(isCode));
    assert.equal(new Set(many).size, 500);
    const [, inRules] = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8').match(/data\.code\.matches\('([^']+)'\)/);
    assert.ok(many.every((c) => new RegExp(inRules).test(c)));
  });
  it('ใช้ตัวอักษรครบทั้ง 62 ตัว', () => {
    assert.equal(new Set(Array.from({ length: 500 }, () => newCode()).join('')).size, 62);
  });
});

describe('รหัสในลิงก์', () => {
  it('ใส่รหัสแล้วอ่านกลับได้ และส่วนหลัง # คงเดิม (แอปเวอร์ชันเก่าเปิดได้)', () => {
    const url = withInvite(`${APP}#/s/S1`, 'gB', CODE);
    assert.equal(url, `${APP}?j=gB.${CODE}#/s/S1`);
    assert.deepEqual(inviteFrom(new URL(url).search), { gid: 'gB', code: CODE });
  });
  it('ไม่มีรหัส / ผิดรูปแบบ → null', () => {
    for (const s of ['', '?j=', '?j=gB', `?j=${CODE}`, '?j=gB.short', `?j=gB.${CODE}x`, `?j=a/b.${CODE}`, `?j=.${CODE}`, '?pair=1']) {
      assert.equal(inviteFrom(s), null, s);
    }
  });
  it('เอารหัสออกจากที่อยู่ โดยไม่แตะส่วนอื่น', () => {
    assert.equal(withoutInvite(`${APP}?j=gB.${CODE}#/s/S1`), `${APP}#/s/S1`);
    const left = new URL(withoutInvite(`${APP}?prod&j=gB.${CODE}&x=1#/s/S1`));
    assert.ok(left.searchParams.has('prod') && left.searchParams.get('x') === '1' && !left.searchParams.has('j'));
    assert.equal(left.hash, '#/s/S1');
  });
});

describe('เลือกชื่อได้หรือยัง', () => {
  const gate = (over) => inviteGate({ on: true, code: CODE, result: null, ...over });
  it('ก๊วนไม่ได้เปิดใช้ → เลือกได้เลย', () => assert.equal(gate({ on: false, code: null }), 'open'));
  it('ยังไม่รู้ว่าเปิดใช้ไหม → รอ', () => assert.equal(gate({ on: undefined }), 'wait'));
  it('ไม่มีรหัส → บอกให้เปิดลิงก์เชิญ', () => assert.equal(gate({ code: null }), 'none'));
  it('มีรหัส → ตรวจก่อน แล้วตามผล', () => {
    assert.equal(gate(), 'check');
    assert.equal(gate({ result: 'checking' }), 'wait');
    assert.equal(gate({ result: 'ok' }), 'open');
    assert.equal(gate({ result: 'error' }), 'error');
  });
  it('รหัสเก่า: ลบออกจากเครื่องแล้วก็ยังบอกว่าลิงก์เก่า', () => {
    assert.equal(gate({ result: 'old' }), 'old');
    assert.equal(gate({ result: 'old', code: null }), 'old');
  });
});

it('ข้อความเชิญ: ชื่อก๊วน + ลิงก์อยู่คนละบรรทัด', () => {
  const lines = inviteText('ทดสอบ', `${APP}?j=gB.${CODE}#/g/gB`).split('\n');
  assert.match(lines[0], /ก๊วน ทดสอบ/);
  assert.ok(lines.includes(`${APP}?j=gB.${CODE}#/g/gB`));
  assert.doesNotMatch(inviteText('', APP), /undefined|null/);
});
