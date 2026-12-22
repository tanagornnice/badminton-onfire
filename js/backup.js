// ไฟล์สำรองข้อมูลก๊วน — จัดรูปและตรวจไฟล์ (pure: ไม่แตะ Firestore, ทดสอบใน Node ได้)
// ไฟล์ = { app, version, sum, data } — sum = SHA-256 ของ data ใช้จับไฟล์ที่ถูกแก้หรือโหลดไม่ครบ
// data = { createdAt, group, members: [...], rounds: [{ ...รอบ, entries: [...], games: [...] }] } (ทุก doc มี id)
import { toMillis } from './roster.js';

export const BACKUP_VERSION = 1;
const APP = 'tobgan-backup';
const STALE_MS = 30 * 24 * 3600 * 1000;

// ผูกกับบัญชี/เครื่องของคน — ไม่ให้ออกไปกับไฟล์
const PRIVATE = new Set(['lineKey', 'uids', 'createdBy', 'endedBy', 'shuttleLast', 'lastBackupAt']);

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
