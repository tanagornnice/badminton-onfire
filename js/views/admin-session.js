// admin: เปิดรอบใหม่ + จัดการรอบ (รายชื่อ, เพิ่มแขก, ยกเลิก/ลบ, แก้ข้อมูลรอบ — Week 2 Q7)
import {
  db, collection, doc, addDoc, setDoc, updateDoc, deleteDoc, getDocs, query, orderBy, limit,
  serverTimestamp,
} from '../firebase.js';
import { getState, setCurrentGroup } from '../state.js';
import { groupIdOf, inGroup, canAdminGroup } from '../groups.js';
import { navigate } from '../router.js';
import { h, render, toast, attempt } from '../dom.js';
import { watchSession, watchEntries, watchGames } from '../data.js';
import { closeSection } from './admin-close.js';
import { deleteSession, DeleteBlocked } from '../session-delete.js';
import { formatThaiDate } from '../line-text.js';
import { LEVELS, NAME_MAX, validateSession, validateGuestName, validateNote } from '../validate.js';
import { rosterView, sessionSummary } from './roster.js';
import { copyAnnouncementButton, shareAnnouncementButton } from './announce.js';
import { icon } from '../icons.js';
import { askConfirm } from '../dialogs.js';

const field = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);

/** วันที่วันนี้ตามเวลาไทย (YYYY-MM-DD) */
function todayBangkok() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
}

// ---------------- เปิดรอบใหม่ ----------------
export function newSessionView(outlet, { gid }) {
  const s = getState();   // groupAdminOnly ตั้งก๊วนปัจจุบันแล้ว → s.config = ตั้งค่าของก๊วนนี้
  const date = h('input', { type: 'date', value: todayBangkok(), required: true });
  const startTime = h('input', { type: 'time', value: '17:00', required: true });
  const endTime = h('input', { type: 'time', value: '19:00', required: true });
  const venue = h('input', { type: 'text', maxlength: 60, placeholder: 'เช่น สปอร์ตทาวน์ รามอินทรา 23', required: true });
  const courts = h('select', {}, h('option', { value: '1' }, '1 คอร์ท'), h('option', { value: '2', selected: true }, '2 คอร์ท'));
  const capacity = h('input', {
    type: 'number', inputmode: 'numeric', min: 4, max: 40, step: 1, value: s.config?.defaultCapacity ?? 12, required: true,
  });
  const submit = h('button', { class: 'btn', type: 'submit' }, 'เปิดรอบ');

  // ใช้สนาม/เวลา/คอร์ทของรอบล่าสุด (ของก๊วนนี้) เป็นค่าเริ่มต้น
  getDocs(query(collection(db, 'sessions'), orderBy('createdAt', 'desc'), limit(20)))
    .then((snap) => {
      const last = snap.docs.map((d) => d.data()).find(inGroup(gid));
      if (!last) return;
      if (!venue.value) venue.value = last.venue || '';
      startTime.value = last.startTime || startTime.value;
      endTime.value = last.endTime || endTime.value;
      courts.value = String(last.courts?.length || 2);
    })
    .catch(() => {});

  async function create(e) {
    e.preventDefault();
    const form = {
      date: date.value, startTime: startTime.value, endTime: endTime.value,
      venue: venue.value, courts: courts.value, capacity: capacity.value,
    };
    const error = validateSession(form);
    if (error) return toast(error, 'error');

    submit.disabled = true;
    let ref = null;
    const ok = await attempt(async () => {
      ref = await addDoc(collection(db, 'sessions'), {
        groupId: gid,
        date: form.date,
        startTime: form.startTime,
        endTime: form.endTime,
        venue: form.venue.trim(),
        capacity: Number(form.capacity),
        courts: Array.from({ length: Number(form.courts) }, (_, i) => ({ id: i + 1, active: true })),
        status: 'open',
        courtFee: null,
        shuttleCount: null,
        shuttlePrice: null,
        perHead: null,
        createdBy: getState().user.uid,
        createdAt: serverTimestamp(),
      });
    }, 'เปิดรอบแล้ว');
    submit.disabled = false;
    if (ok) navigate(`/admin/s/${ref.id}`);
  }

  render(outlet,
    h('p', {}, h('a', { href: `#/admin/g/${gid}`, class: 'back' }, '‹ จัดการก๊วน')),
    h('h1', {}, 'เปิดรอบใหม่'),
    h('form', { class: 'card stack', onsubmit: create },
      field('วันที่', date),
      h('div', { class: 'grid-2' }, field('เวลาเริ่ม', startTime), field('เวลาจบ', endTime)),
      field('สนาม', venue),
      h('div', { class: 'grid-2' }, field('จำนวนคอร์ท', courts), field('จุกี่คน', capacity)),
      submit,
    ),
  );
}

// ---------------- จัดการรอบ ----------------
export function adminSessionView(outlet, { sid }) {
  const backEl = h('p', {}, h('a', { href: '#/admin', class: 'back' }, '‹ จัดการก๊วน'));
  let warned = false;
  let session;      // undefined = กำลังโหลด, null = ไม่พบ
  let entries = [];
  let games = [];

  const headerEl = h('div');
  const close = closeSection(sid, () => ({ session, entries, games }), { heading: false });
  // ส่วนที่ไม่ได้ใช้ระหว่างเล่น → พับไว้ (เปิดเองเมื่อต้องใช้) ลดของบนหน้าตอนจัดคิวหน้างาน
  const fold = (title, ...body) => h('details', { class: 'fold' }, h('summary', {}, title), ...body);
  const closeTitle = h('span', {}, 'จบคืนนี้ — ปิดรอบ + คิดเงิน');
  const closeFold = fold(closeTitle, close.el);
  let closeAutoOpened = false;
  const rosterEl = h('div');
  const deleteEl = h('div');

  // ---- ลบรอบ (Week 4 Q2/Q3: admin ทุกคน, ทุกสถานะ, ห้ามตอนมีเกมกำลังเล่น) ----
  let deleting = false;
  async function removeSession() {
    const playing = games.filter((g) => g.status === 'playing').length;
    if (playing) return toast(`ยังมี ${playing} เกมกำลังเล่น — จบหรือยกเลิกเกมก่อนลบรอบ`, 'error');
    const people = entries.filter((e) => e.status !== 'cancelled').length;
    if (!(await askConfirm({
      title: `ลบรอบ ${formatThaiDate(session.date)} ${session.venue}?`,
      body: `รายชื่อ ${people} คน + เกม ${games.length} เกม จะถูกลบทั้งหมด\nลบแล้วกู้คืนไม่ได้`,
      ok: 'ลบรอบ', danger: true,
    }))) return;
    deleting = true; drawDelete();
    try {
      await deleteSession(sid);
      toast('ลบรอบแล้ว');
      navigate(`/admin/g/${groupIdOf(session)}`);
    } catch (err) {
      toast(err instanceof DeleteBlocked ? err.message : 'ลบไม่สำเร็จ: ' + err.message, 'error');
      deleting = false; drawDelete();
    }
  }
  function drawDelete() {
    if (!session) return render(deleteEl);
    const playing = games.some((g) => g.status === 'playing');
    render(deleteEl, h('div', { class: 'card stack' },
      h('p', { class: 'muted small', style: 'margin:0' },
        playing ? 'ยังมีเกมกำลังเล่น — จบเกมก่อนถึงจะลบได้' : 'ใช้กับรอบทดสอบ / เปิดผิด · ลบรายชื่อ เกม และยอดเงินของรอบนี้ทั้งหมด กู้คืนไม่ได้'),
      h('button', { class: 'btn danger', type: 'button', disabled: deleting || playing, onclick: removeSession },
        deleting ? 'กำลังลบ…' : [icon('trash'), 'ลบรอบนี้']),
    ));
  }

  // ฟอร์มเพิ่มแขก
  const guestName = h('input', { type: 'text', maxlength: NAME_MAX, placeholder: 'ชื่อแขก' });
  const guestLevel = h('select', {},
    Object.entries(LEVELS).map(([v, label]) => h('option', { value: v, selected: v === '2' }, `${v} = ${label}`)));
  const guestNote = h('input', { type: 'text', maxlength: 30, placeholder: 'หมายเหตุ (ไม่บังคับ) เช่น เพื่อนรุ่ง' });
  const guestBtn = h('button', { class: 'btn', type: 'submit' }, 'เพิ่มแขก');

  async function addGuest(e) {
    e.preventDefault();
    const error = validateGuestName(guestName.value) || validateNote(guestNote.value);
    if (error) return toast(error, 'error');
    const id = `guest_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    guestBtn.disabled = true;
    const ok = await attempt(() => setDoc(doc(db, 'sessions', sid, 'entries', id), {
      name: guestName.value.trim(),
      level: Number(guestLevel.value),
      isGuest: true,
      status: 'signed',
      note: guestNote.value.trim(),
      signedAt: serverTimestamp(),
      arrivedAt: null,
      gameOffset: 0,
      waitSince: null,
      paid: false,
    }), `เพิ่มแขก "${guestName.value.trim()}" แล้ว`);
    guestBtn.disabled = false;
    if (ok) { guestName.value = ''; guestNote.value = ''; guestName.focus(); }
  }

  function entryActions(entry) {
    // อยู่ในสนามแล้ว → จัดการที่หน้าจัดคิว (ยกเลิก/ลบตอนนี้จะทำให้คิว/เกมเพี้ยน)
    if (entry.status !== 'signed') return null;
    if (entry.isGuest) {
      return h('button', {
        class: 'btn small danger', type: 'button',
        onclick: async () => (await askConfirm({ title: `ลบแขก "${entry.name}" ออกจากรอบนี้?`, ok: 'ลบแขก', danger: true }))
          && attempt(() => deleteDoc(doc(db, 'sessions', sid, 'entries', entry.id)), `ลบ ${entry.name} แล้ว`),
      }, 'ลบ');
    }
    return h('button', {
      class: 'btn small secondary', type: 'button',
      onclick: async () => (await askConfirm({
        title: `ยกเลิกการลงชื่อของ "${entry.name}"?`, body: 'ถ้าลงใหม่จะไปต่อท้ายคิว', ok: 'ยกเลิกการลงชื่อ', cancel: 'ไม่ยกเลิก',
      }))
        && attempt(() => updateDoc(doc(db, 'sessions', sid, 'entries', entry.id), { status: 'cancelled' }),
          `ยกเลิก ${entry.name} แล้ว`),
    }, 'ยกเลิก');
  }

  // ---------- แก้ข้อมูลรอบ (Q7) ----------
  let editing = false;
  const editEl = h('div');
  function editForm() {
    const date = h('input', { type: 'date', value: session.date, required: true });
    const startTime = h('input', { type: 'time', value: session.startTime, required: true });
    const endTime = h('input', { type: 'time', value: session.endTime, required: true });
    const venue = h('input', { type: 'text', maxlength: 60, value: session.venue, required: true });
    const capacity = h('input', { type: 'number', inputmode: 'numeric', min: 4, max: 40, step: 1, value: session.capacity, required: true });
    const save = h('button', { class: 'btn', type: 'submit' }, 'บันทึก');
    async function submit(e) {
      e.preventDefault();
      const form = {
        date: date.value, startTime: startTime.value, endTime: endTime.value, venue: venue.value,
        // จำนวนคอร์ทแก้ไม่ได้ที่นี่ (เปิด/ปิดคอร์ทที่หน้าจัดคิว) — ส่งค่าเดิมเพื่อผ่าน validate
        courts: Math.min(2, Math.max(1, session.courts?.length || 1)), capacity: capacity.value,
      };
      const error = validateSession(form);
      if (error) return toast(error, 'error');
      const active = entries.filter((x) => x.status !== 'cancelled').length;
      if (Number(form.capacity) < session.capacity && active > Number(form.capacity)
        && !(await askConfirm({
          title: `ลดเหลือ ${form.capacity} คน?`, body: `${active - Number(form.capacity)} คนท้ายจะตกไป waitlist`, ok: 'ลดจำนวน',
        }))) return;
      save.disabled = true;
      const ok = await attempt(() => updateDoc(doc(db, 'sessions', sid), {
        date: form.date, startTime: form.startTime, endTime: form.endTime,
        venue: form.venue.trim(), capacity: Number(form.capacity),
      }), 'บันทึกข้อมูลรอบแล้ว');
      save.disabled = false;
      if (ok) { editing = false; drawEdit(); }
    }
    return h('form', { class: 'card stack', onsubmit: submit },
      field('วันที่', date),
      h('div', { class: 'grid-2' }, field('เวลาเริ่ม', startTime), field('เวลาจบ', endTime)),
      field('สนาม', venue),
      field('จุกี่คน', capacity),
      h('div', { class: 'row' }, save,
        h('button', { class: 'btn secondary', type: 'button', onclick: () => { editing = false; drawEdit(); } }, 'ยกเลิก')),
    );
  }
  function drawEdit() {
    if (!session) return render(editEl);
    render(editEl, editing ? editForm() : null);
  }

  // ---------- รูปแบบจัดคิว (rotate | teams) ----------
  const modeEl = h('div');
  const MODES = [
    ['rotate', 'แบบเดิม (หมุนรายคน)'],
    ['teams', 'ทีมคงที่ — ผู้ชนะอยู่ต่อ (สูงสุด 2 เกม)'],
  ];
  function modeCard() {
    const current = session.queueMode === 'teams' ? 'teams' : 'rotate';
    if (session.status !== 'open') {
      return h('div', { class: 'card stack' },
        h('strong', {}, 'รูปแบบจัดคิว'),
        h('span', { class: 'muted small' }, MODES.find(([v]) => v === current)[1]));
    }
    return h('div', { class: 'card stack' },
      h('strong', {}, 'รูปแบบจัดคิว'),
      ...MODES.map(([value, label]) => h('label', { class: 'row mode-choice' },
        h('input', {
          type: 'radio', name: 'queueMode', value, checked: value === current,
          // เขียนไม่สำเร็จ → วาดใหม่ให้ radio กลับไปค่าเดิม
          onchange: async () => {
            const ok = await attempt(() => updateDoc(doc(db, 'sessions', sid), { queueMode: value }), 'เปลี่ยนรูปแบบจัดคิวแล้ว');
            if (!ok) draw();
          },
        }),
        h('span', {}, label))),
      h('span', { class: 'muted small' }, 'ทีมคงที่: แบ่งทีมได้ที่หน้าจัดคิว'),
    );
  }

  function draw() {
    if (session === undefined) return render(headerEl, h('p', { class: 'muted' }, 'กำลังโหลด…'));
    if (session === null) {
      render(rosterEl);
      return render(headerEl, h('p', { class: 'error' }, 'ไม่พบรอบนี้'));
    }
    const cancelled = entries.filter((e) => e.status === 'cancelled').length;
    render(headerEl,
      h('h1', {}, 'จัดการรอบ'),
      h('div', { class: 'card stack' },
        h('div', { class: 'row between' },
          h('strong', {}, sessionSummary(session)),
          h('span', { class: `pill ${session.status === 'open' ? 'ok' : ''}` }, session.status === 'open' ? 'เปิดอยู่' : 'ปิดแล้ว'),
        ),
        // งานหลักหน้างาน = จัดคิว → ปุ่มเดียวที่เด่น
        h('a', { class: 'btn block', href: `#/admin/s/${sid}/queue` }, [icon('shuttle'), 'จัดคิวหน้างาน']),
        h('div', { class: 'row' },
          h('a', { class: 'btn small secondary', href: `#/s/${sid}` }, 'หน้าลงชื่อ (สมาชิก)'),
          editing ? null : h('button', {
            class: 'btn small secondary', type: 'button', onclick: () => { editing = true; drawEdit(); draw(); },
          }, [icon('edit'), 'แก้ข้อมูลรอบ']),
        ),
        // งานเกี่ยวกับ LINE รวมไว้ที่เดียว
        h('details', { class: 'line-menu' },
          h('summary', {}, 'ประกาศ / รายชื่อจาก LINE'),
          h('div', { class: 'row' },
            copyAnnouncementButton(() => ({ session, entries })),
            shareAnnouncementButton(() => ({ session, entries })),
            h('a', { class: 'btn small secondary', href: `#/admin/s/${sid}/import` }, [icon('import'), 'วางรายชื่อจาก LINE']))),
      ),
    );
    render(modeEl, modeCard());
    render(rosterEl,
      rosterView(entries, session.capacity, { actions: entryActions }),
      cancelled ? h('p', { class: 'muted small' }, `ยกเลิกแล้ว ${cancelled} คน (ไม่แสดง)`) : null,
    );
  }

  render(outlet,
    backEl,
    headerEl,
    modeEl,
    editEl,
    fold('เพิ่มแขก (เฉพาะรอบนี้)',
      h('form', { class: 'card stack', onsubmit: addGuest },
        field('ชื่อ', guestName),
        h('div', { class: 'grid-2' }, field('ระดับมือ', guestLevel), field('หมายเหตุ', guestNote)),
        h('p', { class: 'muted small', style: 'margin:0' }, 'แขกจ่ายเท่าสมาชิก · ลงชื่อต่อท้าย (ถ้าเต็มจะเข้า waitlist)'),
        guestBtn,
      )),
    rosterEl,
    closeFold,
    fold('ลบรอบ', deleteEl),
  );
  draw();

  const onError = (err) => toast('โหลดข้อมูลไม่สำเร็จ: ' + err.message, 'error');
  const stopSession = watchSession(sid, (s) => {
    session = s;
    if (s) {
      const gid = groupIdOf(s);
      setCurrentGroup(gid);
      render(backEl, h('a', { href: `#/admin/g/${gid}`, class: 'back' }, '‹ จัดการก๊วน'));
      if (!warned && !canAdminGroup(getState(), gid)) {
        warned = true;
        toast('คุณไม่ได้เป็นผู้ดูแลก๊วนของรอบนี้ — ดูได้อย่างเดียว', 'error');
      }
    }
    // ปิดรอบแล้ว → สรุปเงินคือสิ่งที่ admin ต้องดู → กางให้เองครั้งแรก
    if (s) {
      render(closeTitle, s.status === 'closed' ? 'สรุปเงิน' : 'จบคืนนี้ — ปิดรอบ + คิดเงิน');
      if (s.status === 'closed' && !closeAutoOpened) { closeAutoOpened = true; closeFold.open = true; }
    }
    draw(); close.draw(); drawDelete(); if (!editing) drawEdit();
  }, onError);
  const stopEntries = watchEntries(sid, (list) => { entries = list; draw(); close.draw(); drawDelete(); }, onError);
  const stopGames = watchGames(sid, (list) => { games = list; close.draw(); drawDelete(); }, onError);
  return () => { stopSession(); stopEntries(); stopGames(); };
}
