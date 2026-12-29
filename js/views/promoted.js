// กล่อง "ผู้เล่น13 ได้ที่แล้ว" หลังมีคนยกเลิกหรือเพิ่มจำนวนคน — คนที่กดเป็นคนส่งข้อความเข้า LINE (แอปแจ้งเตือนเองไม่ได้)
import { h } from '../dom.js';
import { openDialog } from '../dialogs.js';
import { formatPromoted } from '../line-text.js';
import { appLink } from '../invite-data.js';
import { groupIdOf } from '../groups.js';
import { shareLineButton } from './announce.js';

/**
 * @param {Array<{name:string}>} people จาก promoted() ใน roster.js — ไม่มีใคร = ไม่เปิดกล่อง
 * @param {string} why เช่น "เลื่อนจากสำรองมาแทนคุณ"
 */
export async function tellPromoted(people, session, why) {
  if (!people.length) return;
  const names = people.map((p) => p.name);
  const text = formatPromoted(names, session, appLink(`/s/${session.id}`, groupIdOf(session)));
  await openDialog((done, close) => h('div', { class: 'stack' },
    h('h2', { class: 'app-dialog-title' }, `${names.length > 3 ? `${names.length} คน` : `${names.join(', ')} `}ได้ที่แล้ว`),
    h('p', { class: 'app-dialog-body' }, `${why} ส่งข้อความบอกในกลุ่มไหม?`),
    h('p', { class: 'sent-text' }, text),
    h('div', { class: 'row app-dialog-actions' },
      shareLineButton(() => text, { class: 'btn', autofocus: true }, 'ส่งเข้า LINE', close),
      h('button', { class: 'btn secondary', type: 'button', onclick: close }, 'ไม่ต้อง'))));
}
