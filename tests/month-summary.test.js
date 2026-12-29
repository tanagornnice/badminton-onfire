// Unit test: js/month-summary.js — สรุปประจำเดือนส่งเข้า LINE
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { monthKey, monthFacts, formatMonthSummary } from '../js/month-summary.js';

const P = (id, over = {}) => ({ id, name: `ผู้เล่น${id.slice(1)}`, status: 'left', arrivedAt: 1, signedAt: 1, ...over });
const S = (date, over = {}) => ({ status: 'closed', date, courtFee: 600, shuttleCount: 6, shuttlePrice: 90, perHead: 114, ...over });
const G = (a, b, x, y) => ({ status: 'done', teamA: a, teamB: b, scoreA: x, scoreB: y });

describe('monthKey', () => {
  it('เดือนนี้ / เดือนก่อน (ข้ามปีได้)', () => {
    assert.equal(monthKey('2026-12-16'), '2026-12');
    assert.equal(monthKey('2026-12-16', -1), '2026-11');
    assert.equal(monthKey('2027-01-03', -1), '2026-12');
  });
});

describe('formatMonthSummary', () => {
  const rounds = [
    { session: S('2026-12-06'), entries: [P('p1'), P('p2'), P('p3'), P('p4'), P('guest_9', { name: 'แขกเอ' }), P('p8', { arrivedAt: null })],
      games: [G(['p1', 'p2'], ['p3', 'p4'], 21, 10), { status: 'playing', teamA: [], teamB: [] }] },
    { session: S('2026-12-13', { courtFee: 500, perHead: 150 }), entries: [P('p1'), P('p2'), P('p5'), P('guest_9', { name: 'แขกเอ' })],
      games: [G(['p1', 'guest_9'], ['p2', 'p5'], 21, 19), G(['p1', 'p5'], ['p2', 'guest_9'], 5, 21)] },
  ];
  const names = new Map([['p1', 'ผู้เล่น1'], ['p2', 'ผู้เล่น2']]);

  it('ครบทุกบรรทัด: แขกนับเป็นคนมาแต่ไม่ติดอันดับ', () => {
    assert.equal(formatMonthSummary({ groupName: 'ตัวอย่าง', month: '2026-12', rounds, names }), [
      '📊 สรุปเดือน ธ.ค. 2569 — ก๊วน ตัวอย่าง',
      'เล่น 2 รอบ · 3 เกม',
      'มาเล่น 6 คน · เฉลี่ย 4.5 คน/รอบ',
      'มาบ่อยสุด: ผู้เล่น1, ผู้เล่น2 (2 รอบ)',
      'ชนะเยอะสุด: ผู้เล่น1, ผู้เล่น2 (2 เกม)',
      'ค่าใช้จ่าย 2,180 บาท (คอร์ท 1,100 + ลูก 1,080)',
      'ใช้ลูก 12 ลูก · เฉลี่ยคนละ 132 บาท/รอบ',
    ].join('\n'));
  });
  it('monthFacts (ข้อมูลของรูปสรุป): ไม่มีเรื่องเงินหลุดไปในรูป', () => {
    const f = monthFacts({ groupName: 'ตัวอย่าง', month: '2026-12', rounds, names });
    assert.deepEqual(f.visits, { ids: ['p1', 'p2'], names: ['ผู้เล่น1', 'ผู้เล่น2'], more: 0, value: 2 });
    assert.deepEqual(f.wins, { ids: ['p1', 'p2'], names: ['ผู้เล่น1', 'ผู้เล่น2'], more: 0, value: 2 });
    assert.deepEqual([f.rounds, f.games, f.people, f.shuttles], [2, 3, 6, 12]);
    assert.equal(monthFacts({ groupName: '', month: '2026-12', rounds: [], names }), null);
  });
  it('ไม่มีรอบ → null', () => {
    assert.equal(formatMonthSummary({ groupName: 'ก', month: '2026-12', rounds: [], names }), null);
  });
  it('ไม่มีสกอร์/ค่าใช้จ่าย → ไม่แสดงบรรทัดนั้น, เสมอกันเกิน 3 คน → และอีก N คน', () => {
    const text = formatMonthSummary({ groupName: '', month: '2026-12', names: new Map(),
      rounds: [{ session: S('2026-12-06', { courtFee: 0, shuttleCount: 0, perHead: 0 }), entries: ['p1', 'p2', 'p3', 'p4', 'p5'].map((id) => P(id)), games: [] }] });
    assert.deepEqual(text.split('\n'), [
      '📊 สรุปเดือน ธ.ค. 2569 — ก๊วน', 'เล่น 1 รอบ', 'มาเล่น 5 คน',
      'มาบ่อยสุด: ผู้เล่น1, ผู้เล่น2, ผู้เล่น3 และอีก 2 คน (1 รอบ)',
    ]);
  });
});
