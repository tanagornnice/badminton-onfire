// แถวพับ "เตรียมข้อมูลเหรียญ" ในหน้าจัดการก๊วน — หายไปเองเมื่อทำแล้ว (talliesReady ที่ค่าตั้งก๊วน)
import { setDoc } from '../firebase.js';
import { h, toast, attempt } from '../dom.js';
import { fillTallies } from '../tally-data.js';
import { foldRow } from './page.js';

/** @returns li ที่มี .sync(group) — เรียกเมื่อค่าตั้งก๊วนเปลี่ยน */
export function tallyRow(gid, ref) {
  const btn = h('button', { class: 'btn', type: 'button', onclick: start }, 'เตรียมข้อมูล');
  async function start() {
    btn.disabled = true;
    let n = 0;
    const ok = await attempt(async () => {
      n = await fillTallies(gid, (i, total) => { btn.textContent = `กำลังทำ ${i + 1}/${total} รอบ…`; });
      await setDoc(ref(), { talliesReady: true }, { merge: true });
    });
    btn.disabled = false;
    btn.textContent = ok ? 'เตรียมข้อมูล' : 'ทำต่อ';
    if (ok) toast(n ? `เตรียมข้อมูล ${n} รอบแล้ว` : 'ข้อมูลครบอยู่แล้ว');
  }
  const row = foldRow('refresh', 'เตรียมข้อมูลเหรียญ', 'ทำครั้งเดียว สำหรับรอบเก่า', h('div', { class: 'stack' },
    h('p', { class: 'muted small', style: 'margin:0' }, 'สรุปผลของรอบที่ปิดไปแล้ว เตรียมไว้คิดเหรียญของแต่ละคน · รอบใหม่ทำให้เองตอนปิดรอบ · ไม่แก้สกอร์หรือยอดเงิน'),
    btn));
  row.hidden = true;
  row.sync = (group) => { row.hidden = group.talliesReady === true; };
  return row;
}
