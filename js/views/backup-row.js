// แถวพับ "สำรองข้อมูล" ในหน้าจัดการก๊วน — อ่านทั้งก๊วนแล้วให้แอดมินเก็บเป็นไฟล์
import { setDoc, serverTimestamp } from '../firebase.js';
import { h, render, toast, attempt } from '../dom.js';
import { icon } from '../icons.js';
import { thaiDateYear } from '../line-text.js';
import { backupFileName, backupStatus } from '../backup.js';
import { makeBackup } from '../backup-data.js';
import { apple, inLine, saveFile } from '../save-image.js';
import { todayBangkok } from './repeat.js';
import { foldRow } from './page.js';

const dayOf = (ms) => thaiDateYear(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(ms));

/** @returns li ที่มี .sync(group) — เรียกเมื่อค่าตั้งก๊วนเปลี่ยน */
export function backupRow(ref) {
  let group = null;
  const btn = h('button', { class: 'btn', type: 'button', onclick: start }, [icon('import'), 'ดาวน์โหลดไฟล์สำรอง']);
  const out = h('div', { class: 'stack', role: 'status' });
  const label = (...x) => render(btn, ...x);

  async function start() {
    btn.disabled = true;
    render(out);
    label('กำลังเก็บ…');
    let made = null;
    const ok = await attempt(async () => {
      made = await makeBackup(group, (i, total) => label(`กำลังเก็บ ${i}/${total} รอบ…`));
    });
    btn.disabled = false;
    label(icon('import'), 'ดาวน์โหลดไฟล์สำรอง');
    if (!ok) return;
    const file = new File([made.text], backupFileName(group.groupName, todayBangkok()), { type: 'application/json' });
    const done = h('p', { style: 'margin:0' }, `ไฟล์พร้อมแล้ว: ${made.rounds} รอบ · สมาชิก ${made.members} คน`);
    const save = async () => {
      if (!await saveFile(file)) return;   // ปิดหน้าต่างแชร์โดยไม่บันทึก
      toast('ออกไฟล์สำรองแล้ว');
      btn.hidden = false;
      render(out, done);
      await attempt(() => setDoc(ref(), { lastBackupAt: serverTimestamp() }, { merge: true }));
    };
    if (!apple()) return save();
    // iPhone/iPad เปิดหน้าต่างบันทึกได้เฉพาะตอนแตะ จึงต้องแตะอีกครั้งหลังเก็บข้อมูลเสร็จ
    btn.hidden = true;
    const saveBtn = h('button', { class: 'btn', type: 'button', onclick: save }, [icon('import'), 'บันทึกไฟล์']);
    render(out, done, saveBtn);
    saveBtn.focus({ preventScroll: true });
  }

  const row = foldRow('import', 'สำรองข้อมูล', null, h('div', { class: 'stack' },
    h('p', { class: 'muted small', style: 'margin:0' }, 'เก็บสมาชิก รอบ สกอร์ และยอดเงินของก๊วนเป็นไฟล์เดียว เผื่อลบพลาด'),
    inLine()
      ? h('p', { style: 'margin:0' }, 'แอป LINE บันทึกไฟล์ไม่ได้ — เปิดแอปนี้ใน Safari หรือ Chrome แล้วกดสำรองจากที่นั่น')
      : [btn, out],
    h('p', { class: 'muted small', style: 'margin:8px 0 0' }, 'ไฟล์มีชื่อสมาชิก เบอร์ PromptPay และยอดเงิน เก็บไว้กับแอดมินเท่านั้น')));
  row.sync = (g) => {
    group = g;
    row.setText('สำรองข้อมูล', backupStatus(g.lastBackupAt, Date.now(), dayOf));
  };
  return row;
}
