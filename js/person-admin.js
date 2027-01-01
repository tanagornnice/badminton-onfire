// แอดมินที่ดูแลหลายก๊วน (pure — ทดสอบใน Node ได้): เพิ่มคนจากก๊วนอื่น + แก้ครั้งเดียวมีผลทุกก๊วนที่ดูแล
import { groupIdOf } from './groups.js';
import { isRemoved } from './member-remove.js';
import { byThaiName } from './names.js';
import { isBlankProfile, personDocs } from './person.js';
import { validateMemberName } from './validate.js';

const nameOf = (m) => m.name.trim();

/**
 * คนที่เพิ่มเข้าก๊วน gid ได้ — คนที่ผูก LINE เดียวกันหลายก๊วนรวมเป็นแถวเดียว
 * @param {string[]} groupIds ก๊วนที่แอดมินคนนี้ดูแล
 * @returns {{people:Array<object & {from:string[]}>, hidden:number}} hidden = อยู่ในก๊วนนี้แล้ว
 */
export function addablePeople(members, gid, groupIds) {
  const here = members.filter((m) => groupIdOf(m) === gid && !isRemoved(m));
  const names = new Set(here.map(nameOf));
  const lines = new Set(here.map((m) => m.lineKey).filter(Boolean));
  const people = new Map();
  for (const m of members) {
    const from = groupIdOf(m);
    if (from === gid || !groupIds.includes(from) || !m.active || isRemoved(m)) continue;
    const key = m.lineKey ?? m.id;
    const seen = people.get(key);
    const best = seen && (!isBlankProfile(seen) || isBlankProfile(m)) ? seen : m;
    people.set(key, { ...best, from: [...(seen?.from ?? []), from] });
  }
  const all = [...people.values()];
  const fresh = all.filter((m) => !names.has(nameOf(m)) && !lines.has(m.lineKey));
  return { people: fresh.sort(byThaiName), hidden: all.length - fresh.length };
}

/** เลือกคนชื่อเดียวกันไว้แล้ว (ชื่อในก๊วนห้ามซ้ำ) */
export const sameNamePicked = (picked, m) => picked.some((p) => p.id !== m.id && nameOf(p) === nameOf(m));

/** ข้อมูลของสมาชิกใหม่ในก๊วน gid (createdAt ใส่ตอนเขียน) — รูปใหญ่ไม่คัดลอก หน้าโปรไฟล์อ่านจากก๊วนเดิม */
export function copyMember(m, gid) {
  const keys = [...(m.lineKey ? ['lineKey', 'uids'] : []), 'profile', 'figure', 'voiceSay', 'voiceSkip'];
  return {
    groupId: gid, name: nameOf(m), level: m.level, active: true,
    ...Object.fromEntries(keys.filter((k) => m[k] !== undefined).map((k) => [k, m[k]])),
  };
}

/** ชื่อของคนนี้ทุกก๊วนที่แอดมินคนนี้ดูแล — ชื่อที่กดมาก่อน */
export const managedDocs = (members, m, canAdmin) => [m,
  ...personDocs(members, m).filter((d) => d.id !== m.id && canAdmin(groupIdOf(d)))];

/** แก้ชื่อทุกก๊วนใน docs ได้ไหม → ข้อความผิดพลาดแรก หรือ null */
export function renameError(members, docs, name, titleOf) {
  for (const d of docs) {
    const error = validateMemberName(name, members.filter((m) => groupIdOf(m) === groupIdOf(d)), d.id);
    if (error) return docs.length > 1 && error.startsWith('มีสมาชิกชื่อ') ? `${error}ใน${titleOf(groupIdOf(d))}` : error;
  }
  return null;
}

const listText = (docs, titleOf) => {
  const titles = [...new Set(docs.map((d) => titleOf(groupIdOf(d))))];
  return titles.length > 1 ? `${titles.slice(0, -1).join(', ')} และ${titles.at(-1)}` : titles.join('');
};

/** บอกว่ามีผลก๊วนไหนบ้าง (ก๊วนเดียว = ไม่ต้องบอก) */
export const scopeText = (docs, titleOf) => (docs.length > 1 ? `มีผลใน${listText(docs, titleOf)}` : '');

/** ลบข้อมูลในก๊วนนี้แล้ว คนนี้ยังเหลือข้อมูลที่ไหน */
export function leftIn(members, m, titleOf) {
  const rest = personDocs(members, m).filter((d) => d.id !== m.id);
  return rest.length ? `คนนี้ยังมีข้อมูลใน${listText(rest, titleOf)} ต้องลบที่ก๊วนนั้นด้วย` : '';
}
