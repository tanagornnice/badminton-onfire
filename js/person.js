// คนเดียวกันในหลายก๊วน (pure — ไม่มี Firebase import, ทดสอบใน Node ได้)
// สมาชิกยังเป็น 1 doc ต่อคนต่อก๊วน; คนเดียวกัน = ผูก LINE เดียวกัน (lineKey) → รูป/แนะนำตัว/ตัวในสนามต้องตรงกันทุก doc
// ระดับมือ สถิติ เหรียญ และยอดเงินแยกตามก๊วน (spec 2027-01-01-global-profile)
import { groupIdOf } from './groups.js';
import { hasFigure } from './figure.js';
import { isRemoved } from './member-remove.js';
import { toMillis } from './roster.js';

const live = (m) => m.active !== false && !isRemoved(m);
const FIELDS = ['photo', 'bio', 'hand', 'spot'];

/** ทุกชื่อของคนนี้ — ยังไม่ผูก LINE = รู้จักแค่ชื่อนี้ */
export const personDocs = (members, m) => (m.lineKey
  ? members.filter((x) => x.lineKey === m.lineKey && !isRemoved(x)) : members.filter((x) => x.id === m.id));

/**
 * ก๊วนที่คนนี้อยู่ เรียงตามรายชื่อก๊วน (ชื่อที่ปิดใช้งานไม่นับ ยกเว้น mid ที่เปิดดูอยู่)
 * @returns {Array<{gid:string, name:string, member:object}>}
 */
export const groupsOfPerson = (docs, groups, mid) => groups.map((g) => {
  const here = docs.filter((d) => groupIdOf(d) === g.id && (live(d) || d.id === mid));
  return { gid: g.id, name: g.groupName || 'ตบกัน', member: here.find((d) => d.id === mid) ?? here[0] };
}).filter((g) => g.member);

/**
 * แก้ของคนนี้แล้วต้องเขียนชื่อไหนบ้าง (ต้องตรงกับ canEditProfile ใน firestore.rules)
 * @returns {{targets:object[], skipped:Array<{gid:string, why:'device'|'off'}>}}
 */
export function savePlan(docs, member, uid) {
  const targets = [member];
  const skipped = [];
  for (const d of docs) {
    if (d.id === member.id) continue;
    if (live(d) && (d.uids ?? []).includes(uid)) targets.push(d);
    else skipped.push({ gid: groupIdOf(d), why: live(d) ? 'device' : 'off' });
  }
  return { targets, skipped };
}

const WHY = { device: 'เครื่องนี้ยังใช้ชื่อในก๊วนนั้นไม่ได้', off: 'ชื่อถูกปิดใช้งาน' };

/** ข้อความหลังบันทึก: กี่ก๊วน และก๊วนไหนยังไม่เปลี่ยน */
export function savedText(done, { targets, skipped }, titleOf) {
  const left = skipped.map(({ gid, why }) => `${titleOf(gid)} ยังไม่เปลี่ยน เพราะ${WHY[why]}`).join(', ');
  const count = targets.length > 1 ? `${left ? ' ' : 'ทั้ง '}${targets.length} ก๊วน` : '';
  return done + count + (left ? ` แต่${left}` : '');
}

export const isBlankProfile = (m) => !FIELDS.some((f) => m?.profile?.[f]);
export const sameProfile = (a, b) => FIELDS.every((f) => (a.profile?.[f] || '') === (b.profile?.[f] || ''));
/** ตั้งโปรไฟล์ไว้แล้ว ล่าสุดก่อน */
const filled = (docs) => docs.filter((d) => !isBlankProfile(d))
  .sort((a, b) => toMillis(b.profile.updatedAt) - toMillis(a.profile.updatedAt) || 0);

/**
 * ชื่อของคนเดียวกันที่เครื่องนี้แก้ได้ ไม่ตรงกันไหม (ตั้งไว้ก่อน v76 / แก้จากแอปเก่า)
 * ใช้อันที่เปิดดูอยู่เป็นหลัก ถ้าว่างอยู่ใช้ของก๊วนอื่นแทน — ของว่างต้องไม่ทับของจริง
 * @returns {{source:object, figure:string|null, targets:object[], figureOnly:boolean}|null}
 */
export function mismatch(docs, mid) {
  const mine = docs.find((d) => d.id === mid);
  if (!mine) return null;
  const main = (isBlankProfile(mine) && filled(docs)[0]) || mine;
  const donor = [main, mine, ...docs].find(hasFigure) ?? null;
  const figure = donor?.figure ?? null;
  const targets = docs.filter((d) => !sameProfile(main, d) || (figure && d.figure !== figure));
  if (!targets.length) return null;
  const onlyMine = main === mine && targets.every((d) => d === mine);   // ขาดแค่ตัวในสนามของที่นี่
  return { source: onlyMine ? donor : main, figure, targets, figureOnly: targets.every((d) => sameProfile(main, d)) };
}

/** ชื่อก๊วนในแถบเตือน: เกิน 2 ก๊วนบอกแค่จำนวน */
export const shortList = (titles) => (titles.length > 2 ? `อีก ${titles.length} ก๊วน` : titles.join(' และ'));

/**
 * ต้องทำอะไรกับรูปใหญ่ของแต่ละชื่อ: 'set' = รูปใหม่, 'copy' = คัดลอกจากต้นทาง, 'drop' = ลบ, null = ไม่ต้องแตะ
 * @param {{set:object}|{remove:true}|{keep:true}} photo
 */
export const photoWrites = (targets, source, photo) => targets.map((d) => {
  if (photo.set) return 'set';
  if (photo.remove) return 'drop';
  const thumb = source.profile?.photo || null;
  if ((d.profile?.photo || null) === thumb) return null;
  return thumb ? 'copy' : 'drop';
});

/** ชื่อของ LINE นี้ในก๊วนอื่น ที่ยังใช้งานอยู่ */
const elsewhere = (members, gid, lineKey) => members.filter((m) => m.lineKey === lineKey && live(m) && groupIdOf(m) !== gid);

/**
 * เข้าก๊วน gid ด้วย LINE ที่มีชื่อในก๊วนอื่นแล้ว
 * @returns {{source:object|null, figure:string|null, devices:string[], here:object|null}}
 *   source = โปรไฟล์ที่จะใช้ต่อ, devices = เครื่องอื่นที่อนุญาตไว้แล้ว, here = ชื่อเดียวกันในก๊วนนี้ที่ยังไม่มีใครผูก
 */
export function knownHere(members, gid, lineKey, uid) {
  const mine = elsewhere(members, gid, lineKey);
  const names = new Set(mine.map((m) => m.name.trim()));
  const trusted = mine.filter((m) => (m.uids ?? []).includes(uid)).flatMap((m) => m.uids);
  const source = filled(mine)[0] ?? mine[0] ?? null;
  return {
    source,
    figure: [source, ...mine].find((m) => m && hasFigure(m))?.figure ?? null,
    devices: [...new Set(trusted)].filter((u) => u !== uid),
    here: members.find((m) => groupIdOf(m) === gid && live(m) && !m.lineKey && names.has(m.name.trim())) ?? null,
  };
}

/** ข้อมูลของสมาชิกใหม่ในก๊วน gid (createdAt ใส่ตอนเขียน) — รูปใหญ่ไม่คัดลอก หน้าโปรไฟล์อ่านจากก๊วนเดิม */
export function copyMember(m, gid) {
  const keys = [...(m.lineKey ? ['lineKey', 'uids'] : []), 'profile', 'figure', 'voiceSay', 'voiceSkip'];
  return {
    groupId: gid, name: m.name.trim(), level: m.level, active: true,
    ...Object.fromEntries(keys.filter((k) => m[k] !== undefined).map((k) => [k, m[k]])),
  };
}

/** เข้าร่วมเอง: คัดลอกจากชื่อเดิม m + บอกที่มา (แอดมินเห็นป้าย "เข้าร่วมเอง" จนกว่าจะตรวจระดับ) */
export const joinDoc = (m, gid) => ({ ...copyMember(m, gid), name: m.name, joinedFrom: m.id });

/**
 * LINE นี้ยังไม่มีชื่อในก๊วน gid — เข้าได้ทางไหน (ต้องตรงกับ joinByLink ใน firestore.rules)
 *  - new    = ไม่มีโปรไฟล์ในก๊วนอื่น → เลือกชื่อที่แอดมินใส่ไว้
 *  - known  = แอดมินใส่ชื่อเดียวกันไว้แล้ว (here) → ถามว่าใช่ไหม
 *  - join   = เข้าร่วมเองได้ด้วยชื่อ source
 *  - taken  = ก๊วนนี้มีคนชื่อนี้อยู่แล้ว, closed = ก๊วนไม่ได้เปิดลิงก์เชิญ → แอดมินต้องเพิ่มให้
 *  - device = เครื่องนี้ยังใช้ชื่อ source ไม่ได้ → ขออนุญาตก่อน
 * @param {boolean} linkOn ก๊วนนี้เปิดใช้ลิงก์เชิญ
 */
export function joinStep(members, gid, lineKey, uid, linkOn) {
  const mine = elsewhere(members, gid, lineKey);
  if (!mine.length) return { kind: 'new' };
  const { here, source: known } = knownHere(members, gid, lineKey, uid);
  if (here) return { kind: 'known', here, source: known };
  const pick = (docs) => filled(docs)[0] ?? docs[0];
  const usable = pick(mine.filter((m) => m.uids?.includes(uid))) ?? pick(mine.filter((m) => !m.uids?.length));
  const source = usable ?? known;
  const taken = members.some((m) => groupIdOf(m) === gid && !isRemoved(m) && m.name.trim() === source.name.trim());
  return { kind: taken ? 'taken' : !linkOn ? 'closed' : usable ? 'join' : 'device', source };
}
