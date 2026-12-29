// ลิงก์เชิญของก๊วน (ดู js/invite.js) — จำรหัสในเครื่อง + อ่านเขียน joinCodes/{ก๊วน} และ joins/{ก๊วน}_{uid}
// ก๊วนเปิดใช้ไหม = inviteOnly ในตั้งค่าก๊วน (ทุกคนเห็น), ตัวรหัสเห็นเฉพาะแอดมินของก๊วน
import { db, doc, getDoc, setDoc, writeBatch, onSnapshot, serverTimestamp } from './firebase.js';
import { getState } from './state.js';
import { canAdminGroup } from './groups.js';
import { inviteFrom, isCode, newCode, withInvite, withoutInvite } from './invite.js';

const key = (gid) => `badminton.invite.${gid}`;
const codeRef = (gid) => doc(db, 'joinCodes', gid);
const held = new Map();   // เผื่อเครื่องที่เก็บลงที่เก็บไม่ได้ (โหมดส่วนตัว)

/** รหัสที่เครื่องนี้มี (null = ไม่มี) */
export function savedCode(gid) {
  let code = held.get(gid);
  try { code ??= localStorage.getItem(key(gid)); } catch { /* โหมดส่วนตัว */ }
  return isCode(code) ? code : null;
}
function saveCode(gid, code) {
  held.set(gid, code);
  try { localStorage.setItem(key(gid), code); return true; } catch { return false; }
}
function dropCode(gid) {
  held.delete(gid);
  try { localStorage.removeItem(key(gid)); } catch { /* โหมดส่วนตัว */ }
}

/** เปิดจากลิงก์เชิญ → จำรหัส แล้วเอาออกจากแถบที่อยู่ (จำลงเครื่องไม่ได้ = ทิ้งไว้ ให้ยังอยู่หลังกลับจากหน้า LINE) */
export function takeInvite() {
  const inv = inviteFrom(location.search);
  if (inv && saveCode(inv.gid, inv.code)) history.replaceState(history.state, '', withoutInvite(location.href));
}

/** ลิงก์ของแอป (path เช่น /s/xxx) + รหัสเชิญ ถ้าก๊วนนี้เปิดใช้และเครื่องนี้มีรหัส */
export function appLink(path, gid) {
  const url = `${location.origin}${location.pathname}#${path}`;
  const code = getState().groups?.find((g) => g.id === gid)?.inviteOnly ? savedCode(gid) : null;
  return code ? withInvite(url, gid, code) : url;
}

const passed = new Map();   // ก๊วน → `${uid}.${code}` ที่ตรวจผ่านแล้ว (ไม่ต้องเขียนซ้ำทุกหน้า)

/** ตรวจรหัสของเครื่องนี้กับฐานข้อมูล; 'old' = ก๊วนเปลี่ยนรหัสแล้ว @returns {Promise<'ok'|'old'>} */
export async function checkInvite(gid, uid) {
  const code = savedCode(gid);
  const mine = `${uid}.${code}`;
  if (passed.get(gid) === mine) return 'ok';
  try {
    await setDoc(doc(db, 'joins', `${gid}_${uid}`), { gid, code, at: serverTimestamp() });
  } catch (err) {
    if (err.code !== 'permission-denied') throw err;
    if (savedCode(gid) === code) dropCode(gid);   // ไม่ส่งรหัสเก่าต่อให้คนอื่น
    return 'old';
  }
  passed.set(gid, mine);
  return 'ok';
}
/** ฐานข้อมูลไม่ให้ผูกทั้งที่เคยผ่าน → ครั้งหน้าตรวจใหม่ */
export const recheckInvite = (gid) => passed.delete(gid);

// ---- แอดมิน ----

let followed = null;
let stopFollow = null;
/** แอดมิน: ตามรหัสล่าสุดของก๊วนที่เปิดดูอยู่ → ประกาศที่ส่งจากเครื่องนี้มีรหัสเสมอ (เรียกทุกครั้งที่ state เปลี่ยน) */
export function followCode(s) {
  const group = s.groups?.find((g) => g.id === s.groupId);
  const next = group?.inviteOnly && canAdminGroup(s, group.id) ? `${s.user.uid}.${group.id}` : null;
  if (next === followed) return;
  followed = next;
  stopFollow?.(); stopFollow = null;
  if (next) {
    stopFollow = onSnapshot(codeRef(group.id), (snap) => { if (isCode(snap.data()?.code)) saveCode(group.id, snap.data().code); },
      (err) => console.warn('โหลดลิงก์เชิญไม่สำเร็จ:', err));
  }
}

/** เปิดใช้ (เคยมีรหัสแล้ว = ใช้รหัสเดิม ลิงก์ที่ส่งไปแล้วยังใช้ได้) */
export async function turnOnInvite(gid, groupRef) {
  const had = (await getDoc(codeRef(gid))).data()?.code;
  const code = isCode(had) ? had : newCode();
  const b = writeBatch(db);
  if (code !== had) b.set(codeRef(gid), { code, at: serverTimestamp() });
  b.set(groupRef, { inviteOnly: true }, { merge: true });
  await b.commit();
  saveCode(gid, code);
}
export const turnOffInvite = (groupRef) => setDoc(groupRef, { inviteOnly: false }, { merge: true });

/** ลิงก์เก่าใช้เลือกชื่อไม่ได้อีก */
export async function changeInvite(gid) {
  const code = newCode();
  await setDoc(codeRef(gid), { code, at: serverTimestamp() });
  saveCode(gid, code);
}
