// Unit tests: js/line-text.js + js/roster.js — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatAnnouncement, formatThaiDate, parseLineList, courtCount, formatPromoted } from '../js/line-text.js';
import { splitRoster } from '../js/roster.js';

// ข้อความตัวอย่างจาก spec ข้อ 5.1 — ใน spec ย่อไว้แค่ลำดับ 1, 2, 8, 12
// ลำดับ 3–7, 9–11 เป็นชื่อสมมติที่เติมให้ครบ 12 คน (บรรทัดของ spec คงไว้ตามเดิมทุกตัวอักษร)
const SAMPLE = `@All
🏸✨ ตีแบดกันครับบ ใครอยากขยับตัว มาสนุกด้วยกันมั้ย~
📍 สปอร์ตทาวน์ รามอินทรา 23
🗓️ วันอาทิตย์ที่ 6 ธ.ค.
เวลา 17.00 - 19.00 น. (2 คอร์ด)
1. รุ่ง 17.30
2. มุก
3. ต้น
4.เอ
5. บี
6. ซี
7. ดี
8.มีนนี่
9. อี
10. เอฟ
11. จี
12.เพชรชมพู
——closed——`;

const NAMES = ['รุ่ง', 'มุก', 'ต้น', 'เอ', 'บี', 'ซี', 'ดี', 'มีนนี่', 'อี', 'เอฟ', 'จี', 'เพชรชมพู'];
const MEMBERS = NAMES.map((name, i) => ({ id: `m${i + 1}`, name, level: 2, active: true }));

describe('parseLineList', () => {
  it('ข้อความตัวอย่าง → 12 คน ตามลำดับเดิม', () => {
    const items = parseLineList(SAMPLE, MEMBERS);
    assert.equal(items.length, 12);
    assert.deepEqual(items.map((x) => x.name), NAMES);
    assert.deepEqual(items.map((x) => x.order), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    assert.ok(items.every((x) => x.waitlist === false));
  });
  it('"รุ่ง" มี note "17.30"', () => {
    const [first] = parseLineList(SAMPLE, MEMBERS);
    assert.equal(first.name, 'รุ่ง');
    assert.equal(first.note, '17.30');
  });
  it('"8.มีนนี่" (ไม่มีเว้นวรรคหลังจุด) parse ได้', () => {
    const items = parseLineList(SAMPLE, MEMBERS);
    assert.equal(items[7].name, 'มีนนี่');
    assert.equal(items[7].note, '');
  });
  it('บรรทัด header ไม่หลุดมาเป็นชื่อ (รวมบรรทัดเวลา 17.00 - 19.00)', () => {
    const names = parseLineList(SAMPLE, MEMBERS).map((x) => x.name);
    for (const bad of ['@All', 'เวลา', '00', '🏸✨', '📍']) assert.ok(!names.includes(bad), bad);
    assert.deepEqual(parseLineList('17.00 - 19.00\n17.00-19.00', MEMBERS), []);
  });
  it('จับคู่ชื่อกับสมาชิกแบบตรงทุกตัว (trim)', () => {
    const items = parseLineList(SAMPLE, MEMBERS);
    assert.deepEqual(items.map((x) => x.memberId), MEMBERS.map((m) => m.id));
    const spaced = parseLineList('1. มุก', [{ id: 'x', name: ' มุก ', level: 1 }]);
    assert.equal(spaced[0].memberId, 'x');
  });
  it('ชื่อที่ไม่รู้จัก → memberId null (ให้ admin เลือก)', () => {
    const [item] = parseLineList('1. ใครไม่รู้', MEMBERS);
    assert.equal(item.memberId, null);
    assert.deepEqual(item.candidates, []);
  });
  it('ชื่อซ้ำหลายคนใน members → memberId null + candidates', () => {
    const dup = [...MEMBERS, { id: 'm99', name: 'มุก', level: 1 }];
    const [item] = parseLineList('1. มุก', dup);
    assert.equal(item.memberId, null);
    assert.deepEqual(item.candidates, ['m2', 'm99']);
  });
  it('บรรทัดหลัง closed ที่มีเลขลำดับ = waitlist', () => {
    const text = `${SAMPLE}\nWaitlist:\n1. นก 18.00\n2.หมู`;
    const items = parseLineList(text, MEMBERS);
    assert.equal(items.length, 14);
    assert.deepEqual(items.slice(12).map((x) => [x.name, x.note, x.waitlist]),
      [['นก', '18.00', true], ['หมู', '', true]]);
  });
  it('ขีดยาวอย่างเดียว (ไม่มีคำว่า closed) ก็ถือเป็นตัวคั่น', () => {
    const items = parseLineList('1. รุ่ง\n──────\n1. มุก', MEMBERS);
    assert.deepEqual(items.map((x) => x.waitlist), [false, true]);
  });
  it('หมายเหตุหลายคำ + ตัดให้ ≤ 30 ตัวอักษร', () => {
    const [a] = parseLineList('1. รุ่ง มาสาย 17.30 นะ', MEMBERS);
    assert.equal(a.note, 'มาสาย 17.30 นะ');
    const [b] = parseLineList(`1. รุ่ง ${'x'.repeat(40)}`, MEMBERS);
    assert.equal(b.note.length, 30);
  });
  it('วงเล็บ ")" แทนจุดก็ได้ และ note ในวงเล็บ (จากประกาศของแอปเอง) ถอดวงเล็บออก', () => {
    const items = parseLineList('1) รุ่ง\n2. มุก (17.30)', MEMBERS);
    assert.deepEqual(items.map((x) => [x.name, x.note]), [['รุ่ง', ''], ['มุก', '17.30']]);
  });
  it('คนที่ลงชื่อในแอปไว้แล้ว → alreadySigned (ยกเลิกแล้วไม่นับ)', () => {
    const existing = [{ id: 'm1', status: 'signed' }, { id: 'm2', status: 'cancelled' }];
    const items = parseLineList(SAMPLE, MEMBERS, existing);
    assert.equal(items[0].alreadySigned, true);
    assert.equal(items[1].alreadySigned, false);
  });
  it('รองรับ \\r\\n (Windows)', () => {
    assert.equal(parseLineList(SAMPLE.replace(/\n/g, '\r\n'), MEMBERS).length, 12);
  });
});

// ---------- roster ----------
const mk = (n, over = {}) => Array.from({ length: n }, (_, i) => ({
  id: `e${String(i + 1).padStart(2, '0')}`, name: `คน${i + 1}`, note: '', status: 'signed', signedAt: 1000 + i, ...over,
}));

describe('splitRoster', () => {
  it('13 คน จุ 12 → คนที่ 13 อยู่ waitlist', () => {
    const r = splitRoster(mk(13), 12);
    assert.equal(r.confirmed.length, 12);
    assert.deepEqual(r.waitlist.map((e) => e.id), ['e13']);
    assert.equal(r.full, true);
  });
  it('ยกเลิก 1 คน → คนที่ 13 ขยับขึ้น confirmed', () => {
    const entries = mk(13);
    entries[4].status = 'cancelled';
    const r = splitRoster(entries, 12);
    assert.equal(r.confirmed.length, 12);
    assert.ok(r.confirmed.some((e) => e.id === 'e13'));
    assert.equal(r.waitlist.length, 0);
  });
  it('ยกเลิกแล้วลงใหม่ (signedAt ใหม่) → ไปต่อท้าย', () => {
    const entries = mk(13);
    entries[0].signedAt = 9999;
    const r = splitRoster(entries, 12);
    assert.deepEqual(r.waitlist.map((e) => e.id), ['e01']);
  });
  it('เรียงตาม signedAt ไม่ใช่ลำดับใน array + รองรับ Timestamp-like / Date / null', () => {
    const entries = [
      { id: 'a', status: 'signed', signedAt: null },                       // ยังรอเวลา server → ท้ายสุด
      { id: 'b', status: 'signed', signedAt: { toMillis: () => 3000 } },
      { id: 'c', status: 'signed', signedAt: new Date(2000) },
      { id: 'd', status: 'signed', signedAt: { seconds: 1, nanoseconds: 0 } },
    ];
    assert.deepEqual(splitRoster(entries, 12).confirmed.map((e) => e.id), ['d', 'c', 'b', 'a']);
  });
  it('ยังไม่เต็ม → free = จำนวนที่ว่าง', () => {
    const r = splitRoster(mk(10), 12);
    assert.equal(r.free, 2);
    assert.equal(r.full, false);
  });
});

// ---------- announcement ----------
const SESSION = {
  date: '2026-12-06', startTime: '17:00', endTime: '19:00', venue: 'สปอร์ตทาวน์ รามอินทรา 23',
  capacity: 12, courts: [{ id: 1, active: true }, { id: 2, active: true }],
};

describe('formatThaiDate', () => {
  it('วันไทยย่อ', () => {
    assert.equal(formatThaiDate('2026-12-06'), 'อา. 6 ธ.ค.');
    assert.equal(formatThaiDate('2026-12-12'), 'ส. 12 ธ.ค.');
    assert.equal(formatThaiDate('2027-01-01'), 'ศ. 1 ม.ค.');
  });
});

describe('formatAnnouncement', () => {
  it('ครบ 12 + waitlist 1 → ตรงรูปแบบใน spec', () => {
    const entries = mk(13);
    entries[0] = { ...entries[0], name: 'รุ่ง', note: '17.30' };
    entries[1] = { ...entries[1], name: 'มุก' };
    const text = formatAnnouncement(SESSION, entries, 'https://example.github.io/app/#/s/abc');
    const lines = text.split('\n');
    assert.deepEqual(lines.slice(0, 6), [
      '🏸 ตีแบดกันครับ',
      '📍 สปอร์ตทาวน์ รามอินทรา 23',
      '🗓️ อา. 6 ธ.ค. 17.00–19.00 (2 คอร์ท)',
      'ลงชื่อ: https://example.github.io/app/#/s/abc',
      '1. รุ่ง (17.30)',
      '2. มุก',
    ]);
    assert.equal(lines[15], '12. คน12');
    assert.deepEqual(lines.slice(16), ['──closed──', 'Waitlist:', '1. คน13']);
  });
  it('ยังไม่ครบ → "ว่าง N ที่" ไม่มี Waitlist; ปิดบางคอร์ท → แสดงทั้งหมด + ที่เปิด', () => {
    const session = { ...SESSION, courts: [{ id: 1, active: true }, { id: 2, active: false }] };
    const text = formatAnnouncement(session, mk(9), 'URL');
    assert.match(text, /\(2 คอร์ท, เปิด 1\)/);
    const named = { ...SESSION, courts: [{ id: 1, active: true, name: '5' }, { id: 2, active: false, name: '6' }] };
    assert.match(formatAnnouncement(named, mk(9), 'URL'), /17\.00–19\.00 \(คอร์ท 5, 6 เปิดแค่ 5\)/);
    assert.match(formatAnnouncement({ ...named, courts: named.courts.map((c) => ({ ...c, active: true })) }, mk(9), 'URL'), /17\.00–19\.00 \(คอร์ท 5, 6\)/);
    assert.ok(text.endsWith('9. คน9\nว่าง 3 ที่'));
    assert.ok(!text.includes('Waitlist'));
  });
  it('ไม่แสดงคนที่ยกเลิก', () => {
    const entries = mk(3);
    entries[1].status = 'cancelled';
    const text = formatAnnouncement(SESSION, entries, 'URL');
    assert.ok(!text.includes('คน2'));
    assert.match(text, /2\. คน3/);
  });
});

describe('courtCount (Week 4)', () => {
  it('เปิดครบ → "2 คอร์ท"', () => {
    assert.deepEqual(courtCount({ courts: [{ id: 1, active: true }, { id: 2, active: true }] }),
      { total: 2, active: 2, text: '2 คอร์ท' });
  });
  it('ปิดหมดหลังเล่นเสร็จ → ยังเห็นจำนวนทั้งหมด ไม่ใช่ "0 คอร์ท"', () => {
    assert.equal(courtCount({ courts: [{ id: 1, active: false }, { id: 2, active: false }] }).text, '2 คอร์ท (เปิด 0)');
  });
  it('ปิดบางคอร์ท → "2 คอร์ท (เปิด 1)"', () => {
    assert.equal(courtCount({ courts: [{ id: 1, active: true }, { id: 2, active: false }] }).text, '2 คอร์ท (เปิด 1)');
  });
  it('ไม่มีข้อมูลคอร์ท → "0 คอร์ท" ไม่ error', () => {
    assert.equal(courtCount({}).text, '0 คอร์ท');
  });
  it('ตั้งชื่อครบทุกคอร์ท → บอกชื่อแทนจำนวน', () => {
    const courts = (a, b) => ({ courts: [{ id: 1, active: a, name: '5' }, { id: 2, active: b, name: '6' }] });
    assert.deepEqual(courtCount(courts(true, true)), { total: 2, active: 2, text: 'คอร์ท 5, 6' });
    // "เปิด 1" จะอ่านเป็นคอร์ทชื่อ 1 ได้ → บอกชื่อที่เปิด
    assert.equal(courtCount(courts(true, false)).text, 'คอร์ท 5, 6 (เปิดแค่ 5)');
    assert.equal(courtCount(courts(false, false)).text, 'คอร์ท 5, 6 (ปิดอยู่)');
    assert.equal(courtCount({ courts: [{ id: 1, active: true, name: 'A1' }] }).text, 'คอร์ท A1');
  });
  it('ตั้งชื่อไม่ครบ → บอกจำนวนเหมือนเดิม', () => {
    assert.equal(courtCount({ courts: [{ id: 1, active: true, name: '5' }, { id: 2, active: true }] }).text, '2 คอร์ท');
  });
});

describe('formatPromoted (บอกคนที่ได้ที่จากสำรอง)', () => {
  it('ใคร วันเวลา สนาม และลิงก์', () => {
    assert.equal(formatPromoted(['ผู้เล่น13'], SESSION, 'https://x/#/s/abc'), [
      '🏸 ผู้เล่น13 ได้ที่แล้ว เลื่อนจากสำรอง',
      '📍 สปอร์ตทาวน์ รามอินทรา 23',
      '🗓️ อา. 6 ธ.ค. 17.00–19.00',
      'ถ้ามาไม่ได้ กดยกเลิกในแอป:',
      'https://x/#/s/abc'].join('\n'));
  });
  it('หลายคนพร้อมกัน', () => assert.match(formatPromoted(['ผู้เล่น13', 'ผู้เล่น14'], SESSION, 'U'), /^🏸 ผู้เล่น13, ผู้เล่น14 ได้ที่แล้ว/));
});
