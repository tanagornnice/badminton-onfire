// อ่านข้อมูลทั้งก๊วนเพื่อทำไฟล์สำรอง และเขียนของที่หายกลับจากไฟล์ — อ่านจาก server เท่านั้น (สำเนาในเครื่องอาจไม่ครบ); อ่านไม่ได้แม้แต่รอบเดียว = throw
import {
  db, collection, doc, getDocsFromServer, setDoc, writeBatch, deleteField, Timestamp,
} from './firebase.js';
import { inGroup } from './groups.js';
import { buildBackup, planRestore, roundWrites, toGroup, unpack } from './backup.js';
import { hasGames } from './tally.js';

const AT_ONCE = 5;   // อ่านพร้อมกันทีละกี่รอบ

const docsOf = async (...path) => (await getDocsFromServer(collection(db, ...path))).docs.map((d) => ({ ...d.data(), id: d.id }));

/**
 * @param {(done:number, total:number) => void} onStep
 * @returns {Promise<{text:string, members:number, rounds:number}>}
 */
export async function makeBackup(group, onStep) {
  const mine = inGroup(group.id);
  const [members, sessions] = await Promise.all([docsOf('members'), docsOf('sessions')])
    .then((lists) => lists.map((list) => list.filter(mine)));
  if (sessions.some((s) => s.restoring)) throw new Error('มีรอบที่นำกลับค้างอยู่ — นำข้อมูลกลับให้ครบก่อน');
  const rounds = [];
  for (let i = 0; i < sessions.length; i += AT_ONCE) {
    onStep(i, sessions.length);
    rounds.push(...await Promise.all(sessions.slice(i, i + AT_ONCE).map(async (s) => {
      const [entries, games] = await Promise.all([docsOf('sessions', s.id, 'entries'), docsOf('sessions', s.id, 'games')]);
      return { ...s, entries, games };
    })));
  }
  return { text: await buildBackup({ group, members, rounds, now: Date.now() }), members: members.length, rounds: rounds.length };
}

// ---- นำกลับ ----

const BATCH_LIMIT = 450;

async function commitAll(ops) {
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const b = writeBatch(db);
    ops.slice(i, i + BATCH_LIMIT).forEach((op) => op(b));
    await b.commit();
  }
}

/** เทียบไฟล์กับของที่มีอยู่ตอนนี้ (ยังไม่เขียนอะไร) */
export async function checkRestore(data, group) {
  const [members, sessions] = await Promise.all([docsOf('members'), docsOf('sessions')]);
  return planRestore(data, { group, members, sessions });
}

/**
 * เขียนของที่หายกลับ — เทียบใหม่อีกครั้งก่อนเขียน (ระหว่างรอยืนยันอาจมีคนเพิ่มกลับไปแล้ว)
 * แต่ละรอบ: ตัวรอบ + เครื่องหมาย restoring → รายชื่อและเกม → ผู้ชนะ + เอาเครื่องหมายออก; หลุดกลางทางกดใหม่แล้วทำต่อ
 * @param {object} groupRef doc ค่าตั้งก๊วน
 */
export async function restoreBackup(data, group, groupRef, onStep) {
  const plan = await checkRestore(data, group);
  const read = ({ id, ...d }) => unpack(d, (s, n) => new Timestamp(s, n));
  await commitAll(plan.members.map((m) => (b) => b.set(doc(db, 'members', m.id), read(toGroup(m, group.id)))));
  const settings = read(plan.settings);
  // รอบเก่าที่ยังไม่มีผลย่อ → ให้แถว "อัปเดตเหรียญและสถิติย้อนหลัง" กลับมา
  if (group.talliesReady && plan.rounds.some((r) => r.status === 'closed' && !hasGames(r))) settings.talliesReady = false;
  if (Object.keys(settings).length) await setDoc(groupRef, settings, { merge: true });
  for (const [i, r] of plan.rounds.entries()) {
    onStep(i, plan.rounds.length);
    const w = roundWrites(r, group.id);
    const ref = doc(db, 'sessions', r.id);
    const put = (c) => (d) => (b) => b.set(doc(ref, c, d.id), read(d));
    await setDoc(ref, { ...read(w.session), restoring: true });
    await commitAll([...w.entries.map(put('entries')), ...w.games.map(put('games'))]);
    await commitAll([
      ...w.winners.map((g) => (b) => b.update(doc(ref, 'games', g.id), { winner: g.winner })),
      (b) => b.update(ref, { restoring: deleteField() }),
    ]);
  }
  return { members: plan.members.length, rounds: plan.rounds.length };
}
