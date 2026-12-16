// แถวพับ "รีเซ็ตสถิติ" ในหน้าจัดการก๊วน — ตั้งวันเริ่มนับ (statsFrom) ไม่ลบเกม/รอบ, ยกเลิกได้
import { setDoc } from '../firebase.js';
import { h, render, toast, attempt, needNet } from '../dom.js';
import { askConfirm } from '../dialogs.js';
import { thaiDateYear } from '../line-text.js';
import { statsFromOf } from '../stats.js';
import { foldRow } from './page.js';

const todayBangkok = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());

/**
 * @param {() => object} ref คืน doc ref ของค่าตั้งก๊วน
 * @returns li ที่มี .sync(group) — เรียกเมื่อค่าตั้งก๊วนเปลี่ยน
 */
export function statsResetRow(ref) {
  const date = h('input', { type: 'date', required: true, value: todayBangkok() });
  const resetBtn = h('button', { class: 'btn', type: 'submit' }, 'รีเซ็ตสถิติ');
  const undoBtn = h('button', { class: 'btn secondary', type: 'button', onclick: () => save(null) }, 'กลับไปนับทั้งหมด');
  const now = h('p', { style: 'margin:0' });
  const undoEl = h('div');

  async function save(from) {
    if (needNet()) return;
    const yes = await askConfirm(from
      ? { title: `นับสถิติใหม่ตั้งแต่ ${thaiDateYear(from)}?`, body: 'มีผลกับทุกคนในก๊วน · เกมเก่าไม่ถูกลบ กลับไปนับทั้งหมดได้', ok: 'รีเซ็ตสถิติ' }
      : { title: 'กลับไปนับสถิติทั้งหมด?', body: 'รวมเกมก่อนวันที่รีเซ็ตด้วย', ok: 'นับทั้งหมด' });
    if (!yes || needNet()) return;
    resetBtn.disabled = undoBtn.disabled = true;
    await attempt(() => setDoc(ref(), { statsFrom: from }, { merge: true }), from ? 'รีเซ็ตสถิติแล้ว' : 'กลับไปนับทั้งหมดแล้ว');
    resetBtn.disabled = undoBtn.disabled = false;
  }

  const row = foldRow('refresh', 'รีเซ็ตสถิติ', 'นับทุกรอบอยู่', h('form', {
    class: 'stack',
    onsubmit: (e) => {
      e.preventDefault();
      if (!date.value) return toast('เลือกวันที่ก่อน', 'error');
      save(date.value);
    },
  },
    now,
    h('label', { class: 'field' }, h('span', {}, 'เริ่มนับตั้งแต่วันที่ (รวมรอบของวันนั้น)'), date),
    h('p', { class: 'muted small', style: 'margin:0' }, 'ไม่ลบเกมเก่า · ไม่กระทบคิว ยอดเงิน และสรุปประจำเดือน'),
    resetBtn, undoEl));

  row.sync = (group) => {
    const from = statsFromOf(group);
    const text = from ? `นับตั้งแต่ ${thaiDateYear(from)}` : 'นับทุกรอบอยู่';
    row.setText('รีเซ็ตสถิติ', text);
    now.textContent = `ตอนนี้: ${text}`;
    render(undoEl, from ? undoBtn : null);
  };
  return row;
}
