// ไฟล์สำรองข้อมูลก๊วน — จัดรูปและตรวจไฟล์ (pure: ไม่แตะ Firestore, ทดสอบใน Node ได้)
// ไฟล์ = { app, version, sum, data } — sum = SHA-256 ของ data ใช้จับไฟล์ที่ถูกแก้หรือโหลดไม่ครบ
// data = { createdAt, group, members: [...], rounds: [{ ...รอบ, entries: [...], games: [...] }] } (ทุก doc มี id)
import { toMillis } from './roster.js';
import { groupIdOf, inGroup } from './groups.js';
import { forgetEntries } from './member-remove.js';

export const BACKUP_VERSION = 1;
const APP = 'tobgan-backup';
const STALE_MS = 30 * 24 * 3600 * 1000;

// ผูกกับบัญชี/เครื่องของคน — ไม่ให้ออกไปกับไฟล์
const PRIVATE = new Set(['lineKey', 'uids', 'joinedFrom', 'createdBy', 'endedBy', 'shuttleLast', 'lastBackupAt']);

const isPlain = (v) => [Object.prototype, null].includes(Object.getPrototypeOf(v));

/** ค่าใน Firestore → JSON (เวลา = { $ts: [วินาที, นาโนวินาที] }); ชนิดที่ไม่รู้จัก = error ดีกว่าเก็บผิดเงียบ ๆ */
export function pack(v) {
  if (v === null || ['string', 'boolean'].includes(typeof v) || Number.isFinite(v)) return v;
  if (Array.isArray(v)) return v.map(pack);
  if (typeof v === 'object') {
    if (typeof v.toMillis === 'function') return { $ts: [v.seconds, v.nanoseconds] };
    if (isPlain(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pack(x)]));
  }
  throw new Error('มีข้อมูลชนิดที่สำรองไม่ได้');
}

/** กลับด้านของ pack — @param makeTime (seconds, nanoseconds) => Timestamp */
export function unpack(v, makeTime) {
  if (Array.isArray(v)) return v.map((x) => unpack(x, makeTime));
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v.$ts)) return makeTime(...v.$ts);
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unpack(x, makeTime)]));
}

const clean = (d) => pack(Object.fromEntries(Object.entries(d).filter(([k]) => !PRIVATE.has(k))));

async function sumOf(text) {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** @returns {Promise<string>} เนื้อไฟล์ */
export async function buildBackup({ group, members, rounds, now }) {
  const data = {
    createdAt: new Date(now).toISOString(),
    group: clean(group),
    members: members.map(clean),
    rounds: rounds.map(({ entries, games, ...session }) => ({
      ...clean(session), entries: entries.map(clean), games: games.map(clean),
    })),
  };
  return JSON.stringify({ app: APP, version: BACKUP_VERSION, sum: await sumOf(JSON.stringify(data)), data });
}

/** เปิดไฟล์ + ตรวจ → data; ใช้ไม่ได้ = throw พร้อมข้อความให้ผู้ใช้ */
export async function openBackup(text) {
  let file = null;
  try { file = JSON.parse(text); } catch { /* ไม่ใช่ JSON */ }
  if (file?.app !== APP) throw new Error('ไฟล์นี้ไม่ใช่ไฟล์สำรองของแอป');
  if (file.version !== BACKUP_VERSION) throw new Error('ไฟล์นี้มาจากแอปคนละรุ่น');
  if (!file.data || file.sum !== await sumOf(JSON.stringify(file.data))) throw new Error('ไฟล์ไม่ครบหรือถูกแก้');
  return file.data;
}

/** 'tobgan-ชื่อก๊วน-2026-12-22.json' (ตัดอักขระที่ใช้ในชื่อไฟล์ไม่ได้) */
export function backupFileName(groupName, ymd) {
  const name = String(groupName || '').replace(/[\\/:*?"<>|\s\u0000-\u001f]+/g, '-').replace(/^[-.]+|[-.]+$/g, '');
  return ['tobgan', name, ymd].filter(Boolean).join('-') + '.json';
}

/** บรรทัดรองของแถวสำรองข้อมูล */
export function backupStatus(lastBackupAt, now, formatDay) {
  const at = toMillis(lastBackupAt);
  if (!Number.isFinite(at)) return 'ยังไม่เคยสำรอง';
  return `ล่าสุด ${formatDay(at)}${now - at > STALE_MS ? ' · เกิน 30 วันแล้ว' : ''}`;
}

// ---- นำกลับ ----

const SETTINGS = ['promptpayPhone', 'payVia', 'seasons', 'statsFrom'];

const goodId = (d) => typeof d?.id === 'string' && d.id !== '' && !d.id.includes('/');

/**
 * หาของที่หายไป — เพิ่มเฉพาะรอบ/สมาชิกที่ไม่มีอยู่ทั้งอัน (ทุกก๊วน) ไม่แตะของที่มีอยู่
 * รอบที่มีเครื่องหมาย restoring = นำกลับค้างไว้กลางทาง → ทำต่อ
 * @param {object} data จาก openBackup
 * @param {{ group:object, members:Array, sessions:Array }} now ก๊วนปลายทาง + ของที่มีอยู่ของทุกก๊วน (สด)
 */
export function planRestore(data, { group, members, sessions }) {
  if (![data.members, data.rounds].every((l) => Array.isArray(l) && l.every(goodId))
    || !data.rounds.every((r) => [r.entries, r.games].every((l) => Array.isArray(l) && l.every(goodId)))) {
    throw new Error('ไฟล์ไม่ครบหรือถูกแก้');
  }
  const mine = inGroup(group.id);
  const has = new Set(members.map((m) => m.id));
  const done = new Set(sessions.filter((s) => !(s.restoring && mine(s))).map((s) => s.id));
  const newMembers = data.members.filter((m) => !has.has(m.id));
  const rounds = data.rounds.filter((r) => !done.has(r.id)).sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .map((r) => ({ ...r, entries: forgetEntries(r.entries, members) }));
  const names = new Set(members.filter(mine).map((m) => m.name));
  const foreign = data.group?.id !== group.id;
  return {
    foreign,
    members: newMembers,
    rounds,
    keptMembers: data.members.length - newMembers.length,
    keptRounds: data.rounds.length - rounds.length,
    sameNames: newMembers.map((m) => m.name).filter((n) => names.has(n)),
    // ก๊วนใหม่ที่ยังว่าง: เติมค่าตั้งที่ยังไม่ได้ใส่ (ซีซัน เบอร์รับเงิน ฯลฯ) — ก๊วนที่มีรอบอยู่แล้วไม่แตะ
    settings: foreign && rounds.length && !sessions.some((s) => mine(s) && !s.restoring)
      ? Object.fromEntries(Object.entries(data.group || {})
        .filter(([k]) => SETTINGS.includes(k) && (group[k] == null || group[k] === '')))
      : {},
  };
}

/** รอบในไฟล์ → สิ่งที่ต้องเขียน: เกมที่กำลังเล่นตอนสำรองไม่เอากลับ; winner แยกออกมาเขียนทีหลัง (rules ห้ามใส่ตอนสร้างเกม) */
export function roundWrites({ entries, games, id, restoring, ...session }, gid) {
  const done = games.filter((g) => g.status === 'done');
  return {
    session: toGroup(session, gid),
    entries: entries.map((e) => (e.currentGame ? { ...e, currentGame: null } : e)),
    games: done.map(({ winner, ...g }) => g),
    winners: done.filter((g) => g.winner != null).map((g) => ({ id: g.id, winner: g.winner })),
  };
}

/** ย้ายไปก๊วนปลายทาง (ข้อมูลเดิมของก๊วนแรกไม่มี groupId — คงไว้แบบเดิม) */
export const toGroup = (d, gid) => (groupIdOf(d) === gid ? d : { ...d, groupId: gid });

const some = (list, max = 8) => list.slice(0, max).join(', ') + (list.length > max ? ` และอีก ${list.length - max}` : '');

/** ข้อความในกล่องยืนยัน */
export function restoreSummary(plan, { from, savedOn, formatDay }) {
  return [
    `ไฟล์ของก๊วน ${from || '(ไม่มีชื่อ)'} · สำรองเมื่อ ${savedOn}`,
    plan.foreign ? 'ไฟล์นี้มาจากคนละก๊วน ข้อมูลจะเข้ามาอยู่ในก๊วนที่เปิดอยู่นี้' : null,
    '',
    'จะเพิ่มกลับ',
    plan.rounds.length ? `• ${plan.rounds.length} รอบ: ${some(plan.rounds.map((r) => formatDay(r.date)))}` : null,
    plan.members.length ? `• สมาชิก ${plan.members.length} คน: ${some(plan.members.map((m) => m.name))}` : null,
    Object.keys(plan.settings).length ? '• ค่าตั้งก๊วนที่ยังว่าง เช่น เบอร์ PromptPay และซีซัน' : null,
    plan.keptRounds || plan.keptMembers ? `มีอยู่แล้ว ไม่แตะ: ${plan.keptRounds} รอบ · สมาชิก ${plan.keptMembers} คน` : null,
    plan.sameNames.length ? `ชื่อซ้ำกับสมาชิกที่มีอยู่: ${some(plan.sameNames)} — จะมีชื่อนี้สองคน` : null,
  ].filter((x) => x != null).join('\n');
}
