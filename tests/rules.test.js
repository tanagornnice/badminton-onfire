// Firestore Rules tests — รันผ่าน: npm run test:rules (เปิด emulator ให้อัตโนมัติ)
import { readFileSync } from 'node:fs';
import { describe, it, before, beforeEach, after } from 'node:test';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc,
  serverTimestamp, Timestamp,
} from 'firebase/firestore';

const PROJECT_ID = 'demo-badminton';
let testEnv;

const PAST = Timestamp.fromDate(new Date('2026-12-01T10:00:00Z'));
const EARLIER = Timestamp.fromDate(new Date('2026-11-01T10:00:00Z'));

// ---------- helpers ----------
const anon = () => testEnv.authenticatedContext('anon1', {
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
    await setDoc(doc(db, 'members/m1'), { name: 'รุ่ง', level: 2, active: true, createdAt: PAST });
    await setDoc(doc(db, 'members/m2'), { name: 'มุก', level: 1, active: true, createdAt: PAST });
    await setDoc(doc(db, 'members/m3'), { name: 'ปิดใช้', level: 3, active: false, createdAt: PAST });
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
    const game = (status) => ({
      court: 1, teamA: ['m1', 'm2'], teamB: ['m3', 'm4'], status,
      startedAt: PAST, endedAt: status === 'done' ? PAST : null, endedBy: status === 'done' ? 'owner1' : null,
    });
    await setDoc(doc(db, 'sessions/s1/games/g1'), game('playing'));
    await setDoc(doc(db, 'sessions/s1/games/g2'), game('done'));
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

describe('anon: games', () => {
  const g1 = 'sessions/s1/games/g1';
  const endGame = (by = 'anon1') => ({ status: 'done', endedAt: serverTimestamp(), endedBy: by });
  it('จบเกมที่ playing ได้', async () => {
    await assertSucceeds(updateDoc(doc(anon(), g1), endGame()));
  });
  it('จบเกมโดยอ้างว่าเป็นคนอื่น (endedBy ≠ uid) ไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), g1), endGame('owner1')));
  });
  it('จบเกมโดย endedAt ไม่ใช่เวลา server ไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), g1), { status: 'done', endedAt: PAST, endedBy: 'anon1' }));
  });
  it('แก้ teamA ไม่ได้ (แม้จะจบเกมพร้อมกัน)', async () => {
    await assertFails(updateDoc(doc(anon(), g1), { teamA: ['m1', 'm3'] }));
    await assertFails(updateDoc(doc(anon(), g1), { ...endGame(), teamA: ['m1', 'm3'] }));
  });
  it('จบเกมที่ done ซ้ำไม่ได้', async () => {
    await assertFails(updateDoc(doc(anon(), 'sessions/s1/games/g2'), endGame()));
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
