// admin: ปิดรอบ + คิดเงิน (spec ข้อ 7, Week 3 Q3–Q5)
//   เปิดอยู่  → กรอก ค่าคอร์ท / จำนวนลูก / ราคาลูก → ดูตัวอย่างยอด → ปิดรอบ (บันทึก perHead + status 'closed')
//              ปิดไม่ได้ถ้ายังมีเกมกำลังเล่น (Q3)
//   ปิดแล้ว   → แก้ยอดได้ (คำนวณ perHead ใหม่ คงสถานะจ่ายเดิม — Q4) / เปิดรอบอีกครั้ง
import { db, doc, updateDoc, collection, getDocs, query, orderBy, limit } from '../firebase.js';
import { h, render, toast, attempt } from '../dom.js';
import { computeBill, validateCost, costState, costHint, formatBaht } from '../cost.js';
import { icon } from '../icons.js';
import { groupIdOf, inGroup } from '../groups.js';
import { shuttleCount as counted, prefillShuttleCount } from '../shuttle.js';
import { roundTally } from '../tally.js';
import { askConfirm } from '../dialogs.js';

const field = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);
const numInput = (props) => h('input', { type: 'number', inputmode: 'decimal', min: 0, step: 'any', ...props });

/**
 * @param {string} sid
 * @param {() => {session, entries, games}} getData
 * @returns {{ el: HTMLElement, draw: () => void }}
 */
// opts.heading=false → ไม่วาดหัวข้อ h2 เอง (ผู้เรียกใส่หัวข้อแบบพับได้ให้)
export function closeSection(sid, getData, opts = {}) {
  const heading = (text) => (opts.heading === false ? null : h('h2', {}, text));
  const el = h('div');
  const courtFee = numInput({ placeholder: 'เช่น 600' });
  const shuttleCount = numInput({ inputmode: 'numeric', step: 1, placeholder: 'เช่น 10' });
  const shuttlePrice = numInput({ placeholder: 'เช่น 85' });
  const preview = h('div');
  let editing = false;   // ปิดแล้ว → กำลังแก้ยอด
  let filledFor = null;  // เติมค่าเริ่มต้นให้รอบไหนแล้ว (กันเขียนทับที่ admin พิมพ์)
  let busy = false;
  let touchedFor = null; // รอบที่ admin แตะช่อง "จำนวนลูก" เองแล้ว → หยุดเติมจากตัวนับ

  let tried = false;     // กดบันทึกทั้งที่ยังไม่ครบ → ช่องว่างขึ้นแดงจนกว่าจะพิมพ์ต่อ

  const inputs = { courtFee, shuttleCount, shuttlePrice };
  // ช่องที่พิมพ์ไม่เป็นตัวเลข เบราว์เซอร์คืนค่าว่าง → แยกจาก "ยังไม่ได้กรอก" (ระหว่างพิมพ์ เช่น "85." ยังไม่ถือว่าผิด)
  const read = (input) => (input.validity.badInput && (tried || document.activeElement !== input) ? 'ไม่ใช่ตัวเลข' : input.value);
  const form = () => ({ courtFee: read(courtFee), shuttleCount: read(shuttleCount), shuttlePrice: read(shuttlePrice) });
  const asNumbers = (f) => ({ courtFee: Number(f.courtFee), shuttleCount: Number(f.shuttleCount), shuttlePrice: Number(f.shuttlePrice) });
  for (const input of Object.values(inputs)) {
    input.addEventListener('input', () => { tried = false; drawPreview(); });
    input.addEventListener('blur', () => drawPreview());
  }
  shuttleCount.addEventListener('input', () => { touchedFor = filledFor; });

  // ค่าเริ่มต้น: รอบนี้ (ถ้าเคยกรอก) → ไม่งั้นราคาลูก/ค่าคอร์ทจากรอบล่าสุดที่ปิดแล้ว (Q5)
  async function fillDefaults(session) {
    if (filledFor === session.id) return;
    filledFor = session.id;
    if (session.courtFee != null) {
      courtFee.value = session.courtFee;
      shuttleCount.value = session.shuttleCount ?? '';
      shuttlePrice.value = session.shuttlePrice ?? '';
      return drawPreview();
    }
    try {
      const snap = await getDocs(query(collection(db, 'sessions'), orderBy('createdAt', 'desc'), limit(30)));
      // รอบล่าสุดที่ปิดแล้วของก๊วนเดียวกัน (ค่าคอร์ท/ราคาลูกแต่ละก๊วนต่างกันได้)
      const last = snap.docs.map((d) => d.data())
        .find((s) => inGroup(groupIdOf(session))(s) && s.status === 'closed' && s.shuttlePrice != null);
      if (last) {
        if (!courtFee.value) courtFee.value = last.courtFee ?? '';
        if (!shuttlePrice.value) shuttlePrice.value = last.shuttlePrice ?? '';
      }
    } catch { /* ไม่มีค่าเริ่มต้นก็กรอกเองได้ */ }
    drawPreview();
  }

  function drawPreview() {
    const { entries } = getData();
    const f = form();
    const { error, missing } = costState(f);
    const red = error ?? (tried ? validateCost(f) : null);
    if (red) return render(preview, h('p', { class: 'error small', role: 'alert', style: 'margin:0' }, red));
    // ยังกรอกไม่ครบ → บอกว่าเหลือช่องไหน (แดงเฉพาะกรอกผิดจริง หรือกดบันทึกทั้งที่ยังว่าง)
    if (missing.length) return render(preview, h('p', { class: 'muted small', style: 'margin:0' }, costHint(missing)));
    const b = computeBill(asNumbers(f), entries);
    render(preview, h('dl', { class: 'kv' },
      h('dt', {}, 'ยอดรวม'), h('dd', {}, `${formatBaht(b.total)} บาท`),
      h('dt', {}, 'คนที่ต้องจ่าย'), h('dd', {}, `${b.count} คน (check-in จริง)`),
      h('dt', {}, 'คนละ'), h('dd', {}, h('strong', {}, b.perHead == null ? '-' : `${formatBaht(b.perHead)} บาท`)),
      h('dt', {}, 'เงินเกิน'), h('dd', {}, b.surplus == null ? '-' : `${formatBaht(b.surplus)} บาท (จากการปัดขึ้น)`),
    ));
  }

  async function save({ close }) {
    const { entries, games } = getData();
    tried = true;
    const f = form();
    if (validateCost(f)) {
      drawPreview();
      return inputs[costState(f).field].focus();
    }
    tried = false;
    const playing = games.filter((g) => g.status === 'playing').length;
    if (close && playing) return toast(`ยังมี ${playing} เกมกำลังเล่น — จบหรือยกเลิกเกมก่อนปิดรอบ`, 'error');
    const b = computeBill(asNumbers(f), entries);
    if (!b.count) return toast('ยังไม่มีใคร check-in — ปิดรอบไม่ได้', 'error');
    const ask = close
      ? { title: `ปิดรอบ? คนละ ${formatBaht(b.perHead)} บาท`, body: `${b.count} คน · หลังปิด สมาชิกจะลงชื่อ/check-in/จบเกมไม่ได้`, ok: 'ปิดรอบ + คิดเงิน' }
      : { title: `บันทึกยอดใหม่: คนละ ${formatBaht(b.perHead)} บาท?`, body: 'สถานะจ่ายเดิมคงไว้', ok: 'บันทึกยอดใหม่' };
    if (!(await askConfirm(ask))) return;
    busy = true; draw();
    const ok = await attempt(() => updateDoc(doc(db, 'sessions', sid), {
      ...asNumbers(f),
      perHead: b.perHead,
      tally: roundTally(entries, games),   // ผลย่อของรอบ (ใช้คิดเหรียญ)
      ...(close ? { status: 'closed' } : {}),
    }), close ? 'ปิดรอบแล้ว' : 'บันทึกยอดใหม่แล้ว');
    busy = false;
    if (ok) editing = false;
    draw();
  }

  async function reopen() {
    if (!(await askConfirm({ title: 'เปิดรอบอีกครั้ง?', body: 'สมาชิกจะกลับมาลงชื่อ/check-in ได้ — ยอดเงินที่บันทึกไว้ยังอยู่', ok: 'เปิดรอบ' }))) return;
    busy = true; draw();
    await attempt(() => updateDoc(doc(db, 'sessions', sid), { status: 'open' }), 'เปิดรอบอีกครั้งแล้ว');
    busy = false; draw();
  }

  function formView(buttons) {
    return h('div', { class: 'stack' },
      field('ค่าคอร์ท (บาท)', courtFee),
      h('div', { class: 'grid-2' }, field('จำนวนลูก', shuttleCount), field('ราคาลูกละ (บาท)', shuttlePrice)),
      counted(getData().session) > 0
        ? h('p', { class: 'muted small', style: 'margin:-6px 0 0' }, `จากตัวนับ: ${counted(getData().session)} ลูก (แก้ได้)`)
        : null,
      preview,
      h('div', { class: 'row' }, buttons),
    );
  }

  // ช่อง "จำนวนลูก": จนกว่า admin จะแตะช่องเอง → ตามยอดตัวนับลูกขนไก่ (อัปเดตสด)
  // (ค่าที่บันทึกไว้แล้วของรอบที่ปิด ไม่ถูกเปลี่ยน — prefill คงค่าที่ไม่ว่าง)
  let autoValue = null;
  function syncShuttleCount(session) {
    if (touchedFor === session.id || document.activeElement === shuttleCount) return;
    const mine = shuttleCount.value === autoValue ? '' : shuttleCount.value;
    const next = prefillShuttleCount(mine, session);
    if (next !== shuttleCount.value) {
      shuttleCount.value = next;
      autoValue = next;
      drawPreview();
    }
  }

  function draw() {
    // ข้อมูล realtime มา → วาดใหม่ แต่คืน focus ให้ช่องที่กำลังพิมพ์
    const focused = [courtFee, shuttleCount, shuttlePrice].includes(document.activeElement) ? document.activeElement : null;
    drawInner();
    if (focused?.isConnected) focused.focus();
  }

  function drawInner() {
    const { session, games } = getData();
    if (!session) return render(el);
    fillDefaults(session);
    syncShuttleCount(session);
    const btn = (label, onclick, cls = 'btn') => h('button', { class: cls, type: 'button', disabled: busy, onclick }, label);

    if (session.status === 'open') {
      const playing = games.filter((g) => g.status === 'playing').length;
      render(el, heading('ปิดรอบ + คิดเงิน'), h('div', { class: 'card stack' },
        playing ? h('p', { class: 'error', style: 'margin:0' }, `ยังมี ${playing} เกมกำลังเล่น — จบเกมก่อนปิดรอบ`) : null,
        formView([h('button', { class: 'btn', type: 'button', disabled: busy || playing > 0, onclick: () => save({ close: true }) },
          [icon('lock'), 'ปิดรอบ + คิดเงิน'])]),
      ));
      return drawPreview();
    }

    // ปิดแล้ว
    render(el, heading('สรุปเงิน'), h('div', { class: 'card stack' },
      editing
        ? formView([
            btn('บันทึกยอดใหม่', () => save({ close: false })),
            btn('ยกเลิก', () => { editing = false; filledFor = null; draw(); }, 'btn secondary'),
          ])
        : h('div', { class: 'stack' },
            h('dl', { class: 'kv' },
              h('dt', {}, 'ค่าคอร์ท'), h('dd', {}, `${formatBaht(session.courtFee)} บาท`),
              h('dt', {}, 'ลูก'), h('dd', {}, `${formatBaht(session.shuttleCount)} × ${formatBaht(session.shuttlePrice)} บาท`),
              h('dt', {}, 'คนละ'), h('dd', {}, h('strong', {}, `${formatBaht(session.perHead)} บาท`))),
            h('div', { class: 'row' },
              btn([icon('edit'), 'แก้ยอด'], () => { editing = true; filledFor = null; draw(); }, 'btn small secondary'),
              btn('เปิดรอบอีกครั้ง', reopen, 'btn small secondary'))),
    ));
    if (editing) drawPreview();
  }

  return { el, draw };
}
