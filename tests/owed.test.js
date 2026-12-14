// Unit tests: js/owed.js (ค้างจ่ายข้ามรอบ) — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { recentClosed, owedItem, owedByPerson, formatOwedSummary } from '../js/owed.js';

const S = (id, date, over = {}) => ({ id, date, status: 'closed', perHead: 100, ...over });
const E = (id, over = {}) => ({ id, name: id.replace('p', 'ผู้เล่น'), arrivedAt: 1, status: 'arrived', paid: false, ...over });

describe('recentClosed', () => {
  it('เฉพาะก๊วนนั้น + ปิดแล้ว + มี perHead, เรียงใหม่ → เก่า, ตัด n', () => {
    const list = [
      S('a', '2026-12-01'), S('b', '2026-12-08', { groupId: 'g2' }), S('c', '2026-12-10', { status: 'open' }),
      S('d', '2026-12-05', { perHead: null }), S('e', '2026-12-12'), S('f', '2026-11-20'),
    ];
    assert.deepEqual(recentClosed(list, 'main').map((s) => s.id), ['e', 'a', 'f']);
    assert.deepEqual(recentClosed(list, 'main', 2).map((s) => s.id), ['e', 'a']);
    assert.deepEqual(recentClosed(list, 'g2').map((s) => s.id), ['b']);
  });
});

describe('owedItem', () => {
  const s = S('s1', '2026-12-13', { perHead: 85.5 });
  it('มาแล้ว ยังไม่จ่าย → ค้าง', () => {
    assert.deepEqual(owedItem(s, E('p1')), { sid: 's1', date: '2026-12-13', amount: 85.5, claimed: false });
  });
  it('แจ้งโอนแล้ว → claimed', () => {
    assert.equal(owedItem(s, E('p1', { paidClaimedAt: 123 })).claimed, true);
  });
  it('ไม่ค้าง: จ่ายแล้ว / ยกเลิก / ไม่มา / ไม่มี entry / perHead null / รอบเปิด / ยอด 0', () => {
    assert.equal(owedItem(s, E('p1', { paid: true })), null);
    assert.equal(owedItem(s, E('p1', { status: 'cancelled' })), null);
    assert.equal(owedItem(s, E('p1', { arrivedAt: null })), null);
    assert.equal(owedItem(s, null), null);
    assert.equal(owedItem(S('x', '2026-12-13', { perHead: null }), E('p1')), null);
    assert.equal(owedItem(S('x', '2026-12-13', { status: 'open' }), E('p1')), null);
    assert.equal(owedItem(S('x', '2026-12-13', { perHead: 0 }), E('p1')), null);
  });
});

describe('owedByPerson', () => {
  it('รวมหลายรอบต่อคน (สตางค์ไม่เพี้ยน), เรียงยอดมาก → น้อย แล้วชื่อ', () => {
    const rows = owedByPerson([
      { session: S('s1', '2026-12-13', { perHead: 0.1 }), entries: [E('p1'), E('p2'), E('p3', { paid: true })] },
      { session: S('s2', '2026-12-06', { perHead: 0.2 }), entries: [E('p1'), E('p3')] },
    ]);
    assert.deepEqual(rows.map((r) => [r.id, r.total, r.items.length]), [['p1', 0.3, 2], ['p3', 0.2, 1], ['p2', 0.1, 1]]);
    assert.equal(rows[0].name, 'ผู้เล่น1');
  });
  it('ไม่มีใครค้าง → []', () => {
    assert.deepEqual(owedByPerson([{ session: S('s1', '2026-12-13'), entries: [E('p1', { paid: true })] }]), []);
  });
});

describe('formatOwedSummary', () => {
  it('หัว + บรรทัดละคน + รวม', () => {
    const rows = owedByPerson([
      { session: S('s1', '2026-12-13', { perHead: 85 }), entries: [E('p1'), E('p2', { paidClaimedAt: 1 })] },
      { session: S('s2', '2026-12-06', { perHead: 90 }), entries: [E('p1')] },
    ]);
    assert.equal(formatOwedSummary('ทดสอบ', rows), [
      '💰 ยอดค้างจ่าย ก๊วน ทดสอบ',
      'ผู้เล่น1: 175 บาท (13/12, 6/12)',
      'ผู้เล่น2: 85 บาท (13/12 แจ้งโอนแล้ว)',
      'รวม 260 บาท',
    ].join('\n'));
  });
  it('ไม่มีคนค้าง', () => {
    assert.equal(formatOwedSummary('ทดสอบ', []), '💰 ก๊วน ทดสอบ — ไม่มียอดค้างจ่าย ✅');
  });
});
