// ปุ่ม "เปิดรอบซ้ำสัปดาห์ถัดไป" (หน้าจัดการก๊วน + หน้าจัดการรอบที่ปิดแล้ว)
import { h, toast, attempt, needNet } from '../dom.js';
import { getState } from '../state.js';
import { navigate } from '../router.js';
import { icon } from '../icons.js';
import { openDialog, askPick, askConfirm } from '../dialogs.js';
import { formatThaiDate, formatTime, courtCount } from '../line-text.js';
import { newCourts } from '../courts.js';
import { STYLES } from '../pairing.js';
import { nextWeek, repeatSources, repeatForm, sameRound } from '../repeat.js';
import { recentSessions, createSession } from '../session-create.js';

/** วันที่วันนี้ตามเวลาไทย (YYYY-MM-DD) */
export const todayBangkok = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());

// ค่าที่ส่งต่อให้ฟอร์มเปิดรอบใหม่ตอนกด "แก้ก่อน" — ใช้ครั้งเดียว
let draft = null;
export function takeDraft(gid) {
  const form = draft?.gid === gid ? draft.form : null;
  draft = null;
  return form;
}

const hours = (f) => `${formatTime(f.startTime)}–${formatTime(f.endTime)}`;

/** @returns {Promise<'open'|'edit'|undefined>} */
const askRepeat = (f) => openDialog((done, close) => h('form', { class: 'stack', onsubmit: (e) => { e.preventDefault(); done('open'); } },
  h('h2', { class: 'app-dialog-title' }, `เปิดรอบ ${formatThaiDate(f.date)}?`),
  h('p', { class: 'app-dialog-body' },
    `${hours(f)} · ${f.venue}\n${courtCount({ courts: newCourts(f.courts, f.courtNames) }).text} · ${f.capacity} คน · ${f.queueMode === 'teams' ? 'ทีมคงที่' : `หมุนรายคน${f.pairStyle ? ` จัดคู่แบบ${STYLES[f.pairStyle].name}` : ''}`}\nทุกคนต้องลงชื่อใหม่`),
  h('div', { class: 'row app-dialog-actions' },
    h('button', { class: 'btn', type: 'submit', autofocus: true }, 'เปิดรอบ'),
    h('button', { class: 'btn secondary', type: 'button', onclick: () => done('edit') }, 'แก้ก่อน'),
    h('button', { class: 'btn secondary', type: 'button', onclick: close }, 'ยกเลิก'))));

let busy = false;   // กดเบิ้ล = ได้รอบเดียว
/** @param {object|null} from  รอบต้นแบบ; null = เลือกจากรอบล่าสุดของก๊วน */
async function repeat(gid, from) {
  if (busy || needNet()) return;
  busy = true;
  try {
    let sessions = [];
    if (!(await attempt(async () => { sessions = await recentSessions(gid); }))) return;
    const today = todayBangkok();
    let source = from;
    if (!source) {
      const choices = repeatSources(sessions, today);
      if (!choices.length) return toast('ยังไม่มีรอบก่อนหน้าให้ซ้ำ — กดเปิดรอบใหม่', 'error');
      const id = choices.length === 1 ? choices[0].id : await askPick({
        title: 'ซ้ำรอบไหน?',
        options: choices.map((s) => ({ value: s.id, label: formatThaiDate(s.date), sub: `${hours(s)} · ${s.venue}` })),
      });
      source = choices.find((s) => s.id === id);
      if (!source) return;
    }
    const form = repeatForm(source, today);
    const existing = sameRound(sessions, form);
    if (existing) {
      const go = await askConfirm({ title: `รอบ ${formatThaiDate(form.date)} เปิดไว้แล้ว`, body: `${hours(existing)} · ${existing.venue}`, ok: 'ไปดูรอบ', cancel: 'ปิด' });
      return go ? navigate(`/admin/s/${existing.id}`) : undefined;
    }
    const answer = await askRepeat(form);
    if (answer === 'edit') {
      draft = { gid, form };
      return navigate(`/admin/g/${gid}/session/new`);
    }
    if (answer !== 'open') return;
    let ref = null;
    if (await attempt(async () => { ref = await createSession(gid, form, getState().user.uid); }, `เปิดรอบ ${formatThaiDate(form.date)} แล้ว`)) navigate(`/admin/s/${ref.id}`);
  } finally { busy = false; }
}

export const repeatButton = (gid, from = null) =>
  h('button', { class: 'btn block line', type: 'button', onclick: () => repeat(gid, from) }, [icon('calendar'), from ? `เปิดรอบซ้ำ ${formatThaiDate(nextWeek(from.date, todayBangkok()))}` : 'เปิดรอบซ้ำจากรอบก่อน']);
