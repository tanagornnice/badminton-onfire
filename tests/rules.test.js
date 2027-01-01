// Firestore Rules tests — รันผ่าน: npm run test:rules (เปิด emulator ให้อัตโนมัติ)
import { readFileSync } from 'node:fs';
import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc, getDoc, getDocs, collection, setDoc, updateDoc, deleteDoc, writeBatch,
  serverTimestamp, Timestamp, increment, arrayUnion, deleteField, query, where,
} from 'firebase/firestore';

const PROJECT_ID = process.env.RULES_PROJECT || 'demo-badminton';
let testEnv;

const PAST = Timestamp.fromDate(new Date('2026-12-01T10:00:00Z'));
const PLAYERS = ['p1', 'p2', 'p3', 'p4'];
const EARLIER = Timestamp.fromDate(new Date('2026-11-01T10:00:00Z'));

// ---------- helpers ----------
const anon = () => testEnv.authenticatedContext('anon1', {
  firebase: { sign_in_provider: 'anonymous' },
}).firestore();
// เครื่องอื่นที่ไม่ได้ผูกกับชื่อไหนเลย (คนนอกที่ได้ลิงก์ไป)
const stranger = () => testEnv.authenticatedContext('anon2', {
  firebase: { sign_in_provider: 'anonymous' },
}).firestore();
const owner = () => testEnv.authenticatedContext('owner1').firestore();
const coadmin = () => testEnv.authenticatedContext('co1').firestore();
const noAuth = () => testEnv.unauthenticatedContext().firestore();

// payload ลงชื่อที่ถูกต้องของสมาชิก m1 (รุ่ง, level 2)
const signup = (over = {}) => ({
  name: 'รุ่ง', level: 2, isGuest: false, status: 'signed', note: '17.30',
  signedAt: serverTimestamp(), arrivedAt: null, gameOffset: 0, waitSince: null,
  paid: false, ...over,
});

const existingEntry = (over = {}) => ({
  name: 'มุก', level: 1, isGuest: false, status: 'signed', note: '',
  signedAt: PAST, arrivedAt: null, gameOffset: 0, waitSince: null, paid: false,
  ...over,
});

async function seed(extra) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'config/app'), { groupName: 'ทดสอบ', promptpayPhone: '0800000000', defaultCapacity: 12 });
    await setDoc(doc(db, 'admins/owner1'), { name: 'Owner', role: 'owner' });
    await setDoc(doc(db, 'admins/co1'), { name: 'Co', role: 'coadmin' });
    // ผูกเครื่อง (2026-12-18): anon1 = เครื่องของสมาชิกทุกคนที่เทสต์เดิมทำแทน
    await setDoc(doc(db, 'members/m1'), { name: 'รุ่ง', level: 2, active: true, createdAt: PAST, uids: ['anon1'] });
    await setDoc(doc(db, 'members/m2'), { name: 'มุก', level: 1, active: true, createdAt: PAST, uids: ['anon1'] });
    for (const id of [...PLAYERS, 'a1', 'r1', 'l1', 'c1']) {
      await setDoc(doc(db, `members/${id}`), { name: id, level: 1, active: true, createdAt: PAST, uids: ['anon1'] });
    }
    await setDoc(doc(db, 'members/m3'), { name: 'ปิดใช้', level: 3, active: false, createdAt: PAST, uids: ['anon1'] });
    const session = (status) => ({
      date: '2026-12-13', startTime: '17:00', endTime: '19:00', venue: 'สนามทดสอบ',
      capacity: 12, courts: [{ id: 1, active: true }], status,
      courtFee: null, shuttleCount: null, shuttlePrice: null, perHead: null,
      createdBy: 'owner1', createdAt: PAST,
    });
    await setDoc(doc(db, 'sessions/s1'), session('open'));
    await setDoc(doc(db, 'sessions/s2'), session('closed'));
    await setDoc(doc(db, 'sessions/s1/entries/m2'), existingEntry());
    await setDoc(doc(db, 'sessions/s2/entries/m2'), existingEntry());
    const game = (status, court) => ({
      court, teamA: ['p1', 'p2'], teamB: ['p3', 'p4'], status,
      startedAt: PAST, endedAt: status === 'done' ? PAST : null, endedBy: status === 'done' ? 'owner1' : null,
    });
    await setDoc(doc(db, 'sessions/s1/games/g1'), game('playing', 1));
    await setDoc(doc(db, 'sessions/s1/games/g2'), game('done', 2));
    await setDoc(doc(db, 'sessions/s1/courtLocks/1'), { gameId: 'g1' });
    await setDoc(doc(db, 'sessions/s1/courtLocks/2'), { gameId: null });
    // ผู้เล่น 4 คนในเกม g1 (กำลังเล่นอยู่)
    for (const p of PLAYERS) {
      await setDoc(doc(db, `sessions/s1/entries/${p}`), existingEntry({
        name: p, status: 'arrived', arrivedAt: PAST, waitSince: PAST, currentGame: 'g1',
      }));
    }
    // คนที่มาแล้ว ว่างอยู่ (ไม่ได้อยู่ในเกม) / พัก / กลับแล้ว
    await setDoc(doc(db, 'sessions/s1/entries/a1'), existingEntry({ name: 'a1', status: 'arrived', arrivedAt: PAST, waitSince: PAST, gameOffset: 1, currentGame: null }));
    await setDoc(doc(db, 'sessions/s1/entries/r1'), existingEntry({ name: 'r1', status: 'resting', arrivedAt: PAST, waitSince: PAST, currentGame: null }));
    await setDoc(doc(db, 'sessions/s1/entries/l1'), existingEntry({ name: 'l1', status: 'left', arrivedAt: PAST, waitSince: PAST, gameOffset: 2, currentGame: null }));
    await setDoc(doc(db, 'sessions/s1/entries/c1'), existingEntry({ name: 'c1', status: 'cancelled' }));
    if (extra) await extra(db);
  });
}

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});
beforeEach(async () => {
  await testEnv.clearFirestore();
  await seed();
});
after(async () => { await testEnv?.cleanup(); });

// ---------- tests ----------
describe('ไม่ signed in', () => {
  it('อ่าน config/members/sessions/entries ไม่ได้', async () => {
    const db = noAuth();
    await assertFails(getDoc(doc(db, 'config/app')));
    await assertFails(getDoc(doc(db, 'members/m1')));
    await assertFails(getDoc(doc(db, 'sessions/s1')));
    await assertFails(getDoc(doc(db, 'sessions/s1/entries/m2')));
  });
  it('ลงชื่อไม่ได้', async () => {
    await assertFails(setDoc(doc(noAuth(), 'sessions/s1/entries/m1'), signup()));
  });
});

describe('anon: อ่าน', () => {
  it('อ่าน config/members/sessions/entries/games ได้', async () => {
    const db = anon();
    await assertSucceeds(getDoc(doc(db, 'config/app')));
    await assertSucceeds(getDoc(doc(db, 'members/m1')));
    await assertSucceeds(getDoc(doc(db, 'sessions/s1')));
    await assertSucceeds(getDoc(doc(db, 'sessions/s1/entries/m2')));
    await assertSucceeds(getDoc(doc(db, 'sessions/s1/games/g1')));
  });
});

describe('รายชื่อแอดมิน (2026-12-29)', () => {
  const guest = () => testEnv.authenticatedContext('google1', { firebase: { sign_in_provider: 'google.com' } }).firestore();
  it('แอดมินเท่านั้นที่เห็นรายชื่อแอดมิน', async () => {
    await assertFails(getDocs(collection(anon(), 'admins')));
    await assertFails(getDoc(doc(anon(), 'admins/owner1')));
    await assertFails(getDocs(collection(guest(), 'admins')));
    await assertFails(getDoc(doc(guest(), 'admins/co1')));
    await assertSucceeds(getDocs(collection(owner(), 'admins')));
    await assertSucceeds(getDocs(collection(coadmin(), 'admins')));
  });
  it('บัญชี Google ถามสิทธิ์ของตัวเองได้ แม้ยังไม่ใช่แอดมิน', async () => {
    await assertSucceeds(getDoc(doc(guest(), 'admins/google1')));
    await assertSucceeds(getDoc(doc(coadmin(), 'admins/co1')));
  });
});

describe('anon: ลงชื่อ (create entry)', () => {
  it('ลงชื่อสมาชิกจริงได้', async () => {
    await assertSucceeds(setDoc(doc(anon(), 'sessions/s1/entries/m1'), signup()));
  });
  it('หมายเหตุว่างได้ / ยาว 30 ตัวได้', async () => {
    await assertSucceeds(setDoc(doc(anon(), 'sessions/s1/entries/m1'), signup({ note: 'x'.repeat(30) })));
  });
  it('id ที่ไม่มีใน members ไม่ได้', async () => {
    await assertFails(setDoc(doc(anon(), 'sessions/s1/entries/nobody'), signup()));
  });
  it('สมาชิกที่ปิดใช้งาน (active=false) ไม่ได้', async () => {
    await assertFails(setDoc(doc(anon(), 'sessions/s1/entries/m3'),
      signup({ name: 'ปิดใช้', level: 3 })));
  });
  it('ปลอม level ไม่ได้', async () => {
    await assertFails(setDoc(doc(anon(), 'sessions/s1/entries/m1'), signup({ level: 3 })));
  });
  it('ปลอมชื่อไม่ได้', async () => {
    await assertFails(setDoc(doc(anon(), 'sessions/s1/entries/m1'), signup({ name: 'คนอื่น' })));
  });
  it('หมายเหตุเกิน 30 ตัวไม่ได้', async () => {
    await assertFails(setDoc(doc(anon(), 'sessions/s1/entries/m1'), signup({ note: 'x'.repeat(31) })));
  });
  it('ตั้ง paid=true / isGuest=true / status อื่น ไม่ได้', async () => {
    const db = anon();
    await assertFails(setDoc(doc(db, 'sessions/s1/entries/m1'), signup({ paid: true })));
    await assertFails(setDoc(doc(db, 'sessions/s1/entries/m1'), signup({ isGuest: true })));
    await assertFails(setDoc(doc(db, 'sessions/s1/entries/m1'), signup({ status: 'arrived' })));
  });
  it('signedAt ต้องเป็นเวลา server (ใส่เวลาย้อนหลังเพื่อแซงคิวไม่ได้)', async () => {
    await assertFails(setDoc(doc(anon(), 'sessions/s1/entries/m1'), signup({ signedAt: EARLIER })));
  });
  it('gameOffset ต้อง 0 / waitSince ต้อง null / arrivedAt ต้อง null', async () => {
    const db = anon();
    await assertFails(setDoc(doc(db, 'sessions/s1/entries/m1'), signup({ gameOffset: 5 })));
    await assertFails(setDoc(doc(db, 'sessions/s1/entries/m1'), signup({ waitSince: PAST })));
    await assertFails(setDoc(doc(db, 'sessions/s1/entries/m1'), signup({ arrivedAt: PAST })));
  });
  it('field เกิน / field ขาด ไม่ได้', async () => {
    const db = anon();
    await assertFails(setDoc(doc(db, 'sessions/s1/entries/m1'), signup({ hacked: true })));
    const missing = signup();
    delete missing.waitSince;
    await assertFails(setDoc(doc(db, 'sessions/s1/entries/m1'), missing));
  });
  it('ลงชื่อในรอบ closed ไม่ได้', async () => {
    await assertFails(setDoc(doc(anon(), 'sessions/s2/entries/m1'), signup()));
  });
  it('ลงชื่อในรอบที่ไม่มีอยู่ไม่ได้', async () => {
    await assertFails(setDoc(doc(anon(), 'sessions/nope/entries/m1'), signup()));
  });
  it('anon เพิ่มแขกไม่ได้', async () => {
    await assertFails(setDoc(doc(anon(), 'sessions/s1/entries/guest_abc'),
      signup({ name: 'แขก', isGuest: true })));
  });
});

describe('anon: แก้ entry (update)', () => {
  const entry = 'sessions/s1/entries/m2';
  it('ยกเลิกได้', async () => {
    await assertSucceeds(updateDoc(doc(anon(), entry), { status: 'cancelled' }));
  });
  it('แก้หมายเหตุได้ / เกิน 30 ตัวไม่ได้', async () => {
    await assertSucceeds(updateDoc(doc(anon(), entry), { note: '18.00' }));
    await assertFails(updateDoc(doc(anon(), entry), { note: 'x'.repeat(31) }));
  });
  it('ลงใหม่หลังยกเลิก + reset signedAt เป็นเวลา server ได้', async () => {
    await testEnv.withSecurityRulesDisabled((ctx) =>
      updateDoc(doc(ctx.firestore(), entry), { status: 'cancelled' }));
    await assertSucceeds(updateDoc(doc(anon(), entry), { status: 'signed', signedAt: serverTimestamp() }));
  });
  it('ลงใหม่หลังยกเลิก โดยไม่ reset signedAt ไม่ได้', async () => {
    await testEnv.withSecurityRulesDisabled((ctx) =>
      updateDoc(doc(ctx.firestore(), entry), { status: 'cancelled' }));
    await assertFails(updateDoc(doc(anon(), entry), { status: 'signed' }));
  });
  it('ลงใหม่หลังยกเลิก ด้วย signedAt ย้อนหลังไม่ได้', async () => {
    await testEnv.withSecurityRulesDisabled((ctx) =>
      updateDoc(doc(ctx.firestore(), entry), { status: 'cancelled' }));
    await assertFails(updateDoc(doc(anon(), entry), { status: 'signed', signedAt: EARLIER }));
  });
  it('แก้ signedAt ย้อนหลังเพื่อแซงคิวไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), entry), { signedAt: EARLIER }));
  });
  it('แก้ signedAt เป็นเวลาปัจจุบันโดยไม่ได้ลงใหม่ ไม่ได้ (กันดันคนอื่นไปท้ายคิว)', async () => {
    await assertFails(updateDoc(doc(anon(), entry), { signedAt: serverTimestamp() }));
  });
  it('แก้ paid / name / level / isGuest ไม่ได้', async () => {
    const db = anon();
    await assertFails(updateDoc(doc(db, entry), { paid: true }));
    await assertFails(updateDoc(doc(db, entry), { name: 'ชื่อใหม่' }));
    await assertFails(updateDoc(doc(db, entry), { level: 3 }));
    await assertFails(updateDoc(doc(db, entry), { isGuest: true }));
  });
  it('status ที่ไม่รู้จักไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), entry), { status: 'vip' }));
  });
  it('gameOffset ติดลบไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), entry), { gameOffset: -1 }));
  });
  it('แก้ entry ในรอบ closed ไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), 'sessions/s2/entries/m2'), { status: 'cancelled' }));
  });
  it('ลบ entry ไม่ได้', async () => {
    await assertFails(deleteDoc(doc(anon(), entry)));
  });
});

describe('anon: เขียนส่วนของ admin ไม่ได้', () => {
  it('แก้ courtFee / status ของ session ไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), 'sessions/s1'), { courtFee: 0 }));
    await assertFails(updateDoc(doc(anon(), 'sessions/s2'), { status: 'open' }));
  });
  it('เปิดรอบใหม่ไม่ได้', async () => {
    await assertFails(setDoc(doc(anon(), 'sessions/s9'), { status: 'open', capacity: 12 }));
  });
  it('แก้ members / config / admins ไม่ได้', async () => {
    const db = anon();
    await assertFails(updateDoc(doc(db, 'members/m1'), { level: 3 }));
    await assertFails(setDoc(doc(db, 'members/m9'), { name: 'ใหม่', level: 1, active: true }));
    await assertFails(updateDoc(doc(db, 'config/app'), { promptpayPhone: '0899999999' }));
    await assertFails(setDoc(doc(db, 'admins/anon1'), { name: 'hacker', role: 'owner' }));
  });
});

describe('anon: games (จบเกม = batch: game done + ปลดล็อกคอร์ท + ล้าง currentGame ของ 4 คน)', () => {
  const g1 = 'sessions/s1/games/g1';
  const endGame = (by = 'anon1') => ({ status: 'done', endedAt: serverTimestamp(), endedBy: by });
  // batch จบเกม g1 แบบที่แอปจะส่งจริง — ปรับบางส่วนได้เพื่อทดสอบกรณีผิด
  function endBatch(db, { game = endGame(), lock = true, players = PLAYERS, entry = () => ({}) } = {}) {
    const b = writeBatch(db);
    b.update(doc(db, g1), game);
    if (lock) b.update(doc(db, 'sessions/s1/courtLocks/1'), { gameId: null });
    for (const p of players) {
      b.update(doc(db, `sessions/s1/entries/${p}`), { currentGame: null, waitSince: serverTimestamp(), ...entry(p) });
    }
    return b.commit();
  }
  it('จบเกมที่ playing ได้ (batch เต็ม)', async () => {
    await assertSucceeds(endBatch(anon()));
  });
  it('จบเกมโดยไม่ปลดล็อกคอร์ทไม่ได้', async () => {
    await assertFails(endBatch(anon(), { lock: false }));
    await assertFails(updateDoc(doc(anon(), g1), endGame()));
  });
  it('ปลดล็อกคอร์ทโดยไม่จบเกมไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), 'sessions/s1/courtLocks/1'), { gameId: null }));
  });
  it('anon ตั้งล็อกคอร์ท / สร้าง / ลบล็อกไม่ได้', async () => {
    const db = anon();
    await assertFails(updateDoc(doc(db, 'sessions/s1/courtLocks/2'), { gameId: 'g9' }));
    await assertFails(setDoc(doc(db, 'sessions/s1/courtLocks/3'), { gameId: null }));
    await assertFails(deleteDoc(doc(db, 'sessions/s1/courtLocks/1')));
  });
  it('จบเกมโดยอ้างว่าเป็นคนอื่น (endedBy ≠ uid) ไม่ได้', async () => {
    await assertFails(endBatch(anon(), { game: endGame('owner1') }));
  });
  it('จบเกมโดย endedAt ไม่ใช่เวลา server ไม่ได้', async () => {
    await assertFails(endBatch(anon(), { game: { status: 'done', endedAt: PAST, endedBy: 'anon1' } }));
  });
  it('แก้ teamA ไม่ได้ (แม้จะจบเกมพร้อมกัน)', async () => {
    await assertFails(updateDoc(doc(anon(), g1), { teamA: ['m1', 'm3'] }));
    await assertFails(endBatch(anon(), { game: { ...endGame(), teamA: ['m1', 'm3'] } }));
  });
  it('จบเกมที่ done ซ้ำไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), 'sessions/s1/games/g2'), endGame()));
  });
  it('ตอนจบเกม waitSince ต้องเป็นเวลา server', async () => {
    await assertFails(endBatch(anon(), { entry: () => ({ waitSince: EARLIER }) }));
  });
  it('ตอนจบเกม แอบแก้ gameOffset / status ไม่ได้', async () => {
    await assertFails(endBatch(anon(), { entry: (p) => (p === 'p1' ? { gameOffset: 0, arrivedAt: EARLIER } : {}) }));
    await assertFails(endBatch(anon(), { entry: (p) => (p === 'p1' ? { gameOffset: 5 } : {}) }));
  });
  it('ล้าง currentGame ขณะเกมยังเล่นอยู่ไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), 'sessions/s1/entries/p1'), { currentGame: null }));
  });
  it('anon ตั้ง currentGame ให้ตัวเอง/คนอื่นไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), 'sessions/s1/entries/a1'), { currentGame: 'g1' }));
  });
  it('สร้าง / ลบเกมไม่ได้', async () => {
    const db = anon();
    await assertFails(setDoc(doc(db, 'sessions/s1/games/g9'), {
      court: 1, teamA: ['m1', 'm2'], teamB: ['m3', 'm4'], status: 'playing',
      startedAt: serverTimestamp(), endedAt: null, endedBy: null,
    }));
    await assertFails(deleteDoc(doc(db, g1)));
  });
});

describe('anon: สถานะหน้างาน (check-in / พัก / กลับ)', () => {
  const e = (id) => `sessions/s1/entries/${id}`;
  const checkIn = (offset = 0) => ({ status: 'arrived', arrivedAt: serverTimestamp(), waitSince: serverTimestamp(), gameOffset: offset });
  it('check-in ครั้งแรก (signed → arrived) พร้อม gameOffset ได้', async () => {
    await assertSucceeds(updateDoc(doc(anon(), e('m2')), checkIn(3)));
  });
  it('gameOffset ตอน check-in: จำนวนเต็ม 0–100 (2026-12-29)', async () => {
    for (const bad of [-1, 1.5, 101, 1e12]) await assertFails(updateDoc(doc(anon(), e('m2')), checkIn(bad)));
    await assertSucceeds(updateDoc(doc(anon(), e('m2')), checkIn(100)));
  });
  it('check-in โดย arrivedAt ย้อนหลัง / ไม่ตั้ง arrivedAt ไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), e('m2')), { ...checkIn(), arrivedAt: EARLIER }));
    const { arrivedAt, ...noArrived } = checkIn();
    await assertFails(updateDoc(doc(anon(), e('m2')), noArrived));
  });
  it('check-in โดย waitSince ย้อนหลัง / ไม่ตั้ง waitSince ไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), e('m2')), { ...checkIn(), waitSince: EARLIER }));
    const { waitSince, ...noWait } = checkIn();
    await assertFails(updateDoc(doc(anon(), e('m2')), noWait));
  });
  it('คนที่ยกเลิกแล้ว check-in ตรง ๆ ไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), e('c1')), checkIn()));
  });
  it('พัก (arrived → resting) ได้ / กลับจากพักต้อง reset waitSince', async () => {
    await assertSucceeds(updateDoc(doc(anon(), e('a1')), { status: 'resting' }));
    await assertFails(updateDoc(doc(anon(), e('r1')), { status: 'arrived' }));
    await assertSucceeds(updateDoc(doc(anon(), e('r1')), { status: 'arrived', waitSince: serverTimestamp() }));
  });
  it('กลับแล้ว (arrived/resting → left) ได้', async () => {
    await assertSucceeds(updateDoc(doc(anon(), e('a1')), { status: 'left' }));
    await assertSucceeds(updateDoc(doc(anon(), e('r1')), { status: 'left' }));
  });
  it('กลับแล้ว → check-in ใหม่ได้ (เกมเดิมคงอยู่: gameOffset/arrivedAt แก้ไม่ได้)', async () => {
    await assertSucceeds(updateDoc(doc(anon(), e('l1')), { status: 'arrived', waitSince: serverTimestamp() }));
  });
  it('กลับมาใหม่แล้วแก้ gameOffset / arrivedAt ไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), e('l1')), { status: 'arrived', waitSince: serverTimestamp(), gameOffset: 0 }));
    await assertFails(updateDoc(doc(anon(), e('l1')), { status: 'arrived', waitSince: serverTimestamp(), arrivedAt: serverTimestamp() }));
  });
  it('แก้ gameOffset ระหว่างมาแล้วไม่ได้ (ตั้งได้ครั้งเดียวตอน check-in)', async () => {
    await assertFails(updateDoc(doc(anon(), e('a1')), { gameOffset: 0 }));
  });
  it('เปลี่ยนสถานะข้ามขั้นไม่ได้', async () => {
    const db = anon();
    await assertFails(updateDoc(doc(db, e('m2')), { status: 'resting' }));   // signed → resting
    await assertFails(updateDoc(doc(db, e('m2')), { status: 'left' }));      // signed → left
    await assertFails(updateDoc(doc(db, e('a1')), { status: 'cancelled' })); // arrived → cancelled
    await assertFails(updateDoc(doc(db, e('a1')), { status: 'signed' }));    // arrived → signed
    await assertFails(updateDoc(doc(db, e('l1')), { status: 'resting' }));   // left → resting
  });
  it('ระหว่างอยู่ในเกม พัก/กลับไม่ได้ (ต้องจบเกมก่อน)', async () => {
    await assertFails(updateDoc(doc(anon(), e('p1')), { status: 'resting' }));
    await assertFails(updateDoc(doc(anon(), e('p1')), { status: 'left' }));
  });
  it('ตั้ง waitSince เป็นเวลาย้อนหลังเพื่อแซงคิวไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), e('a1')), { waitSince: EARLIER }));
  });
  it('ลงชื่อพร้อม currentGame=null ได้ / currentGame อื่นไม่ได้', async () => {
    await assertSucceeds(setDoc(doc(anon(), e('m1')), signup({ currentGame: null })));
    await testEnv.withSecurityRulesDisabled((ctx) => deleteDoc(doc(ctx.firestore(), e('m1'))));
    await assertFails(setDoc(doc(anon(), e('m1')), signup({ currentGame: 'g1' })));
  });
});

describe('admin: สร้างเกม (ล็อกคอร์ท + currentGame)', () => {
  it('admin สร้างเกม + ล็อกคอร์ท + ตั้ง currentGame ใน batch เดียวได้', async () => {
    const db = coadmin();
    const b = writeBatch(db);
    b.set(doc(db, 'sessions/s1/games/g3'), {
      court: 2, teamA: ['a1', 'm2'], teamB: ['r1', 'l1'], status: 'playing',
      startedAt: serverTimestamp(), endedAt: null, endedBy: null,
    });
    b.update(doc(db, 'sessions/s1/courtLocks/2'), { gameId: 'g3' });
    b.update(doc(db, 'sessions/s1/entries/a1'), { currentGame: 'g3' });
    await assertSucceeds(b.commit());
  });
  it('admin เปลี่ยนสถานะ / check-in ให้สมาชิกได้ (รวมคนใน waitlist)', async () => {
    await assertSucceeds(updateDoc(doc(owner(), 'sessions/s1/entries/m2'),
      { status: 'arrived', arrivedAt: serverTimestamp(), waitSince: serverTimestamp(), gameOffset: 2 }));
  });
});

describe('ปิดรอบ / คิดเงิน (Week 3)', () => {
  // s2 = รอบที่ปิดแล้ว; เติมเกม playing + ล็อก + ผู้เล่นใน s2 เพื่อทดสอบว่าจบเกมไม่ได้หลังปิด
  async function seedClosedGame() {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'sessions/s2/games/g1'), {
        court: 1, teamA: ['p1', 'p2'], teamB: ['p3', 'p4'], status: 'playing',
        startedAt: PAST, endedAt: null, endedBy: null,
      });
      await setDoc(doc(db, 'sessions/s2/courtLocks/1'), { gameId: 'g1' });
      for (const p of PLAYERS) {
        await setDoc(doc(db, `sessions/s2/entries/${p}`), existingEntry({ name: p, status: 'arrived', arrivedAt: PAST, waitSince: PAST, currentGame: 'g1' }));
      }
    });
  }
  const close = { status: 'closed', courtFee: 600, shuttleCount: 10, shuttlePrice: 85, perHead: 145 };
  it('admin (รวม co-admin) ปิดรอบ + บันทึก perHead ได้', async () => {
    await assertSucceeds(updateDoc(doc(owner(), 'sessions/s1'), close));
    await assertSucceeds(updateDoc(doc(coadmin(), 'sessions/s1'), { perHead: 150 }));
  });
  it('anon ปิดรอบ / แก้ยอด / เปิดรอบใหม่ไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), 'sessions/s1'), close));
    await assertFails(updateDoc(doc(anon(), 'sessions/s2'), { perHead: 1 }));
    await assertFails(updateDoc(doc(anon(), 'sessions/s2'), { status: 'open' }));
  });
  it('ผลย่อของรอบ (tally): admin ของก๊วนเขียนได้ สมาชิกแก้ไม่ได้ทั้งรอบเปิดและปิด', async () => {
    const tally = { v: 1, people: { p1: { r: 'WWL', d: 3 } }, pairs: { 'p1|p2': 2 } };
    await assertSucceeds(updateDoc(doc(coadmin(), 'sessions/s1'), { ...close, tally }));
    await assertSucceeds(updateDoc(doc(owner(), 'sessions/s2'), { tally }));
    await assertFails(updateDoc(doc(anon(), 'sessions/s2'), { tally }));
    await assertSucceeds(updateDoc(doc(owner(), 'sessions/s1'), { status: 'open' }));
    await assertFails(updateDoc(doc(anon(), 'sessions/s1'), { tally: { v: 1, people: {}, pairs: {} } }));
  });
  it('admin แก้สกอร์ + tally ของรอบที่ปิดแล้วใน batch เดียว', async () => {
    await assertSucceeds(updateDoc(doc(owner(), 'sessions/s1'), close));
    const db = owner();
    const b = writeBatch(db);
    b.update(doc(db, 'sessions/s1/games/g2'), { scoreA: 21, scoreB: 15, scoreA2: null, scoreB2: null, winner: null });
    b.update(doc(db, 'sessions/s1'), { tally: { v: 1, people: {}, pairs: {} } });
    await assertSucceeds(b.commit());
  });
  it('anon อ่านรอบที่ปิดแล้ว + entries ได้ (หน้า bill)', async () => {
    await assertSucceeds(getDoc(doc(anon(), 'sessions/s2')));
    await assertSucceeds(getDoc(doc(anon(), 'sessions/s2/entries/m2')));
  });
  it('หลังปิดรอบ anon แก้ entry ไม่ได้ (หมายเหตุ / check-in / ติ๊กจ่ายเอง)', async () => {
    const db = anon();
    await assertFails(updateDoc(doc(db, 'sessions/s2/entries/m2'), { note: 'x' }));
    await assertFails(updateDoc(doc(db, 'sessions/s2/entries/m2'),
      { status: 'arrived', arrivedAt: serverTimestamp(), waitSince: serverTimestamp(), gameOffset: 0 }));
    await assertFails(updateDoc(doc(db, 'sessions/s2/entries/m2'), { paid: true }));
  });
  it('หลังปิดรอบ anon จบเกม / ปลดล็อกคอร์ทไม่ได้', async () => {
    await seedClosedGame();
    const db = anon();
    const b = writeBatch(db);
    b.update(doc(db, 'sessions/s2/games/g1'), { status: 'done', endedAt: serverTimestamp(), endedBy: 'anon1' });
    b.update(doc(db, 'sessions/s2/courtLocks/1'), { gameId: null });
    for (const p of PLAYERS) b.update(doc(db, `sessions/s2/entries/${p}`), { currentGame: null, waitSince: serverTimestamp() });
    await assertFails(b.commit());
  });
  it('ตรวจเฉพาะ rule ของ games/courtLocks: จบเกม + ปลดล็อก (ไม่แตะ entries) ได้ในรอบเปิด แต่ไม่ได้ในรอบปิด', async () => {
    await seedClosedGame();
    const endOnly = (sid) => {
      const db = anon();
      const b = writeBatch(db);
      b.update(doc(db, `sessions/${sid}/games/g1`), { status: 'done', endedAt: serverTimestamp(), endedBy: 'anon1' });
      b.update(doc(db, `sessions/${sid}/courtLocks/1`), { gameId: null });
      return b.commit();
    };
    await assertSucceeds(endOnly('s1'));
    await assertFails(endOnly('s2'));
  });
  it('admin ติ๊ก / ยกเลิกติ๊กจ่าย ในรอบที่ปิดแล้วได้ (co-admin ด้วย)', async () => {
    await assertSucceeds(updateDoc(doc(coadmin(), 'sessions/s2/entries/m2'), { paid: true }));
    await assertSucceeds(updateDoc(doc(owner(), 'sessions/s2/entries/m2'), { paid: false }));
  });
});

describe('ฉันโอนแล้ว (Week 4)', () => {
  // s2 ปิดแล้ว: m3 = คนที่ต้องจ่าย (check-in แล้ว), m4 = จ่ายแล้ว (admin ติ๊ก), m2 = ไม่มา (arrivedAt null)
  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'sessions/s2/entries/m3'), existingEntry({ name: 'ค', status: 'left', arrivedAt: PAST, waitSince: PAST }));
      await setDoc(doc(db, 'sessions/s2/entries/m4'), existingEntry({ name: 'ง', status: 'left', arrivedAt: PAST, waitSince: PAST, paid: true }));
      await setDoc(doc(db, 'sessions/s1/entries/m3'), existingEntry({ name: 'ค', status: 'arrived', arrivedAt: PAST, waitSince: PAST }));
    });
  });
  it('anon แจ้งโอน (เวลา server) และยกเลิกการแจ้งได้ ในรอบที่ปิดแล้ว', async () => {
    const db = anon();
    await assertSucceeds(updateDoc(doc(db, 'sessions/s2/entries/m3'), { paidClaimedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(db, 'sessions/s2/entries/m3'), { paidClaimedAt: null }));
  });
  it('เวลาที่ไม่ใช่เวลา server / แก้ field อื่นพ่วง → ไม่ได้', async () => {
    const db = anon();
    await assertFails(updateDoc(doc(db, 'sessions/s2/entries/m3'), { paidClaimedAt: PAST }));
    await assertFails(updateDoc(doc(db, 'sessions/s2/entries/m3'), { paidClaimedAt: serverTimestamp(), paid: true }));
    await assertFails(updateDoc(doc(db, 'sessions/s2/entries/m3'), { paidClaimedAt: serverTimestamp(), note: 'x' }));
  });
  it('admin ติ๊กจ่ายแล้ว → แจ้ง/ยกเลิกแจ้งไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), 'sessions/s2/entries/m4'), { paidClaimedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(anon(), 'sessions/s2/entries/m4'), { paidClaimedAt: null }));
  });
  it('คนที่ไม่ได้มา (ไม่ต้องจ่าย) แจ้งไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), 'sessions/s2/entries/m2'), { paidClaimedAt: serverTimestamp() }));
  });
  it('รอบที่ยังเปิดอยู่ แจ้งไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), 'sessions/s1/entries/m3'), { paidClaimedAt: serverTimestamp() }));
  });
  it('ยังไม่ login → ไม่ได้', async () => {
    await assertFails(updateDoc(doc(noAuth(), 'sessions/s2/entries/m3'), { paidClaimedAt: serverTimestamp() }));
  });
});

describe('ลบรอบ (Week 4)', () => {
  async function seedSub() {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'sessions/s2/games/g1'), { court: 1, teamA: ['m1', 'm2'], teamB: ['m3', 'm4'], status: 'done', startedAt: PAST, endedAt: PAST, endedBy: 'x' });
      await setDoc(doc(db, 'sessions/s2/courtLocks/1'), { gameId: null });
    });
  }
  const wipe = (db) => {
    const b = writeBatch(db);
    for (const p of ['sessions/s2/entries/m2', 'sessions/s2/games/g1', 'sessions/s2/courtLocks/1', 'sessions/s2']) b.delete(doc(db, p));
    return b.commit();
  };
  it('co-admin ลบรอบ + entries/games/courtLocks ใน batch เดียวได้', async () => {
    await seedSub();
    await assertSucceeds(wipe(coadmin()));
  });
  it('anon ลบรอบ / entries / games / courtLocks ไม่ได้', async () => {
    await seedSub();
    const db = anon();
    await assertFails(wipe(db));
    await assertFails(deleteDoc(doc(db, 'sessions/s2')));
    await assertFails(deleteDoc(doc(db, 'sessions/s2/entries/m2')));
    await assertFails(deleteDoc(doc(db, 'sessions/s2/games/g1')));
    await assertFails(deleteDoc(doc(db, 'sessions/s2/courtLocks/1')));
  });
});

describe('สกอร์ (phase 2)', () => {
  const g1 = 'sessions/s1/games/g1';
  const g2 = 'sessions/s1/games/g2'; // done แล้ว
  // batch จบเกม g1 พร้อมสกอร์ แบบที่แอปจะส่งจริง
  function endWithScore(db, score) {
    const b = writeBatch(db);
    b.update(doc(db, g1), { status: 'done', endedAt: serverTimestamp(), endedBy: 'anon1', ...score });
    b.update(doc(db, 'sessions/s1/courtLocks/1'), { gameId: null });
    for (const p of PLAYERS) b.update(doc(db, `sessions/s1/entries/${p}`), { currentGame: null, waitSince: serverTimestamp() });
    return b.commit();
  }
  async function seedClosedDoneGame() {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'sessions/s2/games/g1'), {
        court: 1, teamA: ['m1', 'm2'], teamB: ['m3', 'm4'], status: 'done', startedAt: PAST, endedAt: PAST, endedBy: 'x',
      });
    });
  }

  it('anon จบเกมพร้อมสกอร์ได้', async () => {
    await assertSucceeds(endWithScore(anon(), { scoreA: 21, scoreB: 18 }));
  });
  it('anon จบเกมแบบข้ามสกอร์ (null ทั้งคู่) ได้', async () => {
    await assertSucceeds(endWithScore(anon(), { scoreA: null, scoreB: null }));
  });
  it('สกอร์ผิดรูปแบบ จบเกมไม่ได้ (เสมอ / ช่องเดียว / ติดลบ / เกิน 99 / ทศนิยม / ข้อความ)', async () => {
    const bad = [
      { scoreA: 20, scoreB: 20 },
      { scoreA: 21 },
      { scoreA: 21, scoreB: null },
      { scoreA: -1, scoreB: 21 },
      { scoreA: 100, scoreB: 21 },
      { scoreA: 21.5, scoreB: 10 },
      { scoreA: '21', scoreB: 10 },
    ];
    for (const s of bad) await assertFails(endWithScore(anon(), s));
  });
  it('anon ใส่สกอร์ระหว่างเกมได้ เฉพาะ field สกอร์ และยังไม่จบเกม', async () => {
    // (2026-12-16) ระหว่างเกม: บันทึกทีละเซ็ตได้ แก้ได้ ลบได้ — เฉพาะ field สกอร์ของเกมที่ยังเล่นอยู่
    await assertSucceeds(updateDoc(doc(anon(), g1), { scoreA: 21, scoreB: 10 }));
    await assertSucceeds(updateDoc(doc(anon(), g1), { scoreA: 21, scoreB: 12, scoreA2: 18, scoreB2: 21 }));
    await assertFails(updateDoc(doc(anon(), g1), { scoreA: 21, scoreB: 21 }));
    await assertFails(updateDoc(doc(anon(), g1), { scoreA: null, scoreB: null }));   // เหลือเซ็ต 2 โดยไม่มีเซ็ต 1
    await assertFails(updateDoc(doc(anon(), g1), { scoreA: 21, scoreB: 11, winner: 'A' }));
    await assertFails(updateDoc(doc(anon(), g1), { scoreA: 21, scoreB: 11, teamA: ['a1', 'm2'] }));
    await assertFails(updateDoc(doc(anon(), g1), { scoreA: 21, scoreB: 11, status: 'done' }));
    await assertSucceeds(updateDoc(doc(anon(), g1), { scoreA: null, scoreB: null, scoreA2: null, scoreB2: null }));
  });
  it('anon เติมสกอร์เกมที่จบแล้วได้ครั้งเดียว เฉพาะเกมที่ยังไม่มีสกอร์ (2026-12-16)', async () => {
    const full = { scoreA: 21, scoreB: 10, scoreA2: null, scoreB2: null };
    await assertFails(updateDoc(doc(anon(), g2), { scoreA: 21, scoreB: 21 }));
    await assertFails(updateDoc(doc(anon(), g2), { scoreA: null, scoreB: null }));   // ต้องมีสกอร์จริง
    await assertFails(updateDoc(doc(anon(), g2), { ...full, winner: 'A' }));          // ตั้งผู้ชนะเองไม่ได้
    await assertFails(updateDoc(doc(anon(), g2), { ...full, endedBy: 'anon1' }));
    await assertFails(updateDoc(doc(anon(), g2), { ...full, status: 'playing' }));
    await assertSucceeds(updateDoc(doc(anon(), g2), full));
    await assertFails(updateDoc(doc(anon(), g2), { scoreA: 21, scoreB: 11 }));        // มีสกอร์แล้ว = admin เท่านั้น
    await assertFails(updateDoc(doc(anon(), g2), { scoreA: null, scoreB: null }));
  });
  it('anon เติม 2 เซ็ตเสมอ (winner draw) ได้', async () => {
    await assertFails(updateDoc(doc(anon(), g2), { scoreA: 21, scoreB: 10, scoreA2: 21, scoreB2: 10, winner: 'draw' }));
    await assertSucceeds(updateDoc(doc(anon(), g2), { scoreA: 21, scoreB: 10, scoreA2: 10, scoreB2: 21, winner: 'draw' }));
  });
  it('anon เติมสกอร์เกมทีมที่มีผู้ชนะแล้ว ต้องตรงผู้ชนะเดิม', async () => {
    await testEnv.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), g2), { winner: 'A' }));
    await assertFails(updateDoc(doc(anon(), g2), { scoreA: 10, scoreB: 21 }));
    await assertFails(updateDoc(doc(anon(), g2), { scoreA: 10, scoreB: 21, winner: 'B' }));
    await assertFails(updateDoc(doc(anon(), g2), { scoreA: 21, scoreB: 10, scoreA2: 10, scoreB2: 21, winner: 'draw' }));
    await assertSucceeds(updateDoc(doc(anon(), g2), { scoreA: 21, scoreB: 10 }));
  });
  it('รอบปิดแล้ว anon เติมสกอร์ไม่ได้', async () => {
    await seedClosedDoneGame();
    await assertFails(updateDoc(doc(anon(), 'sessions/s2/games/g1'), { scoreA: 21, scoreB: 15 }));
  });
  it('co-admin เติม / แก้ / ลบสกอร์เกมที่จบแล้วได้', async () => {
    const db = coadmin();
    await assertSucceeds(updateDoc(doc(db, g2), { scoreA: 21, scoreB: 10 }));
    await assertSucceeds(updateDoc(doc(db, g2), { scoreA: 19, scoreB: 21 }));
    await assertSucceeds(updateDoc(doc(db, g2), { scoreA: null, scoreB: null }));
  });
  it('admin แก้สกอร์ในรอบที่ปิดแล้วได้ แต่ anon ไม่ได้', async () => {
    await seedClosedDoneGame();
    await assertSucceeds(updateDoc(doc(owner(), 'sessions/s2/games/g1'), { scoreA: 21, scoreB: 15 }));
    await assertFails(updateDoc(doc(anon(), 'sessions/s2/games/g1'), { scoreA: 21, scoreB: 16 }));
  });
  it('admin ก็ใส่สกอร์ผิดรูปแบบไม่ได้', async () => {
    const db = owner();
    await assertFails(updateDoc(doc(db, g2), { scoreA: 21, scoreB: 21 }));
    await assertFails(updateDoc(doc(db, g2), { scoreA: 21 }));
    await assertFails(setDoc(doc(db, 'sessions/s1/games/g9'), {
      court: 2, teamA: ['a1', 'r1'], teamB: ['l1', 'm2'], status: 'playing',
      startedAt: serverTimestamp(), endedAt: null, endedBy: null, scoreA: 5, scoreB: 5,
    }));
  });
  // 2 เซ็ต + เสมอ (2026-12-14)
  it('anon จบเกมพร้อม 2 เซ็ตได้ (rotate)', async () => {
    await assertSucceeds(endWithScore(anon(), { scoreA: 15, scoreB: 12, scoreA2: 10, scoreB2: 15 }));
  });
  it('admin ใส่ 2 เซ็ต (เสมอ, ไม่มี winner) ได้ และลบเซ็ต 2 (null) ได้', async () => {
    const db = owner();
    await assertSucceeds(updateDoc(doc(db, g2), { scoreA: 15, scoreB: 12, scoreA2: 10, scoreB2: 15 }));
    await assertSucceeds(updateDoc(doc(db, g2), { scoreA: 15, scoreB: 12, scoreA2: null, scoreB2: null }));
  });
  it('เซ็ต 2 ผิดรูปแบบไม่ได้', async () => {
    const db = owner();
    for (const bad of [
      { scoreA: 15, scoreB: 12, scoreA2: 14, scoreB2: 14 },
      { scoreA: null, scoreB: null, scoreA2: 15, scoreB2: 10 },
      { scoreA: 15, scoreB: 12, scoreA2: 100, scoreB2: 10 },
      { scoreA: 15, scoreB: 12, scoreA2: 15 },
    ]) await assertFails(updateDoc(doc(db, g2), bad));
  });
  it('winner draw ต้องเป็น 2 เซ็ต 1–1; A/B ต้องตรงผลนับเซ็ต', async () => {
    const db = owner();
    await assertSucceeds(updateDoc(doc(db, g2), { scoreA: 15, scoreB: 12, scoreA2: 10, scoreB2: 15, winner: 'draw' }));
    await assertFails(updateDoc(doc(db, g2), { scoreA: 15, scoreB: 12, scoreA2: 15, scoreB2: 10, winner: 'draw' }));
    await assertFails(updateDoc(doc(db, g2), { scoreA: 15, scoreB: 12, scoreA2: null, scoreB2: null, winner: 'draw' }));
    await assertFails(updateDoc(doc(db, g2), { scoreA: null, scoreB: null, scoreA2: null, scoreB2: null, winner: 'draw' }));
    await assertFails(updateDoc(doc(db, g2), { scoreA: 15, scoreB: 12, scoreA2: 10, scoreB2: 15, winner: 'A' }));
    await assertSucceeds(updateDoc(doc(db, g2), { scoreA: 15, scoreB: 12, scoreA2: 15, scoreB2: 10, winner: 'A' }));
    await assertFails(updateDoc(doc(db, g2), { scoreA: 15, scoreB: 12, scoreA2: 15, scoreB2: 10, winner: 'B' }));
    await assertSucceeds(updateDoc(doc(db, g2), { scoreA: 12, scoreB: 15, scoreA2: 10, scoreB2: 15, winner: 'B' }));
  });
});

describe('โหมดทีม (ทีมคงที่ ผู้ชนะอยู่ต่อ)', () => {
  const g1 = 'sessions/s1/games/g1'; // playing คอร์ท 1, มี teamAId/teamBId (หลัง seedTeams)
  const g3 = 'sessions/s1/games/g3'; // playing คอร์ท 2, ไม่มี teamAId
  async function seedTeams(mode = 'teams') {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      if (mode) await updateDoc(doc(db, 'sessions/s1'), { queueMode: mode });
      await updateDoc(doc(db, g1), { teamAId: 't1', teamBId: 't2' });
      await setDoc(doc(db, g3), {
        court: 2, teamA: ['m1', 'm2'], teamB: ['m3', 'm4'], status: 'playing',
        startedAt: PAST, endedAt: null, endedBy: null,
      });
      await setDoc(doc(db, 'sessions/s1/courtLocks/2'), { gameId: 'g3' });
    });
  }
  function endTeam(db, extra, { path = g1, court = 1, players = PLAYERS } = {}) {
    const b = writeBatch(db);
    b.update(doc(db, path), { status: 'done', endedAt: serverTimestamp(), endedBy: 'anon1', ...extra });
    b.update(doc(db, `sessions/s1/courtLocks/${court}`), { gameId: null });
    for (const p of players) b.update(doc(db, `sessions/s1/entries/${p}`), { currentGame: null, waitSince: serverTimestamp() });
    return b.commit();
  }
  beforeEach(async () => { await seedTeams(); });

  it('anon จบเกมโหมดทีมพร้อม winner:A ได้', async () => {
    await assertSucceeds(endTeam(anon(), { winner: 'A' }));
  });
  it('anon จบเกมโหมดทีมโดยไม่มี winner ไม่ได้', async () => {
    await assertFails(endTeam(anon(), {}));
    await assertFails(endTeam(anon(), { winner: null }));
  });
  it('winner ต้องตรงกับสกอร์', async () => {
    await assertFails(endTeam(anon(), { winner: 'A', scoreA: 15, scoreB: 21 }));
    await assertSucceeds(endTeam(anon(), { winner: 'B', scoreA: 15, scoreB: 21 }));
  });
  it('winner ที่ไม่ใช่ A/B ไม่ได้', async () => {
    await assertFails(endTeam(anon(), { winner: 'X' }));
  });
  it('เกมไม่มี teamAId ในรอบโหมดทีม จบโดยไม่มี winner ได้', async () => {
    await assertSucceeds(endTeam(anon(), {}, { path: g3, court: 2, players: [] }));
  });
  it('รอบโหมดเดิม (ไม่มี queueMode) จบเกมโดยไม่มี winner ได้', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const { deleteField } = await import('firebase/firestore');
      await updateDoc(doc(ctx.firestore(), 'sessions/s1'), { queueMode: deleteField() });
    });
    await assertSucceeds(endTeam(anon(), {}));
  });
  it('รอบ rotate ที่เกมมี teamAId จบโดยไม่มี winner ได้', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'sessions/s1'), { queueMode: 'rotate' });
    });
    await assertSucceeds(endTeam(anon(), {}));
  });
  it('admin สร้างเกมพร้อม teamAId/teamBId ได้ แต่ใส่ winner ตอนสร้างไม่ได้', async () => {
    const db = owner();
    const base = {
      court: 2, teamA: ['a1', 'r1'], teamB: ['l1', 'm2'], status: 'playing',
      startedAt: serverTimestamp(), endedAt: null, endedBy: null,
    };
    await assertSucceeds(setDoc(doc(db, 'sessions/s1/games/g9'), { ...base, teamAId: 't3', teamBId: 't4' }));
    await assertFails(setDoc(doc(db, 'sessions/s1/games/g8'), { ...base, teamAId: 't3', teamBId: 't4', winner: 'A' }));
  });
  it('admin แก้ winner ให้ขัดกับสกอร์ไม่ได้ / ให้ตรงได้', async () => {
    const db = owner();
    await assertFails(updateDoc(doc(db, 'sessions/s1/games/g2'), { winner: 'A', scoreA: 10, scoreB: 21 }));
    await assertSucceeds(updateDoc(doc(db, 'sessions/s1/games/g2'), { winner: 'B', scoreA: 10, scoreB: 21 }));
  });
  it('anon แก้ winner ของเกมที่จบแล้วไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), 'sessions/s1/games/g2'), { winner: 'A' }));
  });
  it('anon จบเกมโหมดทีมแบบเสมอ (2 เซ็ต 1–1, winner draw) ได้', async () => {
    await assertSucceeds(endTeam(anon(), { winner: 'draw', scoreA: 15, scoreB: 12, scoreA2: 10, scoreB2: 15 }));
  });
  it('admin แก้เกมทีมที่เสมอ กลับเป็นเซ็ตเดียว / ไม่มีสกอร์ พร้อม winner ใหม่ได้', async () => {
    const db = owner();
    const g = doc(db, 'sessions/s1/games/g2');
    await assertSucceeds(updateDoc(g, { scoreA: 15, scoreB: 12, scoreA2: 10, scoreB2: 15, winner: 'draw' }));
    await assertSucceeds(updateDoc(g, { scoreA: 15, scoreB: 12, scoreA2: null, scoreB2: null, winner: 'A' }));
    await assertSucceeds(updateDoc(g, { scoreA: 15, scoreB: 12, scoreA2: 10, scoreB2: 15, winner: 'draw' }));
    await assertSucceeds(updateDoc(g, { scoreA: null, scoreB: null, scoreA2: null, scoreB2: null, winner: 'B' }));
    // ลบเซ็ต 2 แต่ค้าง 'draw' ไว้ไม่ได้
    await assertSucceeds(updateDoc(g, { scoreA: 15, scoreB: 12, scoreA2: 10, scoreB2: 15, winner: 'draw' }));
    await assertFails(updateDoc(g, { scoreA: 15, scoreB: 12, scoreA2: null, scoreB2: null }));
  });
  it('anon จบเกมโหมดทีม winner draw โดยไม่มี 2 เซ็ตไม่ได้', async () => {
    await assertFails(endTeam(anon(), { winner: 'draw' }));
  });
});

describe('admin', () => {
  it('co-admin จัดการสมาชิก / config / เปิดรอบ / เพิ่มแขก / ลบ entry ได้', async () => {
    const db = coadmin();
    await assertSucceeds(setDoc(doc(db, 'members/m9'), { name: 'ใหม่', level: 1, active: true, createdAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(db, 'members/m1'), { level: 3 }));
    await assertSucceeds(updateDoc(doc(db, 'config/app'), { groupName: 'ก๊วนใหม่' }));
    await assertSucceeds(setDoc(doc(db, 'sessions/s9'), { status: 'open', capacity: 12 }));
    await assertSucceeds(setDoc(doc(db, 'sessions/s1/entries/guest_abc'),
      { ...existingEntry({ name: 'แขก', isGuest: true }), signedAt: serverTimestamp() }));
    await assertSucceeds(deleteDoc(doc(db, 'sessions/s1/entries/m2')));
  });
  it('admin แก้ paid ได้ และเขียน entry ในรอบ closed ได้', async () => {
    await assertSucceeds(updateDoc(doc(owner(), 'sessions/s2/entries/m2'), { paid: true }));
  });
  it('co-admin เพิ่ม/แก้ admin ไม่ได้', async () => {
    const db = coadmin();
    await assertFails(setDoc(doc(db, 'admins/new1'), { name: 'New', role: 'coadmin' }));
    await assertFails(updateDoc(doc(db, 'admins/co1'), { role: 'owner' }));
  });
  it('owner เพิ่ม/ลบ co-admin ได้', async () => {
    const db = owner();
    await assertSucceeds(setDoc(doc(db, 'admins/new1'), { name: 'New', role: 'coadmin' }));
    await assertSucceeds(deleteDoc(doc(db, 'admins/new1')));
  });
});

describe('หลายก๊วน (phase 2 ข้อ 4)', () => {
  const coB = () => testEnv.authenticatedContext('coB').firestore();
  const sessionB = (over = {}) => ({
    groupId: 'gB', date: '2026-12-14', startTime: '18:00', endTime: '20:00', venue: 'สนาม B',
    capacity: 12, courts: [{ id: 1, active: true }], status: 'open',
    courtFee: null, shuttleCount: null, shuttlePrice: null, perHead: null, createdBy: 'coB', createdAt: PAST, ...over,
  });
  const signupB = (over = {}) => signup({ name: 'บอล', level: 3, ...over });
  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'groups/gB'), { groupName: 'ก๊วน B', promptpayPhone: '', defaultCapacity: 8 });
      await setDoc(doc(db, 'admins/coB'), { name: 'Co B', role: 'coadmin', groups: ['gB'] });
      await setDoc(doc(db, 'members/mb1'), { groupId: 'gB', name: 'บอล', level: 3, active: true, createdAt: PAST, uids: ['anon1'] });
      await setDoc(doc(db, 'sessions/sB'), sessionB());
      await setDoc(doc(db, 'sessions/sB/games/gb1'), {
        court: 1, teamA: ['x1', 'x2'], teamB: ['x3', 'x4'], status: 'done', startedAt: PAST, endedAt: PAST, endedBy: 'coB',
      });
    });
  });

  it('co-admin ของก๊วน B จัดการก๊วน B ได้ (ตั้งค่า / สมาชิก / รอบ / แขก / สกอร์)', async () => {
    const db = coB();
    await assertSucceeds(updateDoc(doc(db, 'groups/gB'), { groupName: 'ก๊วน B ใหม่' }));
    await assertSucceeds(setDoc(doc(db, 'members/mb2'), { groupId: 'gB', name: 'ใหม่', level: 1, active: true, createdAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(db, 'members/mb1'), { level: 2 }));
    await assertSucceeds(setDoc(doc(db, 'sessions/sB2'), sessionB()));
    await assertSucceeds(updateDoc(doc(db, 'sessions/sB'), { capacity: 10 }));
    await assertSucceeds(setDoc(doc(db, 'sessions/sB/entries/guest_x'),
      { ...existingEntry({ name: 'แขก', isGuest: true }), signedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(db, 'sessions/sB/games/gb1'), { scoreA: 21, scoreB: 15 }));
  });
  it('co-admin ของก๊วน B แตะก๊วนแรก (main) ไม่ได้', async () => {
    const db = coB();
    await assertFails(updateDoc(doc(db, 'config/app'), { groupName: 'แฮก' }));
    await assertFails(updateDoc(doc(db, 'members/m1'), { level: 3 }));
    await assertFails(setDoc(doc(db, 'members/m9'), { name: 'ใหม่', level: 1, active: true, createdAt: serverTimestamp() }));
    await assertFails(setDoc(doc(db, 'sessions/s9'), { status: 'open', capacity: 12 }));
    await assertFails(updateDoc(doc(db, 'sessions/s1'), { capacity: 10 }));
    await assertFails(updateDoc(doc(db, 'sessions/s1/entries/m2'), { paid: true }));
    // เกมที่มีสกอร์แล้ว แก้ได้เฉพาะ admin ของก๊วนนั้น (เกมที่ยังไม่มีสกอร์ ใครก็เติมได้ 1 ครั้ง)
    await testEnv.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'sessions/s1/games/g2'), { scoreA: 21, scoreB: 10 }));
    await assertFails(updateDoc(doc(db, 'sessions/s1/games/g2'), { scoreA: 21, scoreB: 15 }));
    await assertFails(deleteDoc(doc(db, 'sessions/s1')));
  });
  it('co-admin เดิม (ไม่มี groups) ยังดูแลเฉพาะก๊วนแรก — แตะก๊วน B ไม่ได้', async () => {
    const db = coadmin();
    await assertFails(updateDoc(doc(db, 'groups/gB'), { groupName: 'แฮก' }));
    await assertFails(updateDoc(doc(db, 'members/mb1'), { level: 1 }));
    await assertFails(setDoc(doc(db, 'sessions/sB2'), sessionB()));
    await assertFails(updateDoc(doc(db, 'sessions/sB'), { capacity: 10 }));
    await assertFails(setDoc(doc(db, 'sessions/sB/entries/guest_x'),
      { ...existingEntry({ name: 'แขก', isGuest: true }), signedAt: serverTimestamp() }));
  });
  it('ย้ายรอบข้ามก๊วนไม่ได้ (แม้ owner) / ย้ายสมาชิกข้ามก๊วนได้เฉพาะ owner', async () => {
    await assertFails(updateDoc(doc(owner(), 'sessions/sB'), { groupId: 'main' }));
    await assertFails(updateDoc(doc(coB(), 'sessions/sB'), { groupId: 'gX' }));
    await assertFails(updateDoc(doc(coB(), 'members/mb1'), { groupId: 'gX' }));
    await assertSucceeds(updateDoc(doc(owner(), 'members/mb1'), { groupId: 'main' }));
  });
  it('สร้าง/ลบก๊วน = owner เท่านั้น และห้ามใช้ id "main"', async () => {
    await assertSucceeds(setDoc(doc(owner(), 'groups/gC'), { groupName: 'C' }));
    await assertSucceeds(deleteDoc(doc(owner(), 'groups/gC')));
    await assertFails(setDoc(doc(owner(), 'groups/main'), { groupName: 'ซ้ำ' }));
    await assertFails(setDoc(doc(coB(), 'groups/gD'), { groupName: 'D' }));
    await assertFails(deleteDoc(doc(coB(), 'groups/gB')));
    await assertFails(setDoc(doc(anon(), 'groups/gE'), { groupName: 'E' }));
  });
  it('owner ดูแลได้ทุกก๊วน', async () => {
    const db = owner();
    await assertSucceeds(updateDoc(doc(db, 'groups/gB'), { groupName: 'B' }));
    await assertSucceeds(updateDoc(doc(db, 'sessions/sB'), { capacity: 9 }));
    await assertSucceeds(setDoc(doc(db, 'sessions/sB3'), sessionB()));
  });
  it('สมาชิกลงชื่อได้เฉพาะรอบของก๊วนตัวเอง', async () => {
    const db = anon();
    await assertSucceeds(setDoc(doc(db, 'sessions/sB/entries/mb1'), signupB()));
    await assertFails(setDoc(doc(db, 'sessions/sB/entries/m1'), signup()));
    await assertFails(setDoc(doc(db, 'sessions/s1/entries/mb1'), signupB()));
  });
  it('anon อ่านก๊วนได้ แต่เขียนไม่ได้', async () => {
    await assertSucceeds(getDoc(doc(anon(), 'groups/gB')));
    await assertFails(updateDoc(doc(anon(), 'groups/gB'), { groupName: 'แฮก' }));
    await assertFails(getDoc(doc(noAuth(), 'groups/gB')));
  });
});

describe('ผูกชื่อกับ LINE (phase 2 ข้อ 1, LIFF แบบ A)', () => {
  const KEY = 'a'.repeat(64);
  const KEY2 = 'b'.repeat(64);
  beforeEach(() => seed(async (db) => {
    await setDoc(doc(db, 'members/mL'), { name: 'ผูกแล้ว', level: 2, active: true, createdAt: PAST, lineKey: KEY2 });
  }));

  it('ผูกชื่อที่ยังไม่มีใครผูกได้ (lineKey + จำเครื่องนี้)', async () => {
    await assertSucceeds(updateDoc(doc(stranger(), 'members/m1'), { lineKey: KEY, uids: ['anon2'] }));
  });
  it('ผูกโดยไม่จำเครื่องนี้ / จำเครื่องคนอื่น / หลายเครื่อง ไม่ได้', async () => {
    await assertFails(updateDoc(doc(stranger(), 'members/m1'), { lineKey: KEY }));
    await assertFails(updateDoc(doc(stranger(), 'members/m1'), { lineKey: KEY, uids: ['anon1'] }));
    await assertFails(updateDoc(doc(stranger(), 'members/m1'), { lineKey: KEY, uids: ['anon2', 'anon3'] }));
  });
  it('ผูกพร้อมแก้ field อื่นไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), 'members/m1'), { lineKey: KEY, level: 5 }));
    await assertFails(updateDoc(doc(anon(), 'members/m1'), { lineKey: KEY, name: 'คนอื่น' }));
  });
  it('lineKey ต้องเป็น hex 64 ตัว (ห้ามเก็บ userId ตรง ๆ)', async () => {
    await assertFails(updateDoc(doc(anon(), 'members/m1'), { lineKey: 'U1234567890abcdef' }));
    await assertFails(updateDoc(doc(anon(), 'members/m1'), { lineKey: 'A'.repeat(64) }));
    await assertFails(updateDoc(doc(anon(), 'members/m1'), { lineKey: 123 }));
  });
  it('ชื่อที่ผูกแล้ว: แย่ง / เปลี่ยน / ลบการผูกเองไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), 'members/mL'), { lineKey: KEY }));
    const { deleteField } = await import('firebase/firestore');
    await assertFails(updateDoc(doc(anon(), 'members/mL'), { lineKey: deleteField() }));
  });
  it('สมาชิกที่ปิดใช้งาน ผูกไม่ได้ / ไม่ signed in ผูกไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), 'members/m3'), { lineKey: KEY }));
    await assertFails(updateDoc(doc(noAuth(), 'members/m1'), { lineKey: KEY }));
  });
  it('admin ของก๊วนยกเลิกการผูกได้ / admin ก๊วนอื่นไม่ได้', async () => {
    const { deleteField } = await import('firebase/firestore');
    await testEnv.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), 'admins/coB'), { name: 'Co B', role: 'coadmin', groups: ['gB'] }));
    const coB = testEnv.authenticatedContext('coB').firestore();
    await assertFails(updateDoc(doc(coB, 'members/mL'), { lineKey: deleteField() }));
    await assertSucceeds(updateDoc(doc(coadmin(), 'members/mL'), { lineKey: deleteField() }));
  });
});

describe('โปรไฟล์สมาชิก (2026-12-15)', () => {
  const KEY = 'b'.repeat(64);
  const PHOTO = 'data:image/jpeg;base64,AAAA';
  const profile = (over = {}) => ({
    photo: PHOTO, bio: 'สวัสดี', hand: 'right', spot: 'front', updatedAt: serverTimestamp(), ...over,
  });
  const photo = (data, over = {}) => ({ data, updatedAt: serverTimestamp(), ...over });
  beforeEach(() => seed(async (db) => {
    const bound = { name: 'ผูกแล้ว', level: 2, active: true, createdAt: PAST, lineKey: KEY, uids: ['anon1'] };
    await setDoc(doc(db, 'members/mL'), bound);
    await setDoc(doc(db, 'members/mOff'), { ...bound, active: false });
    await setDoc(doc(db, 'admins/coB'), { name: 'Co B', role: 'coadmin', groups: ['gB'] });
  }));

  it('ชื่อที่ผูกแล้ว แก้ profile ได้ / ล้างรูปได้', async () => {
    await assertSucceeds(updateDoc(doc(anon(), 'members/mL'), { profile: profile() }));
    await assertSucceeds(updateDoc(doc(anon(), 'members/mL'), { profile: profile({ photo: null, bio: '', hand: '', spot: '' }) }));
  });
  it('รูปเต็มขนาดที่กำหนดพอดี บันทึกพร้อมกันใน batch ได้', async () => {
    const head = 'data:image/jpeg;base64,';
    const db = anon();
    const b = writeBatch(db);
    b.update(doc(db, 'members/mL'), { profile: profile({ photo: head.padEnd(6000, 'A'), bio: 'ก'.repeat(80) }) });
    b.set(doc(db, 'memberPhotos/mL'), photo(head.padEnd(60000, 'A')));
    await assertSucceeds(b.commit());
  });
  it('ยังไม่ผูก / ปิดใช้งาน / ไม่ sign-in / พ่วง field อื่น / ลบ profile เอง ไม่ได้', async () => {
    const { deleteField } = await import('firebase/firestore');
    await assertFails(updateDoc(doc(anon(), 'members/m1'), { profile: profile() }));
    await assertFails(updateDoc(doc(anon(), 'members/mOff'), { profile: profile() }));
    await assertFails(updateDoc(doc(noAuth(), 'members/mL'), { profile: profile() }));
    await assertFails(updateDoc(doc(anon(), 'members/mL'), { profile: profile(), level: 3 }));
    await assertFails(updateDoc(doc(anon(), 'members/mL'), { profile: deleteField() }));
  });
  it('รูปแบบ profile ผิด ไม่ได้', async () => {
    for (const bad of [{ bio: 'ก'.repeat(81) }, { bio: 1 }, { hand: 'foot' }, { spot: 'x' }, { photo: 'https://x.test/a.jpg' },
      { photo: PHOTO + 'A'.repeat(6000) }, { phone: '0800000000' }, { updatedAt: PAST }]) {
      await assertFails(updateDoc(doc(anon(), 'members/mL'), { profile: profile(bad) }));
    }
    const missing = profile();
    delete missing.hand;
    await assertFails(updateDoc(doc(anon(), 'members/mL'), { profile: missing }));
  });
  it('ตัวในสนาม: เจ้าของชื่อเลือกหญิง/ชายได้ และการบันทึกโปรไฟล์แบบเดิมยังได้', async () => {
    await assertSucceeds(updateDoc(doc(anon(), 'members/mL'), { figure: 'f' }));
    await assertSucceeds(updateDoc(doc(anon(), 'members/mL'), { figure: 'm' }));
    await assertSucceeds(updateDoc(doc(anon(), 'members/mL'), { profile: profile() }));
    assert.equal((await getDoc(doc(anon(), 'members/mL'))).data().figure, 'm');
  });
  it('ตัวในสนาม: ค่าอื่น / พ่วง field อื่น / ลบ / คนที่ไม่ใช่เจ้าของชื่อ ไม่ได้', async () => {
    const { deleteField } = await import('firebase/firestore');
    await updateDoc(doc(anon(), 'members/mL'), { figure: 'f' });
    for (const bad of [{ figure: 'x' }, { figure: '' }, { figure: 1 }, { figure: null }, { figure: deleteField() }, { figure: 'm', level: 3 }, { figure: 'm', profile: profile() }]) {
      await assertFails(updateDoc(doc(anon(), 'members/mL'), bad));
    }
    const other = testEnv.authenticatedContext('anon2').firestore();
    await assertFails(updateDoc(doc(other, 'members/mL'), { figure: 'm' }));
    await assertFails(updateDoc(doc(noAuth(), 'members/mL'), { figure: 'm' }));
    for (const id of ['m1', 'mOff']) await assertFails(updateDoc(doc(anon(), `members/${id}`), { figure: 'm' }));
  });
  it('ตัวในสนาม: admin ของก๊วนตั้งแทนคนที่ไม่ได้ผูก LINE ได้ / admin ก๊วนอื่นไม่ได้', async () => {
    await assertSucceeds(updateDoc(doc(coadmin(), 'members/m1'), { figure: 'f' }));
    await assertFails(updateDoc(doc(testEnv.authenticatedContext('coB').firestore(), 'members/m1'), { figure: 'm' }));
  });
  it('memberPhotos: เฉพาะชื่อที่ผูกแล้ว และไม่เกินขนาด', async () => {
    const ref = (db, id = 'mL') => doc(db, 'memberPhotos', id);
    await assertSucceeds(setDoc(ref(anon()), photo(PHOTO)));
    await assertSucceeds(setDoc(ref(anon()), photo(`${PHOTO}BBBB`)));
    await assertSucceeds(getDoc(ref(anon())));
    await assertSucceeds(deleteDoc(ref(anon())));
    for (const id of ['m1', 'mOff', 'nobody']) await assertFails(setDoc(ref(anon(), id), photo(PHOTO)));
    await assertFails(setDoc(ref(anon()), photo(PHOTO + 'A'.repeat(60000))));
    await assertFails(setDoc(ref(anon()), photo('https://x.test/a.jpg')));
    await assertFails(setDoc(ref(anon()), photo(PHOTO, { extra: 1 })));
    await assertFails(setDoc(ref(noAuth()), photo(PHOTO)));
    await assertFails(getDoc(ref(noAuth())));
  });
  it('admin ของก๊วนล้าง profile และรูปได้ / admin ก๊วนอื่นลบรูปไม่ได้', async () => {
    const { deleteField } = await import('firebase/firestore');
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'memberPhotos/m1'), { data: PHOTO, updatedAt: PAST });
      await setDoc(doc(ctx.firestore(), 'memberPhotos/mL'), { data: PHOTO, updatedAt: PAST });
    });
    const coB = testEnv.authenticatedContext('coB').firestore();
    await assertFails(deleteDoc(doc(coB, 'memberPhotos/m1')));
    const db = coadmin();
    await assertSucceeds(deleteDoc(doc(db, 'memberPhotos/m1')));
    const b = writeBatch(db);
    b.delete(doc(db, 'memberPhotos/mL'));
    b.update(doc(db, 'members/mL'), { profile: deleteField() });
    await assertSucceeds(b.commit());
  });
});

describe('จบเกม / สกอร์: เฉพาะคนในเกมกับแอดมิน (2026-12-29)', () => {
  const on = (uid) => testEnv.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } }).firestore();
  const g1 = 'sessions/s1/games/g1', g2 = 'sessions/s1/games/g2';
  const end = (uid, extra = {}, entry = {}) => {
    const db = on(uid), b = writeBatch(db);
    b.update(doc(db, g1), { status: 'done', endedAt: serverTimestamp(), endedBy: uid, ...extra });
    b.update(doc(db, 'sessions/s1/courtLocks/1'), { gameId: null });
    for (const p of PLAYERS) b.update(doc(db, `sessions/s1/entries/${p}`), { currentGame: null, waitSince: serverTimestamp(), ...entry });
    return b.commit();
  };
  const score = { scoreA: 21, scoreB: 10, scoreA2: 21, scoreB2: 12 };
  const players = (teamA, teamB) => testEnv.withSecurityRulesDisabled(async (ctx) => {
    for (const g of [g1, g2]) await updateDoc(doc(ctx.firestore(), g), { teamA, teamB });
  });
  // แต่ละคนมีเครื่องของตัวเอง; bench = คนในก๊วนที่ไม่ได้อยู่ในเกม, other = คนของก๊วนอื่น
  beforeEach(() => seed(async (db) => {
    for (const p of PLAYERS) await updateDoc(doc(db, `members/${p}`), { uids: [`dev${p}`] });
    await updateDoc(doc(db, 'members/a1'), { uids: ['bench'] });
    await setDoc(doc(db, 'members/mB'), { name: 'ก๊วนอื่น', level: 1, active: true, createdAt: PAST, groupId: 'B', uids: ['other'] });
  }));

  for (const [who, uid] of [['คนนอก', 'anon2'], ['คนของก๊วนอื่น', 'other'], ['คนในก๊วนที่ไม่ได้อยู่ในเกม', 'bench']]) {
    it(`${who}: จบเกม / ใส่สกอร์ระหว่างเกม / เติมสกอร์หลังจบ ไม่ได้`, async () => {
      await assertFails(end(uid));
      await assertFails(end(uid, score));
      await assertFails(updateDoc(doc(on(uid), g1), { scoreA: 21, scoreB: 10 }));
      await assertFails(updateDoc(doc(on(uid), g2), { scoreA: 21, scoreB: 10 }));
    });
  }
  for (const p of PLAYERS) {
    it(`คนในเกม (${p}): จบเกม / ใส่สกอร์ระหว่างเกม / เติมสกอร์หลังจบ ได้`, async () => {
      await assertSucceeds(updateDoc(doc(on(`dev${p}`), g2), { scoreA: 21, scoreB: 10 }));
      await assertSucceeds(updateDoc(doc(on(`dev${p}`), g1), { scoreA: 21, scoreB: 10 }));
      await assertSucceeds(end(`dev${p}`, score));
    });
  }
  it('คนในเกมแอบเปลี่ยนสถานะเพื่อนพ่วงตอนจบเกมไม่ได้', async () => {
    await assertFails(end('devp1', {}, { status: 'left' }));
  });
  it('เกมที่มีแขกหรือชื่อที่ถูกลบไปแล้ว: สมาชิกคนเดียวที่เหลือยังจบเกมและใส่สกอร์ได้', async () => {
    await players(['guest_1', 'deleted1'], ['guest_2', 'p4']);
    await assertSucceeds(updateDoc(doc(on('devp4'), g2), { scoreA: 21, scoreB: 10 }));
    await assertSucceeds(end('devp4', score));
  });
  it('เกมแขกล้วน: แอดมินเท่านั้น', async () => {
    await players(['guest_1', 'guest_2'], ['guest_3', 'guest_4']);
    await assertFails(end('devp1'));
    const db = coadmin(), b = writeBatch(db);
    b.update(doc(db, g1), { status: 'done', endedAt: serverTimestamp(), endedBy: 'co1' });
    b.update(doc(db, 'sessions/s1/courtLocks/1'), { gameId: null });
    await assertSucceeds(b.commit());
  });
  it('โหมดทีม 2 เซ็ต คนสุดท้ายของทีม B จบเกมได้', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'sessions/s1'), { queueMode: 'teams' });
      await updateDoc(doc(ctx.firestore(), g1), { teamAId: 't1', teamBId: 't2' });
    });
    await assertSucceeds(end('devp4', { scoreA: 21, scoreB: 10, scoreA2: 10, scoreB2: 21, winner: 'draw' }));
  });
});

describe('ตัวนับลูกขนไก่ (2026-12-14)', () => {
  const last = (delta, over = {}) => ({ by: 'anon1', mid: 'm1', name: 'รุ่ง', delta, at: serverTimestamp(), ...over });
  const bump = (db, sid, delta, over = {}) => updateDoc(doc(db, `sessions/${sid}`), {
    shuttlesUsed: increment(delta), shuttleLast: last(delta, over),
  });
  const setCount = (n) => testEnv.withSecurityRulesDisabled((ctx) =>
    updateDoc(doc(ctx.firestore(), 'sessions/s1'), { shuttlesUsed: n }));

  it('first increment: รอบที่ยังไม่มี field → สมาชิก +1 ได้', async () => {
    await assertSucceeds(bump(anon(), 's1', 1));
  });
  it('two increments: กด +1 สองครั้ง → 2 (ไม่ทับกัน)', async () => {
    await assertSucceeds(bump(anon(), 's1', 1));
    await assertSucceeds(bump(anon(), 's1', 1));
    const snap = await getDoc(doc(anon(), 'sessions/s1'));
    assert.equal(snap.data().shuttlesUsed, 2);
  });
  it('−1 จาก 2 ได้; no negative: −1 จาก 0 ไม่ได้', async () => {
    await setCount(2);
    await assertSucceeds(bump(anon(), 's1', -1));
    await setCount(0);
    await assertFails(bump(anon(), 's1', -1));
  });
  it('+2 ทีเดียว / delta ไม่ตรงทิศ / by คนอื่น / at ไม่ใช่เวลา server / ชื่อยาวเกิน → ไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), 'sessions/s1'), { shuttlesUsed: increment(2), shuttleLast: last(2) }));
    await assertFails(updateDoc(doc(anon(), 'sessions/s1'), { shuttlesUsed: increment(1), shuttleLast: last(-1) }));
    await assertFails(bump(anon(), 's1', 1, { by: 'someoneElse' }));
    await assertFails(bump(anon(), 's1', 1, { at: PAST }));
    await assertFails(bump(anon(), 's1', 1, { name: 'ก'.repeat(31) }));
    await assertFails(bump(anon(), 's1', 1, { extra: true }));
  });
  it('ไม่มี shuttleLast / แก้ field อื่นพ่วง → ไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), 'sessions/s1'), { shuttlesUsed: increment(1) }));
    await assertFails(updateDoc(doc(anon(), 'sessions/s1'), {
      shuttlesUsed: increment(1), shuttleLast: last(1), capacity: 99,
    }));
  });
  it('closed session: รอบปิดแล้ว → สมาชิกกดไม่ได้', async () => {
    await assertFails(bump(anon(), 's2', 1));
  });
  it('เกิน 1000 ไม่ได้', async () => {
    await setCount(1000);
    await assertFails(bump(anon(), 's1', 1));
  });
  it('ไม่ได้ sign in → ไม่ได้', async () => {
    await assertFails(bump(noAuth(), 's1', 1));
  });
  it('ต้องเป็นสมาชิกของก๊วนนี้ที่ผูกเครื่องนี้ไว้ และใช้ชื่อจริงในระบบ (2026-12-29)', async () => {
    await testEnv.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'members/mB'),
      { name: 'ก๊วนอื่น', level: 1, active: true, createdAt: PAST, groupId: 'B', uids: ['anon1', 'anon2'] }));
    await assertFails(bump(stranger(), 's1', 1, { by: 'anon2' }));                              // ชื่อของเครื่องอื่น
    await assertFails(bump(stranger(), 's1', 1, { by: 'anon2', mid: 'mB', name: 'ก๊วนอื่น' }));   // คนละก๊วน
    await assertFails(bump(anon(), 's1', 1, { mid: 'nobody' }));
    await assertFails(bump(anon(), 's1', 1, { name: 'ข้อความอื่น' }));
    await assertFails(bump(anon(), 's1', 1, { mid: null }));
    await assertSucceeds(bump(anon(), 's1', 1));
  });
  // แอปรุ่นก่อน v69 ไม่ส่ง mid: ใช้ได้ถึงวันที่ในกฎ แล้วปิดเองโดยไม่ต้อง deploy อีก
  const oldApp = (db, by = 'anon1') => updateDoc(doc(db, 'sessions/s1'), {
    shuttlesUsed: increment(1), shuttleLast: { by, name: 'ผู้เล่น1', delta: 1, at: serverTimestamp() },
  });
  const CUTOFF = /timestamp\.date\((\d+), (\d+), (\d+)\)/;
  const withCutoff = async (date, check) => {
    const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
    const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
    assert.match(rules, CUTOFF);
    const env = await initializeTestEnvironment({
      projectId: `${PROJECT_ID}-cutoff`, firestore: { host, port: Number(port), rules: rules.replace(CUTOFF, `timestamp.date(${date})`) },
    });
    try {
      await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'sessions/s1'), { status: 'open' }));
      await check(env.authenticatedContext('anon1').firestore());
    } finally { await env.cleanup(); }
  };
  it('แอปรุ่นเก่า (ไม่ส่ง mid): ก่อนวันตัดได้ หลังวันตัดไม่ได้', async () => {
    await withCutoff('2099, 1, 1', (db) => assertSucceeds(oldApp(db)));
    await withCutoff('2020, 1, 1', (db) => assertFails(oldApp(db)));
  });
  it('admin ตั้งยอดตรง ๆ ได้ (เหมือนเดิม)', async () => {
    await assertSucceeds(updateDoc(doc(owner(), 'sessions/s1'), { shuttlesUsed: 5 }));
  });
});

describe('ทายผลข้างสนาม (guesses)', () => {
  const ago = (min) => Timestamp.fromMillis(Date.now() - min * 60_000);
  const game = (over = {}) => ({
    court: 1, teamA: ['p1', 'p2'], teamB: ['p3', 'p4'], status: 'playing', startedAt: ago(1), endedAt: null, endedBy: null, ...over,
  });
  const seedGuess = () => seed(async (db) => {
    await setDoc(doc(db, 'sessions/s1/games/now'), game());
    await setDoc(doc(db, 'sessions/s1/games/now2'), game({ court: 2 }));
    await setDoc(doc(db, 'sessions/s1/games/late'), game({ startedAt: ago(6) }));
    await setDoc(doc(db, 'sessions/s1/games/scored'), game({ scoreA: 21, scoreB: 5 }));
    await setDoc(doc(db, 'sessions/s1/games/over'), game({ status: 'done', endedAt: PAST }));
    await setDoc(doc(db, 'sessions/s2/games/now'), game());
    await setDoc(doc(db, 'sessions/s2/entries/a1'), existingEntry({ name: 'a1', status: 'arrived', arrivedAt: PAST }));
    await setDoc(doc(db, 'sessions/s1/entries/guest_1'), existingEntry({ name: 'แขก', isGuest: true, status: 'arrived', arrivedAt: PAST }));
    await setDoc(doc(db, 'sessions/s1/guesses/r1'), { picks: { over: 'A', late: 'A', now2: 'A' }, last: 'now2', at: PAST });
  });
  beforeEach(async () => { await testEnv.clearFirestore(); await seedGuess(); });
  const pick = (db, mid, gid, side, { sid = 's1', ...over } = {}) => setDoc(doc(db, `sessions/${sid}/guesses/${mid}`),
    { picks: { [gid]: side }, last: gid, at: serverTimestamp(), ...over }, { merge: true });

  it('ทายแทนคนอื่นจากเครื่องที่ไม่ได้ผูก → ไม่ได้', async () => {
    await assertFails(pick(stranger(), 'a1', 'now', 'A'));
  });
  it('คนที่มาแล้ว/พักอยู่ ทายได้ เปลี่ยนใจได้ ทายเกมอื่นต่อได้', async () => {
    await assertSucceeds(pick(anon(), 'a1', 'now', 'A'));
    await assertSucceeds(pick(anon(), 'a1', 'now', 'B'));
    await assertSucceeds(pick(anon(), 'a1', 'now2', 'A'));
    await assertSucceeds(pick(anon(), 'r1', 'now', 'B'));
    const snap = await getDoc(doc(anon(), 'sessions/s1/guesses/a1'));
    assert.deepEqual(snap.data().picks, { now: 'B', now2: 'A' });
  });
  it('เกิน 5 นาที / มีสกอร์แล้ว / จบแล้ว / ไม่มีเกมนี้ → ไม่ได้', async () => {
    for (const gid of ['late', 'scored', 'over', 'none']) await assertFails(pick(anon(), 'a1', gid, 'A'));
  });
  it('คนในเกม / แขก / ยังไม่มา / กลับแล้ว / ยกเลิก / ไม่อยู่ในรอบ → ไม่ได้', async () => {
    for (const mid of ['p1', 'p4', 'guest_1', 'm2', 'l1', 'c1', 'm1']) await assertFails(pick(anon(), mid, 'now', 'A'));
  });
  it('รอบปิดแล้ว / ไม่ได้ sign in → ไม่ได้', async () => {
    await assertFails(pick(anon(), 'a1', 'now', 'A', { sid: 's2' }));
    await assertFails(pick(noAuth(), 'a1', 'now', 'A'));
  });
  it('ค่าผิดรูปแบบ → ไม่ได้', async () => {
    await assertFails(pick(anon(), 'a1', 'now', 'draw'));
    await assertFails(pick(anon(), 'a1', 'now', 'A', { at: PAST }));
    await assertFails(pick(anon(), 'a1', 'now', 'A', { extra: 1 }));
    await assertFails(pick(anon(), 'a1', 'now', 'A', { last: 'now2' }));
    await assertFails(setDoc(doc(anon(), 'sessions/s1/guesses/a1'), { picks: 'A', last: 'now', at: serverTimestamp() }));
  });
  it('แก้คำทายเกมอื่นพ่วง / ลบคำทายเก่า → ไม่ได้', async () => {
    await assertFails(pick(anon(), 'r1', 'now', 'A', { picks: { now: 'A', over: 'B' } }));
    await assertFails(pick(anon(), 'a1', 'now', 'A', { picks: { now: 'A', over: 'B' } }));
    await assertFails(setDoc(doc(anon(), 'sessions/s1/guesses/r1'), { picks: { now: 'A' }, last: 'now', at: serverTimestamp() }));
    await assertFails(deleteDoc(doc(anon(), 'sessions/s1/guesses/r1')));
  });
  it('อ่านได้เมื่อ sign in; admin ลบได้ (ตอนลบรอบ)', async () => {
    await assertSucceeds(getDoc(doc(anon(), 'sessions/s1/guesses/r1')));
    await assertFails(getDoc(doc(noAuth(), 'sessions/s1/guesses/r1')));
    await assertSucceeds(deleteDoc(doc(owner(), 'sessions/s1/guesses/r1')));
  });
});

describe('เชื่อมแอปหน้าโฮมกับ LINE (pairings)', () => {
  const ID = '0123456789abcdef0123456789abcdef', OLD = 'f'.repeat(32), KEY = 'a'.repeat(64);
  const pair = (db, id, over = {}) => setDoc(doc(db, `pairings/${id}`), { lineKey: KEY, at: serverTimestamp(), ...over });
  beforeEach(async () => {
    await testEnv.clearFirestore();
    await seed(async (db) => {
      await setDoc(doc(db, `pairings/${OLD}`), { lineKey: KEY, at: Timestamp.fromMillis(Date.now() - 11 * 60_000) });
    });
  });
  it('รออ่านก่อนมี doc ได้ → ยืนยัน → อ่านได้ → ลบได้', async () => {
    await assertSucceeds(getDoc(doc(anon(), `pairings/${ID}`)));
    await assertSucceeds(pair(anon(), ID));
    await assertSucceeds(getDoc(doc(anon(), `pairings/${ID}`)));
    await assertSucceeds(deleteDoc(doc(anon(), `pairings/${ID}`)));
  });
  it('ไล่ดูทั้งหมด / อ่านคำขอที่หมดอายุ / ไม่ได้ sign in → ไม่ได้', async () => {
    await assertFails(getDocs(collection(anon(), 'pairings')));
    await assertFails(getDoc(doc(anon(), `pairings/${OLD}`)));
    await assertFails(getDoc(doc(noAuth(), `pairings/${ID}`)));
    await assertFails(pair(noAuth(), ID));
  });
  it('ยืนยันซ้ำ (เปลี่ยนตัวตน) → ไม่ได้', async () => {
    await assertSucceeds(pair(anon(), ID));
    await assertFails(pair(anon(), ID, { lineKey: 'b'.repeat(64) }));
  });
  it('ค่าผิดรูปแบบ → ไม่ได้', async () => {
    await assertFails(pair(anon(), 'short'));
    await assertFails(pair(anon(), ID, { lineKey: 'x' }));
    await assertFails(pair(anon(), ID, { at: PAST }));
    await assertFails(pair(anon(), ID, { extra: 1 }));
  });
});

describe('ผูกเครื่องกับชื่อ (2026-12-18)', () => {
  const KEY = 'a'.repeat(64);
  const NEW = 'NewDevice0123456789abcdefghi', NEW2 = 'OtherDevice0123456789abcdefg';
  const third = () => testEnv.authenticatedContext('anon3', { firebase: { sign_in_provider: 'anonymous' } }).firestore();
  beforeEach(() => seed(async (db) => {
    await setDoc(doc(db, 'members/mL'), { name: 'ผูก LINE ยังไม่จำเครื่อง', level: 2, active: true, createdAt: PAST, lineKey: KEY });
    await setDoc(doc(db, 'members/mOff'), { name: 'ปิด', level: 2, active: false, createdAt: PAST, lineKey: KEY });
    await setDoc(doc(db, 'sessions/s2/entries/a1'), existingEntry({ name: 'a1', status: 'left', arrivedAt: PAST, waitSince: PAST }));
  }));

  it('คนนอก: ลงชื่อ / ยกเลิก / หมายเหตุ / สถานะหน้างาน / ฉันโอนแล้ว แทนคนอื่นไม่ได้', async () => {
    const db = stranger();
    await assertFails(setDoc(doc(db, 'sessions/s1/entries/m1'), signup()));
    await assertFails(updateDoc(doc(db, 'sessions/s1/entries/m2'), { status: 'cancelled' }));
    await assertFails(updateDoc(doc(db, 'sessions/s1/entries/m2'), { note: 'x' }));
    await assertFails(updateDoc(doc(db, 'sessions/s1/entries/a1'), { status: 'resting' }));
    await assertFails(updateDoc(doc(db, 'sessions/s1/entries/r1'), { status: 'arrived', waitSince: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, 'sessions/s2/entries/a1'), { paidClaimedAt: serverTimestamp() }));
  });
  it('เครื่องที่ผูกไว้ ทำของตัวเองได้', async () => {
    await assertSucceeds(setDoc(doc(anon(), 'sessions/s1/entries/m1'), signup()));
    await assertSucceeds(updateDoc(doc(anon(), 'sessions/s1/entries/a1'), { status: 'resting' }));
    await assertSucceeds(updateDoc(doc(anon(), 'sessions/s2/entries/a1'), { paidClaimedAt: serverTimestamp() }));
  });
  it('คนนอกล้าง currentGame ของเกมที่ยังเล่นอยู่ไม่ได้', async () => {
    await assertFails(updateDoc(doc(stranger(), 'sessions/s1/entries/p1'), { currentGame: null, waitSince: serverTimestamp() }));
  });
  it('คนนอก: แก้โปรไฟล์ / รูป ของชื่อที่ผูกแล้วไม่ได้', async () => {
    const profile = { photo: null, bio: 'x', hand: '', spot: '', updatedAt: serverTimestamp() };
    await testEnv.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'members/m1'), { lineKey: KEY }));
    await assertFails(updateDoc(doc(stranger(), 'members/m1'), { profile }));
    await assertFails(setDoc(doc(stranger(), 'memberPhotos/m1'), { data: 'data:image/jpeg;base64,AAAA', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(anon(), 'members/m1'), { profile }));
  });
  it('ผูก LINE แล้วแต่ยังไม่จำเครื่อง → เครื่องแรกได้ไป (ครั้งเดียว เครื่องเดียว)', async () => {
    await assertFails(updateDoc(doc(stranger(), 'members/mL'), { uids: ['anon2', 'anon3'] }));
    await assertFails(updateDoc(doc(stranger(), 'members/mL'), { uids: ['anon3'] }));
    await assertFails(updateDoc(doc(stranger(), 'members/mOff'), { uids: ['anon2'] }));
    await assertSucceeds(updateDoc(doc(stranger(), 'members/mL'), { uids: ['anon2'] }));
    await assertFails(updateDoc(doc(third(), 'members/mL'), { uids: ['anon3'] }));
  });
  it('ชื่อที่ยังไม่ผูก LINE ขอจำเครื่องเฉย ๆ ไม่ได้', async () => {
    await testEnv.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'members/mN'), { name: 'ใหม่', level: 1, active: true, createdAt: PAST }));
    await assertFails(updateDoc(doc(stranger(), 'members/mN'), { uids: ['anon2'] }));
  });
  it('เพิ่มเครื่อง: เฉพาะเครื่องที่ผูกไว้ ทีละเครื่อง ห้ามลบของเดิม ไม่เกิน 10', async () => {
    await assertFails(updateDoc(doc(stranger(), 'members/m1'), { uids: ['anon1', NEW] }));
    await assertFails(updateDoc(doc(anon(), 'members/m1'), { uids: ['anon1', NEW, NEW2] }));
    await assertFails(updateDoc(doc(anon(), 'members/m1'), { uids: [NEW] }));
    await assertFails(updateDoc(doc(anon(), 'members/m1'), { uids: ['anon1', NEW], level: 5 }));
    await assertSucceeds(updateDoc(doc(anon(), 'members/m1'), { uids: arrayUnion(NEW) }));
    const nine = Array.from({ length: 9 }, (_, i) => `u${i}`).concat(['anon1']);
    await testEnv.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'members/m2'), { uids: nine }));
    await assertFails(updateDoc(doc(anon(), 'members/m2'), { uids: nine.concat([NEW]) }));
  });
  it('เพิ่มเครื่อง: ค่าที่เพิ่มต้องเป็นรหัสเครื่องจริง ไม่ซ้ำของเดิม (2026-12-29)', async () => {
    for (const bad of ['short', 'x'.repeat(65), 'x'.repeat(5000), 'ก'.repeat(28), 'a/b'.repeat(5), 1234567890123, null, { a: 1 }, 'anon1']) {
      await assertFails(updateDoc(doc(anon(), 'members/m1'), { uids: ['anon1', bad] }));
    }
    await assertSucceeds(updateDoc(doc(anon(), 'members/m1'), { uids: ['anon1', NEW] }));
  });
  it('admin ของก๊วนล้างเครื่องได้', async () => {
    const { deleteField } = await import('firebase/firestore');
    await assertSucceeds(updateDoc(doc(coadmin(), 'members/m1'), { uids: deleteField() }));
  });
  it('คำขอเครื่องใหม่: ขอได้เฉพาะในชื่อของเครื่องตัวเอง รูปแบบต้องถูก', async () => {
    const req = (db, uid, over = {}) => setDoc(doc(db, `deviceRequests/${uid}`), { mid: 'm1', at: serverTimestamp(), ...over });
    await assertFails(req(stranger(), 'anon3'));
    await assertFails(req(stranger(), 'anon2', { mid: 'nobody' }));
    await assertFails(req(stranger(), 'anon2', { at: PAST }));
    await assertFails(req(stranger(), 'anon2', { extra: 1 }));
    await assertFails(req(noAuth(), 'anon2'));
    await assertSucceeds(req(stranger(), 'anon2'));
    await assertSucceeds(getDocs(collection(anon(), 'deviceRequests')));
  });
  it('คำขอเครื่องใหม่: ลบได้โดยคนขอ / เครื่องของชื่อนั้น / admin เท่านั้น', async () => {
    const seedReq = () => testEnv.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'deviceRequests/anon2'), { mid: 'm1', at: PAST }));
    await seedReq();
    await assertFails(deleteDoc(doc(third(), 'deviceRequests/anon2')));
    await assertSucceeds(deleteDoc(doc(anon(), 'deviceRequests/anon2')));
    await seedReq();
    await assertSucceeds(deleteDoc(doc(stranger(), 'deviceRequests/anon2')));
    await seedReq();
    await assertSucceeds(deleteDoc(doc(coadmin(), 'deviceRequests/anon2')));
  });
});

describe('ลิงก์เชิญ (2026-12-29)', () => {
  const KEY = 'a'.repeat(64);
  const CODE = 'AbCdEfGh01234567', CODE2 = 'ZyXwVuTs76543210';
  const join = (db, uid, gid = 'gB', over = {}) => setDoc(doc(db, `joins/${gid}_${uid}`), { gid, code: CODE, at: serverTimestamp(), ...over });
  const bind = (db, uid, mid = 'b1') => updateDoc(doc(db, `members/${mid}`), { lineKey: KEY, uids: [uid] });
  const setCode = (code) => testEnv.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'joinCodes/gB'), { code, at: PAST }));
  const coB = () => testEnv.authenticatedContext('coB').firestore();
  beforeEach(() => seed(async (db) => {
    await setDoc(doc(db, 'groups/gB'), { groupName: 'B', inviteOnly: true });
    await setDoc(doc(db, 'joinCodes/gB'), { code: CODE, at: PAST });
    await setDoc(doc(db, 'admins/coB'), { name: 'Co B', role: 'coadmin', groups: ['gB'] });
    const m = { level: 2, active: true, createdAt: PAST, groupId: 'gB' };
    await setDoc(doc(db, 'members/b1'), { ...m, name: 'b1' });
    await setDoc(doc(db, 'members/b2'), { ...m, name: 'b2', lineKey: KEY });
    await setDoc(doc(db, 'members/b3'), { ...m, name: 'b3', lineKey: KEY, uids: ['anon1'] });
    await setDoc(doc(db, 'members/mN'), { name: 'mN', level: 1, active: true, createdAt: PAST });
  }));

  it('รหัสเชิญ: เห็นและแก้ได้เฉพาะแอดมินของก๊วนนั้น', async () => {
    for (const db of [stranger(), anon(), coadmin(), noAuth()]) {
      await assertFails(getDoc(doc(db, 'joinCodes/gB')));
      await assertFails(setDoc(doc(db, 'joinCodes/gB'), { code: CODE2, at: serverTimestamp() }));
      await assertFails(deleteDoc(doc(db, 'joinCodes/gB')));
    }
    await assertFails(getDocs(collection(stranger(), 'joinCodes')));
    for (const db of [coB(), owner()]) {
      await assertSucceeds(getDoc(doc(db, 'joinCodes/gB')));
      await assertSucceeds(setDoc(doc(db, 'joinCodes/gB'), { code: CODE2, at: serverTimestamp() }));
    }
    await assertSucceeds(deleteDoc(doc(owner(), 'joinCodes/gB')));
  });
  it('รหัสเชิญต้องเป็นตัวอักษร/ตัวเลข 16 ตัว', async () => {
    for (const code of ['', '1234', 'a'.repeat(15), 'a'.repeat(17), 'a b'.repeat(5) + 'x', null, 1234567890123456]) {
      await assertFails(setDoc(doc(coB(), 'joinCodes/gB'), { code, at: serverTimestamp() }));
    }
    await assertFails(setDoc(doc(coB(), 'joinCodes/gB'), { code: CODE2, at: PAST }));
    await assertFails(setDoc(doc(coB(), 'joinCodes/gB'), { code: CODE2, at: serverTimestamp(), x: 1 }));
  });
  it('เปิดลิงก์เชิญ: รหัสต้องตรง และทำได้เฉพาะของเครื่องตัวเอง', async () => {
    await assertFails(join(stranger(), 'anon2', 'gB', { code: CODE2 }));
    await assertFails(join(stranger(), 'anon2', 'gB', { code: null }));
    await assertFails(join(stranger(), 'anon3'));
    await assertFails(join(stranger(), 'anon2', 'main'));
    await assertFails(join(stranger(), 'anon2', 'main', { gid: 'gB' }));
    await assertFails(join(stranger(), 'anon2', 'gB', { at: PAST }));
    await assertFails(join(stranger(), 'anon2', 'gB', { x: 1 }));
    await assertFails(join(noAuth(), 'anon2'));
    await assertSucceeds(join(stranger(), 'anon2'));
    await assertSucceeds(join(stranger(), 'anon2'));
  });
  it('ไม่มีใครอ่านได้ว่าเครื่องไหนใช้รหัสอะไร', async () => {
    await join(stranger(), 'anon2');
    for (const db of [stranger(), anon(), coB()]) await assertFails(getDoc(doc(db, 'joins/gB_anon2')));
    await assertFails(getDocs(collection(stranger(), 'joins')));
    await assertFails(deleteDoc(doc(stranger(), 'joins/gB_anon2')));
  });
  it('ผูกชื่อครั้งแรก: ต้องเปิดลิงก์เชิญก่อน', async () => {
    await assertFails(bind(stranger(), 'anon2'));
    await join(stranger(), 'anon2');
    await assertSucceeds(bind(stranger(), 'anon2'));
  });
  it('จำเครื่องแรกหลังล้างเครื่อง: ต้องเปิดลิงก์เชิญก่อน', async () => {
    await assertFails(updateDoc(doc(stranger(), 'members/b2'), { uids: ['anon2'] }));
    await join(stranger(), 'anon2');
    await assertSucceeds(updateDoc(doc(stranger(), 'members/b2'), { uids: ['anon2'] }));
  });
  it('เปลี่ยนลิงก์แล้ว: เครื่องที่เปิดลิงก์เก่าไว้ผูกชื่อใหม่ไม่ได้ จนกว่าจะเปิดลิงก์ใหม่', async () => {
    await join(stranger(), 'anon2');
    await setCode(CODE2);
    await assertFails(bind(stranger(), 'anon2'));
    await assertFails(join(stranger(), 'anon2'));
    await assertSucceeds(join(stranger(), 'anon2', 'gB', { code: CODE2 }));
    await assertSucceeds(bind(stranger(), 'anon2'));
  });
  it('เครื่องที่ผูกไว้แล้วใช้ได้เหมือนเดิม (รวมเพิ่มเครื่องใหม่) โดยไม่ต้องเปิดลิงก์เชิญ', async () => {
    await assertSucceeds(updateDoc(doc(anon(), 'members/b3'), { uids: arrayUnion('NewDevice0123456789abcdefghi') }));
    await assertSucceeds(updateDoc(doc(anon(), 'members/b3'), { figure: 'f' }));
  });
  it('ก๊วนที่ไม่ได้เปิดใช้: ผูกชื่อได้เหมือนเดิม', async () => {
    await assertSucceeds(bind(stranger(), 'anon2', 'mN'));
    await testEnv.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'groups/gB'), { inviteOnly: false }));
    await assertSucceeds(bind(stranger(), 'anon2'));
  });
  it('ก๊วนแรก (ตั้งค่าที่ config/app) เปิดใช้ได้เหมือนกัน และลิงก์ของก๊วนอื่นใช้แทนไม่ได้', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'config/app'), { inviteOnly: true });
      await setDoc(doc(ctx.firestore(), 'joinCodes/main'), { code: CODE2, at: PAST });
    });
    await join(stranger(), 'anon2');
    await assertFails(bind(stranger(), 'anon2', 'mN'));
    await assertSucceeds(join(stranger(), 'anon2', 'main', { code: CODE2 }));
    await assertSucceeds(bind(stranger(), 'anon2', 'mN'));
  });
  it('เปิดใช้แต่ไม่มีรหัส → ผูกไม่ได้ (ไม่เปิดให้ทุกคน)', async () => {
    await join(stranger(), 'anon2');
    await testEnv.withSecurityRulesDisabled((ctx) => deleteDoc(doc(ctx.firestore(), 'joinCodes/gB')));
    await assertFails(bind(stranger(), 'anon2'));
  });
  it('แอดมินของก๊วนผูกชื่อตัวเองได้โดยไม่ต้องมีลิงก์', async () => {
    await assertSucceeds(bind(coB(), 'coB'));
  });
});

describe('โปรไฟล์เดียวใช้ทุกก๊วน (2027-01-01)', () => {
  const LINE = 'e'.repeat(64);
  const JPG = 'data:image/jpeg;base64,AAAA';
  const coAB = () => testEnv.authenticatedContext('coAB').firestore();
  const groupsN = Array.from({ length: 8 }, (_, i) => `g${i}`);
  const info = () => ({ photo: JPG, bio: 'ตบหนัก', hand: 'right', spot: 'back', updatedAt: serverTimestamp() });
  before(() => testEnv.withSecurityRulesDisabled(async (ctx) => {
    for (const g of groupsN) await setDoc(doc(ctx.firestore(), `groups/${g}`), { groupName: g });
  }));
  beforeEach(() => testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'admins/coAB'), { name: 'Co', role: 'coadmin', groups: ['g0', 'g1'] });
    for (const g of groupsN) await setDoc(doc(db, `members/me-${g}`), { groupId: g, name: 'ผู้เล่น4', level: 2, active: true, createdAt: PAST, lineKey: LINE, uids: ['anon1'] });
    await setDoc(doc(db, 'members/free'), { groupId: 'g1', name: 'ผู้เล่น4', level: 1, active: true, createdAt: PAST });
  }));

  it('บันทึกโปรไฟล์ + รูปใหญ่ 8 ก๊วนใน batch เดียวได้ (ไม่ชนเพดานจำนวนครั้งที่กฎอ่าน)', async () => {
    const db = anon(), b = writeBatch(db);
    for (const g of groupsN) {
      b.update(doc(db, `members/me-${g}`), { profile: info() });
      b.set(doc(db, `memberPhotos/me-${g}`), { data: JPG, updatedAt: serverTimestamp() });
    }
    await assertSucceeds(b.commit());
  });
  it('มีก๊วนเดียวที่เครื่องนี้ใช้ชื่อไม่ได้ปนมา = ไม่เปลี่ยนเลยทุกก๊วน', async () => {
    await testEnv.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'members/me-g1'), { uids: ['other'] }));
    const db = anon(), b = writeBatch(db);
    for (const g of ['g0', 'g1']) b.update(doc(db, `members/me-${g}`), { profile: info() });
    await assertFails(b.commit());
  });
  it('แอดมินเพิ่มคนจากก๊วนอื่น 20 คนพร้อมกัน พร้อมโปรไฟล์ LINE และเครื่อง', async () => {
    const db = coAB(), b = writeBatch(db);
    for (let i = 0; i < 20; i++) {
      b.set(doc(db, `members/new${i}`), {
        groupId: 'g1', name: `ผู้เล่น${i + 20}`, level: 2, active: true, createdAt: serverTimestamp(),
        lineKey: LINE, uids: ['anon1'], profile: { ...info(), updatedAt: PAST }, figure: 'f',
      });
    }
    await assertSucceeds(b.commit());
  });
  it('แอดมินเพิ่มเข้าก๊วนที่ไม่ได้ดูแลไม่ได้', async () => {
    await assertFails(setDoc(doc(coAB(), 'members/newX'), { groupId: 'g5', name: 'ผู้เล่น30', level: 2, active: true, createdAt: serverTimestamp() }));
  });
  it('แอดมินแก้ชื่อ / เลิกผูก / ล้างโปรไฟล์ หลายก๊วนที่ดูแลใน batch เดียว', async () => {
    const db = coAB(), b = writeBatch(db);
    for (const g of ['g0', 'g1']) {
      b.update(doc(db, `members/me-${g}`), { name: 'ผู้เล่น44', lineKey: deleteField(), uids: deleteField(), profile: deleteField() });
      b.delete(doc(db, `memberPhotos/me-${g}`));
    }
    await assertSucceeds(b.commit());
  });
  it('ผูกชื่อที่แอดมินใส่ไว้ → คัดลอกโปรไฟล์ รูป ตัวในสนาม แล้วเพิ่มเครื่องเดิมทีละเครื่อง', async () => {
    const db = anon(), ref = doc(db, 'members/free');
    await assertSucceeds(updateDoc(ref, { lineKey: LINE, uids: ['anon1'] }));
    const b = writeBatch(db);
    b.update(ref, { profile: info() });
    b.set(doc(db, 'memberPhotos/free'), { data: JPG, updatedAt: serverTimestamp() });
    await assertSucceeds(b.commit());
    await assertSucceeds(updateDoc(ref, { figure: 'f' }));
    for (const u of ['PhoneAAAAAAAAAA', 'PhoneBBBBBBBBBB']) await assertSucceeds(updateDoc(ref, { uids: arrayUnion(u) }));
  });
});

describe('เข้าร่วมก๊วนเองผ่านลิงก์เชิญ (2027-01-01)', () => {
  const LINE = 'c'.repeat(64), LINE2 = 'd'.repeat(64);
  const CODE = 'AbCdEfGh01234567', CODE2 = 'ZyXwVuTs76543210';
  const JPG = 'data:image/jpeg;base64,AAAA';
  const PROF = { photo: JPG, bio: 'ตบหนัก', hand: 'right', spot: 'back', updatedAt: PAST };
  const ME = { name: 'ผู้เล่น4', level: 2, active: true, lineKey: LINE, uids: ['anon1', 'PhoneAAAAAAAAAA'], profile: PROF, figure: 'f', voiceSay: 'เพลเยอร์สี่' };
  const coB = () => testEnv.authenticatedContext('coB').firestore();
  const raw = (fn) => testEnv.withSecurityRulesDisabled((ctx) => fn(ctx.firestore()));
  const open = (db, uid, gid = 'gB', code = CODE) => setDoc(doc(db, `joins/${gid}_${uid}`), { gid, code, at: serverTimestamp() });
  const lock = (gid, mid, over = {}) => ({ gid, line: LINE, mid, at: serverTimestamp(), ...over });
  /** batch ที่แอปส่ง: ชื่อใหม่ + ตัวล็อก 1 ใบต่อ LINE ต่อก๊วน */
  function join(db, { gid = 'gB', mid = 'new1', over = {}, drop = [], lockOver = {}, lockId = `${gid}_${LINE}`, noLock = false } = {}) {
    const data = { ...ME, groupId: gid, createdAt: serverTimestamp(), joinedFrom: 'src', ...over };
    for (const k of drop) delete data[k];
    const b = writeBatch(db);
    b.set(doc(db, `members/${mid}`), data);
    if (!noLock) b.set(doc(db, `joinLocks/${lockId}`), lock(gid, mid, lockOver));
    return b.commit();
  }
  beforeEach(() => raw(async (db) => {
    await setDoc(doc(db, 'groups/gA'), { groupName: 'A' });
    await setDoc(doc(db, 'groups/gB'), { groupName: 'B', inviteOnly: true });
    await setDoc(doc(db, 'joinCodes/gB'), { code: CODE, at: PAST });
    await setDoc(doc(db, 'joinCodes/gA'), { code: CODE, at: PAST });
    await setDoc(doc(db, 'admins/coB'), { name: 'Co B', role: 'coadmin', groups: ['gB'] });
    await setDoc(doc(db, 'members/src'), { ...ME, groupId: 'gA', createdAt: PAST });
    await setDoc(doc(db, 'joins/gB_anon1'), { gid: 'gB', code: CODE, at: PAST });
  }));

  it('มีโปรไฟล์ในก๊วนอื่น + เปิดลิงก์เชิญแล้ว → เข้าได้ และแก้โปรไฟล์ 2 ก๊วนพร้อมกันต่อได้', async () => {
    await assertSucceeds(join(anon()));
    const db = anon(), b = writeBatch(db);
    for (const id of ['src', 'new1']) b.update(doc(db, `members/${id}`), { profile: { ...PROF, bio: 'ใหม่', updatedAt: serverTimestamp() } });
    await assertSucceeds(b.commit());
  });
  it('โปรไฟล์ว่าง ไม่มีตัวในสนาม ไม่มีคำอ่าน ก็เข้าได้', async () => {
    await raw((db) => updateDoc(doc(db, 'members/src'), { profile: deleteField(), figure: deleteField(), voiceSay: deleteField() }));
    await assertSucceeds(join(anon(), { drop: ['profile', 'figure', 'voiceSay'] }));
  });
  it('เข้าก๊วนแรก (ตั้งค่าที่ config/app) ได้เหมือนกัน', async () => {
    await raw(async (db) => {
      await updateDoc(doc(db, 'config/app'), { inviteOnly: true });
      await setDoc(doc(db, 'joinCodes/main'), { code: CODE2, at: PAST });
    });
    await assertFails(join(anon(), { gid: 'main' }));
    await open(anon(), 'anon1', 'main', CODE2);
    await assertSucceeds(join(anon(), { gid: 'main' }));
  });
  it('ต้องเปิดลิงก์เชิญอันล่าสุดของก๊วนนั้น', async () => {
    await raw((db) => setDoc(doc(db, 'joinCodes/gB'), { code: CODE2, at: PAST }));
    await assertFails(join(anon()));
    await open(anon(), 'anon1', 'gB', CODE2);
    await assertSucceeds(join(anon()));
  });
  it('เครื่องที่ไม่เคยเปิดลิงก์เชิญ / ไม่ได้เข้าระบบ เข้าไม่ได้', async () => {
    await raw((db) => deleteDoc(doc(db, 'joins/gB_anon1')));
    await assertFails(join(anon()));
    await assertFails(join(noAuth()));
  });
  it('ก๊วนที่ปิดลิงก์เชิญ หรือไม่มีก๊วนนี้: เข้าเองไม่ได้ แม้เคยผ่านลิงก์มาแล้ว', async () => {
    await raw(async (db) => {
      await updateDoc(doc(db, 'groups/gB'), { inviteOnly: false });
      await setDoc(doc(db, 'groups/gC'), { groupName: 'C' });
    });
    for (const gid of ['gB', 'gC', 'nope', 'main']) await assertFails(join(anon(), { gid }));
  });
  it('ต้องเป็นเครื่องที่ใช้ชื่อเดิมได้ และชื่อเดิมยังใช้งานอยู่ ผูก LINE แล้ว อยู่คนละก๊วน', async () => {
    await open(stranger(), 'anon2');
    await assertFails(join(stranger()));
    await assertFails(join(stranger(), { over: { uids: ['anon2'] } }));
    for (const change of [{ uids: ['other1234567'] }, { active: false }, { lineKey: deleteField() }, { groupId: 'gB' }]) {
      await raw((db) => setDoc(doc(db, 'members/src'), { ...ME, groupId: 'gA', createdAt: PAST }));
      await raw((db) => updateDoc(doc(db, 'members/src'), change));
      await assertFails(join(anon()));
    }
    await assertFails(join(anon(), { over: { joinedFrom: 'nobody' } }));
    await assertFails(join(anon(), { drop: ['joinedFrom'] }));
  });
  it('ข้อมูลต้องตรงกับชื่อเดิมทุกอย่าง แก้เองตอนเข้าไม่ได้', async () => {
    const wrong = [{ name: 'ผู้เล่น5' }, { level: 3 }, { lineKey: LINE2 }, { uids: ['anon1'] }, { uids: ['anon1', 'PhoneAAAAAAAAAA', 'other1234567'] },
      { profile: { ...PROF, bio: 'ปลอม' } }, { figure: 'm' }, { voiceSay: 'อื่น' }, { voiceSkip: true }, { active: false }, { createdAt: PAST }, { extra: 1 }, { removed: true }];
    for (const over of wrong) await assertFails(join(anon(), { over }));
    for (const k of ['name', 'level', 'lineKey', 'uids', 'profile', 'figure', 'voiceSay', 'active', 'createdAt', 'groupId']) await assertFails(join(anon(), { drop: [k] }));
    await assertSucceeds(join(anon()));
  });
  it('เข้าได้ก๊วนละ 1 ชื่อ: กดซ้ำ ใช้รหัสเดิม หรือชื่อถูกลบไปแล้ว ก็เข้าอีกไม่ได้', async () => {
    await join(anon());
    await assertFails(join(anon(), { mid: 'new2' }));
    await assertFails(join(anon()));
    await raw((db) => deleteDoc(doc(db, 'members/new1')));
    await assertFails(join(anon()));
    await assertFails(join(anon(), { noLock: true }));
  });
  it('กดพร้อมกัน 2 เครื่อง ได้ชื่อเดียว', async () => {
    const phone = testEnv.authenticatedContext('PhoneAAAAAAAAAA', { firebase: { sign_in_provider: 'anonymous' } }).firestore();
    await open(phone, 'PhoneAAAAAAAAAA');
    const done = await Promise.allSettled([join(anon(), { mid: 'new1' }), join(phone, { mid: 'new2' })]);
    assert.equal(done.filter((r) => r.status === 'fulfilled').length, 1);
  });
  it('ตัวล็อกต้องมากับชื่อใหม่ในครั้งเดียว และตรงกัน', async () => {
    await assertFails(join(anon(), { noLock: true }));
    await assertFails(setDoc(doc(anon(), `joinLocks/gB_${LINE}`), lock('gB', 'src')));
    await assertFails(setDoc(doc(anon(), `joinLocks/gB_${LINE}`), lock('gB', 'nobody')));
    for (const lockOver of [{ mid: 'src' }, { gid: 'gA' }, { line: LINE2 }, { at: PAST }, { x: 1 }]) await assertFails(join(anon(), { lockOver }));
    await assertFails(join(anon(), { lockId: `gB_${LINE2}` }));
    await assertFails(join(anon(), { lockId: `gB_${LINE2}`, lockOver: { line: LINE2 } }));
    await assertFails(join(anon(), { lockId: `gA_${LINE}`, lockOver: { gid: 'gA' } }));
  });
  it('แอดมินล็อกไว้ (ปิดใช้งาน / ลบข้อมูล) → เข้าร่วมเองซ้ำไม่ได้', async () => {
    await raw((db) => setDoc(doc(db, 'members/old'), { ...ME, groupId: 'gB', createdAt: PAST }));
    const db = coB(), b = writeBatch(db);
    b.update(doc(db, 'members/old'), { active: false });
    b.set(doc(db, `joinLocks/gB_${LINE}`), lock('gB', ''));
    await assertSucceeds(b.commit());
    await assertFails(join(anon()));
  });
  it('ลบข้อมูลคนที่เข้าร่วมเอง: แอดมินเขียนทับตัวล็อกได้ แล้วเข้าซ้ำไม่ได้', async () => {
    await join(anon());
    const db = coB(), b = writeBatch(db);
    b.update(doc(db, 'members/new1'), { name: 'อดีตสมาชิก1', active: false, removed: true, lineKey: deleteField(), uids: deleteField(), profile: deleteField(), figure: deleteField(), joinedFrom: deleteField() });
    b.set(doc(db, `joinLocks/gB_${LINE}`), lock('gB', ''));
    await assertSucceeds(b.commit());
    await assertFails(join(anon(), { mid: 'new2' }));
    await assertFails(join(anon()));
  });
  it('ตัวล็อก: สมาชิกอ่าน/แก้/ลบไม่ได้ แอดมินทำได้เฉพาะก๊วนตัวเอง', async () => {
    await join(anon());
    const ref = (db, gid = 'gB') => doc(db, `joinLocks/${gid}_${LINE}`);
    for (const db of [anon(), stranger(), noAuth(), coadmin()]) {
      await assertFails(getDoc(ref(db)));
      await assertFails(getDocs(query(collection(db, 'joinLocks'), where('gid', '==', 'gB'))));
      await assertFails(updateDoc(ref(db), { mid: '' }));
      await assertFails(deleteDoc(ref(db)));
    }
    await assertFails(setDoc(ref(coB(), 'gA'), lock('gA', '')));
    await assertFails(setDoc(ref(coB()), lock('gB', '', { x: 1 })));
    await assertFails(setDoc(ref(coB()), lock('gB', '', { line: 'สั้น' })));
    await assertSucceeds(getDocs(query(collection(coB(), 'joinLocks'), where('gid', '==', 'gB'))));
    await assertSucceeds(deleteDoc(ref(owner())));
  });
  it('เข้าแล้วแก้ระดับหรือที่มาเองไม่ได้ แอดมินของก๊วนทำได้', async () => {
    await join(anon());
    await assertFails(updateDoc(doc(anon(), 'members/new1'), { level: 3 }));
    await assertFails(updateDoc(doc(anon(), 'members/new1'), { joinedFrom: deleteField() }));
    await assertSucceeds(updateDoc(doc(coB(), 'members/new1'), { level: 3, joinedFrom: deleteField() }));
  });
});
