// หน้ารอบสำหรับสมาชิก (#/s/:sid): เลือกชื่อ → ลงชื่อ + หมายเหตุ / ยกเลิก, เห็น confirmed vs waitlist แบบ realtime
import {
  db, collection, doc, setDoc, updateDoc, onSnapshot, serverTimestamp,
} from '../firebase.js';
import { afterSignIn } from '../state.js';
import { h, render, toast, attempt } from '../dom.js';
import { watchSession, watchEntries } from '../data.js';
import { splitRoster } from '../roster.js';
import { validateNote } from '../validate.js';
import { getMyMemberId, setMyMemberId } from '../me.js';
import { rosterView, sessionSummary } from './roster.js';
import { copyAnnouncementButton } from './announce.js';

const byThaiName = (a, b) => a.name.localeCompare(b.name, 'th');

export function sessionView(outlet, { sid }) {
  let session;           // undefined = กำลังโหลด, null = ไม่พบ
  let entries = [];
  let members = null;    // null = กำลังโหลด
  let myId = getMyMemberId();
  let picking = !myId;   // แสดงหน้าเลือกชื่อ
  let busy = false;

  const headerEl = h('div');
  const meEl = h('div');
  const rosterEl = h('div');
  render(outlet, headerEl, meEl, rosterEl);

  // ---------- เลือกชื่อ ----------
  const search = h('input', {
    type: 'search', placeholder: 'พิมพ์ค้นหาชื่อ…', autocomplete: 'off',
    oninput: () => drawMe(),
  });

  function choose(m) {
    if (!confirm(`คุณคือ "${m.name}" ใช่ไหม?`)) return;
    myId = m.id;
    setMyMemberId(m.id);
    picking = false;
    search.value = '';
    noteInput.value = '';   // ไม่ให้หมายเหตุของคนก่อนหน้าติดไปกับคนใหม่
    drawAll();
  }

  function pickerView() {
    if (members == null) return h('p', { class: 'muted' }, 'กำลังโหลดรายชื่อ…');
    const q = search.value.trim();
    const list = members.filter((m) => m.active && (!q || m.name.includes(q))).sort(byThaiName);
    return h('div', { class: 'card stack' },
      h('strong', {}, 'คุณคือใคร?'),
      h('p', { class: 'muted small', style: 'margin:0' }, 'เลือกชื่อตัวเองครั้งเดียว เครื่องนี้จะจำไว้'),
      search,
      list.length
        ? h('div', { class: 'name-grid' },
            list.map((m) => h('button', { class: 'btn secondary', type: 'button', onclick: () => choose(m) }, m.name)))
        : h('p', { class: 'muted' }, 'ไม่พบชื่อ — ถ้ายังไม่มีชื่อในก๊วน ให้แจ้ง admin'),
      myId ? h('button', { class: 'btn small secondary', type: 'button', onclick: () => { picking = false; drawAll(); } }, 'ยกเลิก') : null,
    );
  }

  // ---------- สถานะของฉัน ----------
  const noteInput = h('input', { type: 'text', maxlength: 30, placeholder: 'หมายเหตุ (ไม่บังคับ) เช่น 17.30' });

  async function run(fn, okMsg) {
    if (busy) return;
    busy = true;
    drawMe();
    const ok = await attempt(fn, okMsg);
    busy = false;
    drawMe();
    return ok;
  }

  function signUp(me, entry) {
    const error = validateNote(noteInput.value);
    if (error) return toast(error, 'error');
    const note = noteInput.value.trim();
    const ref = doc(db, 'sessions', sid, 'entries', me.id);
    run(() => (entry
      // เคยลงแล้วยกเลิก → ลงใหม่ต่อท้าย (rules บังคับ signedAt = เวลา server)
      ? updateDoc(ref, { status: 'signed', signedAt: serverTimestamp(), note })
      : setDoc(ref, {
          name: me.name, level: me.level, isGuest: false, status: 'signed', note,
          signedAt: serverTimestamp(), arrivedAt: null, gameOffset: 0, waitSince: null, paid: false,
        })), 'ลงชื่อแล้ว')
      .then((ok) => { if (ok) noteInput.value = ''; });
  }

  function cancel(me) {
    if (!confirm('ยกเลิกการลงชื่อ? (ถ้าลงใหม่จะไปต่อท้ายคิว)')) return;
    run(() => updateDoc(doc(db, 'sessions', sid, 'entries', me.id), { status: 'cancelled' }), 'ยกเลิกแล้ว');
  }

  function saveNote(me, entry) {
    const next = prompt('หมายเหตุ (≤ 30 ตัวอักษร)', entry.note || '');
    if (next == null) return;
    const error = validateNote(next);
    if (error) return toast(error, 'error');
    run(() => updateDoc(doc(db, 'sessions', sid, 'entries', me.id), { note: next.trim() }), 'บันทึกหมายเหตุแล้ว');
  }

  function myStatusView() {
    const me = members?.find((m) => m.id === myId);
    if (members == null) return h('p', { class: 'muted' }, 'กำลังโหลด…');
    const changeBtn = h('button', {
      class: 'btn small secondary', type: 'button', onclick: () => { picking = true; drawAll(); },
    }, 'ไม่ใช่ฉัน / เปลี่ยนชื่อ');

    if (!me || !me.active) {
      return h('div', { class: 'card stack' },
        h('p', { class: 'error', style: 'margin:0' }, me ? `"${me.name}" ถูกปิดใช้งาน — ติดต่อ admin` : 'ไม่พบชื่อที่เลือกไว้'),
        changeBtn);
    }

    const entry = entries.find((e) => e.id === me.id);
    const active = entry && entry.status !== 'cancelled';
    const open = session.status === 'open';
    let statusLine;
    if (active) {
      const { confirmed, waitlist } = splitRoster(entries, session.capacity);
      const ci = confirmed.findIndex((e) => e.id === me.id);
      statusLine = ci >= 0
        ? h('span', { class: 'pill ok' }, `ได้ที่แล้ว — ลำดับ ${ci + 1}`)
        : h('span', { class: 'pill warn' }, `Waitlist ลำดับ ${waitlist.findIndex((e) => e.id === me.id) + 1}`);
    } else {
      statusLine = h('span', { class: 'pill' }, entry ? 'ยกเลิกแล้ว' : 'ยังไม่ได้ลงชื่อ');
    }

    return h('div', { class: 'card stack' },
      h('div', { class: 'row between' }, h('span', {}, 'ฉันคือ ', h('strong', {}, me.name)), changeBtn),
      h('div', {}, statusLine, active && entry.note ? h('span', { class: 'muted' }, ` · ${entry.note}`) : null),
      !open
        ? h('p', { class: 'muted', style: 'margin:0' }, 'รอบนี้ปิดลงชื่อแล้ว')
        : active
          ? h('div', { class: 'row' },
              h('button', { class: 'btn secondary', type: 'button', disabled: busy, onclick: () => saveNote(me, entry) }, 'แก้หมายเหตุ'),
              h('button', { class: 'btn danger', type: 'button', disabled: busy, onclick: () => cancel(me) }, 'ยกเลิก'),
            )
          : h('div', { class: 'stack' },
              noteInput,
              h('button', { class: 'btn', type: 'button', disabled: busy, onclick: () => signUp(me, entry) },
                splitRoster(entries, session.capacity).full ? 'ลงชื่อ (เข้า waitlist)' : 'ลงชื่อ'),
            ),
    );
  }

  // ---------- วาด ----------
  function drawHeader() {
    if (session === undefined) return render(headerEl, h('p', { class: 'muted center' }, 'กำลังโหลด…'));
    if (session === null) return render(headerEl, h('div', { class: 'card center' }, h('p', {}, 'ไม่พบรอบนี้'), h('a', { href: '#/', class: 'btn secondary' }, 'กลับหน้าแรก')));
    render(headerEl,
      h('h1', {}, '🏸 ลงชื่อตีแบด'),
      h('p', { class: 'muted', style: 'margin-top:-6px' }, sessionSummary(session)),
      h('div', { class: 'row', style: 'margin-bottom:12px' }, copyAnnouncementButton(() => ({ session, entries }))),
    );
  }
  function drawMe() {
    if (!session) return render(meEl);
    // วาดใหม่ทุกครั้งที่ข้อมูลเปลี่ยน → คืน focus/cursor ให้ช่องที่กำลังพิมพ์อยู่ (ช่องค้นหา/หมายเหตุ)
    const focused = document.activeElement;
    const keep = (focused === search || focused === noteInput) ? focused : null;
    const sel = keep ? [keep.selectionStart, keep.selectionEnd] : null;
    render(meEl, picking ? pickerView() : myStatusView());
    if (keep?.isConnected) {
      keep.focus();
      try { keep.setSelectionRange(...sel); } catch { /* type=search บาง browser ไม่รองรับ */ }
    }
  }
  function drawRoster() {
    if (!session) return render(rosterEl);
    render(rosterEl, rosterView(entries, session.capacity, { highlightId: myId }));
  }
  function drawAll() { drawHeader(); drawMe(); drawRoster(); }
  drawAll();

  return afterSignIn(() => {
    const onError = (err) => toast('โหลดข้อมูลไม่สำเร็จ: ' + err.message, 'error');
    const stops = [
      watchSession(sid, (s) => { session = s; drawAll(); }, onError),
      watchEntries(sid, (list) => { entries = list; drawMe(); drawRoster(); }, onError),
      onSnapshot(collection(db, 'members'),
        (snap) => { members = snap.docs.map((d) => ({ id: d.id, ...d.data() })); drawMe(); }, onError),
    ];
    return () => stops.forEach((stop) => stop());
  });
}
