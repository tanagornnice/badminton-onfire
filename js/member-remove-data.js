// ลบข้อมูลสมาชิก: อ่านทุกรอบของก๊วนจาก server แล้วแก้ทีละชุด — ตัวสมาชิกแก้เป็นอย่างสุดท้าย หลุดกลางทางกดซ้ำแล้วทำต่อ
import {
  db, collection, doc, getDocFromServer, getDocsFromServer, query, where, updateDoc, writeBatch, deleteField,
} from './firebase.js';
import { groupIdOf, inGroup } from './groups.js';
import { lockJoin } from './join-data.js';
import { blockedText, removePlan } from './member-remove.js';

const READ_AT_ONCE = 10;
const WRITE_ROUNDS = 5;   // rules อ่าน doc รอบต่อรายชื่อ — batch หนึ่งอ่านได้รวมไม่เกิน 20 ครั้ง

/** ดูว่าต้องแก้อะไรบ้าง (ยังไม่เขียนอะไร) */
export async function checkRemove(member, members) {
  const sessions = (await getDocsFromServer(collection(db, 'sessions'))).docs
    .map((d) => ({ ...d.data(), id: d.id })).filter(inGroup(groupIdOf(member)));
  const rounds = [];
  for (let i = 0; i < sessions.length; i += READ_AT_ONCE) {
    rounds.push(...await Promise.all(sessions.slice(i, i + READ_AT_ONCE).map(async (session) => {
      const e = await getDocFromServer(doc(db, 'sessions', session.id, 'entries', member.id));
      return { session, entry: e.exists() ? { ...e.data(), id: e.id } : null };
    })));
  }
  return removePlan(member, members, rounds);
}

/** ลบจริง — ดูใหม่อีกครั้งก่อนเขียน (ระหว่างรอยืนยันอาจเพิ่งลงชื่อรอบใหม่) → ชื่อใหม่ */
export async function removeMember(member, members) {
  const memberRef = doc(db, 'members', member.id);
  const plan = await checkRemove(member, members);
  const blocked = blockedText(plan);
  if (blocked) throw new Error(blocked);
  if (member.active) await updateDoc(memberRef, { active: false });   // ระหว่างแก้รอบเก่า เจ้าตัวลงชื่อรอบใหม่ด้วยชื่อเดิมไม่ได้
  for (let i = 0; i < plan.writes.length; i += WRITE_ROUNDS) {
    const b = writeBatch(db);
    for (const w of plan.writes.slice(i, i + WRITE_ROUNDS)) {
      const session = doc(db, 'sessions', w.sid);
      if (w.entry) b.update(doc(session, 'entries', member.id), { name: plan.name, note: '' });
      if (w.shuttle) b.update(session, { 'shuttleLast.name': plan.name });
    }
    await b.commit();
  }
  const requests = await getDocsFromServer(query(collection(db, 'deviceRequests'), where('mid', '==', member.id)));
  const b = writeBatch(db);
  requests.docs.forEach((d) => b.delete(d.ref));
  b.delete(doc(db, 'memberPhotos', member.id));
  lockJoin(b, member);
  b.update(memberRef, {
    name: plan.name, active: false, removed: true,
    lineKey: deleteField(), uids: deleteField(), profile: deleteField(), figure: deleteField(), joinedFrom: deleteField(), voiceSay: deleteField(), voiceSkip: deleteField(),
  });
  await b.commit();
  return plan.name;
}
