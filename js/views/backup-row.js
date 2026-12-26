// แถวพับ "สำรองข้อมูล" ในหน้าจัดการก๊วน — เก็บทั้งก๊วนเป็นไฟล์ และนำของที่หายกลับจากไฟล์
import { setDoc, serverTimestamp } from '../firebase.js';
import { h, render, toast, attempt } from '../dom.js';
import { icon } from '../icons.js';
import { thaiDateYear } from '../line-text.js';
import { askConfirm } from '../dialogs.js';
import { backupFileName, backupStatus, openBackup, restoreSummary } from '../backup.js';
import { checkRestore, makeBackup, restoreBackup } from '../backup-data.js';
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

  // ---- นำกลับ ----
  const input = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => restore() });
  const restoreBtn = h('button', { class: 'btn secondary', type: 'button', onclick: () => input.click() }, 'นำข้อมูลกลับจากไฟล์');
  const said = h('div', { role: 'status' });
  const say = (text) => render(said, h('p', { style: 'margin:0' }, text));

  async function restore() {
    const file = input.files[0];
    input.value = '';   // เลือกไฟล์เดิมซ้ำได้
    if (!file) return;
    const busy = (on, text = 'นำข้อมูลกลับจากไฟล์') => { btn.disabled = restoreBtn.disabled = on; restoreBtn.textContent = text; };
    render(said);
    busy(true, 'กำลังตรวจไฟล์…');
    let data = null, plan = null;
    if (!await attempt(async () => { data = await openBackup(await file.text()); plan = await checkRestore(data, group); })) return busy(false);
    busy(false);
    if (!plan.rounds.length && !plan.members.length) return say('ทุกอย่างในไฟล์ยังอยู่ครบ ไม่มีอะไรต้องนำกลับ');
    if (!await askConfirm({
      title: 'นำข้อมูลกลับ?', ok: 'นำกลับ',
      body: restoreSummary(plan, { from: data.group?.groupName, savedOn: dayOf(Date.parse(data.createdAt)), formatDay: thaiDateYear }),
    })) return;
    busy(true, 'กำลังนำกลับ…');
    let n = null;
    const ok = await attempt(async () => {
      n = await restoreBackup(data, group, ref(), (i, total) => { restoreBtn.textContent = `กำลังนำกลับ ${i}/${total} รอบ…`; });
    });
    busy(false);
    say(ok
      ? `นำกลับแล้ว ${n.rounds} รอบ · สมาชิก ${n.members} คน${n.members ? ' — คนที่นำกลับต้องเข้าสู่ระบบ LINE ใหม่ 1 ครั้ง' : ''}`
      : 'ยังนำกลับไม่ครบ — เลือกไฟล์เดิมอีกครั้งเพื่อทำต่อ');
  }

  const row = foldRow('import', 'สำรองข้อมูล', null, h('div', { class: 'stack' },
    h('p', { class: 'muted small', style: 'margin:0' }, 'เก็บสมาชิก รอบ สกอร์ และยอดเงินของก๊วนเป็นไฟล์เดียว เผื่อลบพลาด'),
    inLine()
      ? h('p', { style: 'margin:0' }, 'แอป LINE บันทึกไฟล์ไม่ได้ — เปิดแอปนี้ใน Safari หรือ Chrome แล้วกดสำรองจากที่นั่น')
      : [btn, out],
    h('p', { class: 'muted small', style: 'margin:8px 0 0' }, 'ไฟล์มีชื่อสมาชิก เบอร์ PromptPay และยอดเงิน เก็บไว้กับแอดมินเท่านั้น'),
    inLine() ? null : [
      h('p', { class: 'muted small', style: 'margin:8px 0 0' }, 'ลบรอบหรือสมาชิกพลาด? เพิ่มเฉพาะที่หายไปกลับมา ของที่มีอยู่ไม่เปลี่ยน'),
      restoreBtn, input, said]));
  row.sync = (g) => {
    group = g;
    row.setText('สำรองข้อมูล', backupStatus(g.lastBackupAt, Date.now(), dayOf));
  };
  return row;
}
