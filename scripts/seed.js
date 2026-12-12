// ใส่ข้อมูลทดสอบลง Firestore emulator (ห้ามใช้กับ project จริง — ใช้ได้กับ emulator เท่านั้น)
//   npm run seed              → config + สมาชิก 13 คน
//   npm run seed -- <UID>     → + ตั้ง UID นั้นเป็น owner (UID ดูได้จากหน้าแรกของแอปหลัง sign-in Google)
// ต้องเปิด emulator ไว้ก่อน (npm run emulators)
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';

const ownerUid = process.argv[2];

// ลำดับ 1–12 = ชื่อในข้อความตัวอย่าง (spec ข้อ 5.1 + ชื่อสมมติที่เติม), คนที่ 13 ไว้ทดสอบ waitlist
const MEMBERS = [
  ['รุ่ง', 2], ['มุก', 1], ['ต้น', 3], ['เอ', 2], ['บี', 1], ['ซี', 2], ['ดี', 3],
  ['มีนนี่', 1], ['อี', 2], ['เอฟ', 2], ['จี', 3], ['เพชรชมพู', 1], ['นก', 2],
];

const testEnv = await initializeTestEnvironment({
  projectId: 'demo-badminton',
  firestore: { host: '127.0.0.1', port: 8080 },
});

try {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'config/app'), {
      groupName: 'ทดสอบ',
      promptpayPhone: '0800000000',
      defaultCapacity: 12,
    }, { merge: true });

    for (const [i, [name, level]] of MEMBERS.entries()) {
      const id = `m${String(i + 1).padStart(2, '0')}`;
      await setDoc(doc(db, 'members', id), { name, level, active: true, createdAt: serverTimestamp() });
    }

    if (ownerUid) {
      await setDoc(doc(db, 'admins', ownerUid), { name: 'Owner (ทดสอบ)', role: 'owner' });
    }
  });
  console.log(`seed เสร็จ: config/app + สมาชิก ${MEMBERS.length} คน${ownerUid ? ` + owner ${ownerUid}` : ''}`);
} finally {
  await testEnv.cleanup();
}
