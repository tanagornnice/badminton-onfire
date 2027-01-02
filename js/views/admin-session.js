// admin: เปิดรอบใหม่ + จัดการรอบ (รายชื่อ, เพิ่มแขก, ยกเลิก/ลบ, แก้ข้อมูลรอบ — Week 2 Q7)
import { errorText } from '../error-text.js';
import {
  db, doc, setDoc, updateDoc, deleteDoc,
} from '../firebase.js';
import { getState, setCurrentGroup } from '../state.js';
import { groupIdOf, canAdminGroup } from '../groups.js';
import { navigate } from '../router.js';
import { h, render, toast, attempt, needNet } from '../dom.js';
import { newGuestId } from '../onsite.js';
import { stamp } from '../offline.js';
import { watchSession, watchEntries, watchGames } from '../data.js';
import { closeSection } from './admin-close.js';
import { recentSessions, createSession } from '../session-create.js';
import { repeatButton, takeDraft, todayBangkok } from './repeat.js';
import { deleteSession, DeleteBlocked } from '../session-delete.js';
import { formatThaiDate, courtCount } from '../line-text.js';
import { LEVELS, NAME_MAX, validateSession, validateGuestName, validateNote } from '../validate.js';
import { rosterView } from './roster.js';
import { promoted } from '../roster.js';
import { tellPromoted } from './promoted.js';
import { courtNames, nameCourts, newCourts, venueNames } from '../courts.js';
import { STYLES } from '../pairing.js';
import { courtInput, courtField } from './admin-courts.js';
import { pageBand, linkRow, foldRow } from './page.js';
import { shuttleCount } from '../shuttle.js';
import { formatBaht } from '../cost.js';
import { copyAnnouncementButton, shareAnnouncementButton } from './announce.js';
import { icon } from '../icons.js';
import { askConfirm } from '../dialogs.js';

const field = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);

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

  // ชื่อคอร์ท: เติมจากครั้งล่าสุดที่เล่นสนามนี้ เปลี่ยนสนาม = เปลี่ยนตาม ช่องที่พิมพ์เองแล้วไม่ยุ่ง
  let past = [];
  const typed = new Set();
  const names = [0, 1].map((i) => courtInput('', i, { oninput: () => typed.add(i) }));
  const nameFields = names.map(courtField);
  function fillNames() {
    const known = venueNames(past, venue.value);
    names.forEach((input, i) => { if (!typed.has(i)) input.value = known[i] ?? ''; });
    nameFields[1].hidden = courts.value === '1';
  }
  venue.addEventListener('input', fillNames);
  courts.addEventListener('change', fillNames);

  // กด "แก้ก่อน" จากเปิดรอบซ้ำ → ใช้ค่าที่เตรียมไว้; ปกติใช้สนาม/เวลา/คอร์ทของรอบล่าสุดเป็นค่าเริ่มต้น
  const draft = takeDraft(gid);
  if (draft) {
    for (const [input, key] of [[date, 'date'], [startTime, 'startTime'], [endTime, 'endTime'], [venue, 'venue'], [capacity, 'capacity']]) input.value = draft[key];
    courts.value = String(Math.min(2, draft.courts));
    past = [{ venue: draft.venue, courts: newCourts(draft.courts, draft.courtNames) }];
    fillNames();
  } else {
    recentSessions(gid).then((list) => {
      const [last] = past = list;
      if (!last) return;
      if (!venue.value) venue.value = last.venue || '';
      startTime.value = last.startTime || startTime.value;
      endTime.value = last.endTime || endTime.value;
      courts.value = String(last.courts?.length || 2);
      fillNames();
    }).catch(() => {});
  }

  async function create(e) {
    e.preventDefault();
    const form = {
      date: date.value, startTime: startTime.value, endTime: endTime.value,
      venue: venue.value, courts: courts.value, courtNames: names.map((input) => input.value), capacity: capacity.value,
    };
    const error = validateSession(form);
    if (error) return toast(error, 'error');

    submit.disabled = true;
    let ref = null;
    const ok = await attempt(async () => {
      ref = await createSession(gid, { ...form, queueMode: draft?.queueMode, pairStyle: draft?.pairStyle }, getState().user.uid);
    }, 'เปิดรอบแล้ว');
    submit.disabled = false;
    if (ok) navigate(`/admin/s/${ref.id}`);
  }

  render(outlet,
    pageBand([`#/admin/g/${gid}`, 'จัดการก๊วน'], 'เปิดรอบใหม่'),
    h('div', { class: 'sheet' }, h('form', { class: 'card stack', onsubmit: create },
      field('วันที่', date),
      h('div', { class: 'grid-2' }, field('เวลาเริ่ม', startTime), field('เวลาจบ', endTime)),
      field('สนาม', venue),
      h('div', { class: 'grid-2' }, field('จำนวนคอร์ท', courts), field('จำนวนคน', capacity)),
      h('div', {},
        h('div', { class: 'grid-2' }, nameFields),
        h('p', { class: 'muted small', style: 'margin:4px 0 0' }, 'ชื่อตามป้ายในสนาม ไม่บังคับ ใส่ทีหลังได้ที่หน้าจัดคิว')),
      draft?.queueMode === 'teams' ? h('p', { class: 'muted small' }, 'จัดคิวแบบทีมคงที่เหมือนรอบเดิม — เปลี่ยนได้หลังเปิดรอบ')
        : draft?.pairStyle ? h('p', { class: 'muted small' }, `จัดคู่แบบ${STYLES[draft.pairStyle].name}เหมือนรอบเดิม เปลี่ยนได้ที่หน้าจัดคิว`) : null,
      submit,
    )),
  );
}

// ---------------- จัดการรอบ ----------------
export function adminSessionView(outlet, { sid }) {
  let warned = false;
  let session;      // undefined = กำลังโหลด, null = ไม่พบ
  let entries = [];
  let games = [];

  const headerEl = h('div');
  const close = closeSection(sid, () => ({ session, entries, games }), { heading: false });
  const closeFold = foldRow('wallet', '', null, close.el);
  let closeAutoOpened = false;
  const rosterEl = h('div');
  const deleteEl = h('div');

  // ---- ลบรอบ (Week 4 Q2/Q3: admin ทุกคน, ทุกสถานะ, ห้ามตอนมีเกมกำลังเล่น) ----
  let deleting = false;
  async function removeSession() {
    if (needNet()) return;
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
      toast(err instanceof DeleteBlocked ? err.message : 'ลบไม่สำเร็จ: ' + errorText(err), 'error');
      deleting = false; drawDelete();
    }
  }
  function drawDelete() {
    if (!session) return render(deleteEl);
    const playing = games.some((g) => g.status === 'playing');
    render(deleteEl,
      h('button', { class: 'btn danger block', type: 'button', disabled: deleting || playing, onclick: removeSession },
        deleting ? 'กำลังลบ…' : [icon('trash'), 'ลบรอบนี้']),
      h('p', { class: 'muted small' },
        playing ? 'ยังมีเกมกำลังเล่น — จบเกมก่อนถึงจะลบได้' : 'ใช้กับรอบทดสอบ / เปิดผิด · ลบรายชื่อ เกม และยอดเงินของรอบนี้ทั้งหมด กู้คืนไม่ได้'));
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
    const id = newGuestId();
    guestBtn.disabled = true;
    const ok = await attempt(() => setDoc(doc(db, 'sessions', sid, 'entries', id), {
      name: guestName.value.trim(),
      level: Number(guestLevel.value),
      isGuest: true,
      status: 'signed',
      note: guestNote.value.trim(),
      signedAt: stamp(),
      arrivedAt: null,
      gameOffset: 0,
      waitSince: null,
      paid: false,
    }), `เพิ่มแขก "${guestName.value.trim()}" แล้ว`, { queue: true });
    guestBtn.disabled = false;
    if (ok) { guestName.value = ''; guestNote.value = ''; guestName.focus(); }
  }

  /** เขียนสำเร็จแล้วมีคนเลื่อนจากสำรองขึ้นมา → ชวนส่งข้อความบอก; change = ผลของการกดครั้งนี้ต่อ { entries, capacity } */
  async function thenTell(write, change, why) {
    const before = { entries, capacity: session.capacity };
    if (!(await write()) || session?.status !== 'open' || !sheetEl.isConnected) return;
    tellPromoted(promoted(before, change(before), { entries, capacity: session.capacity }), session, why);
  }
  function entryActions(entry) {
    if (session.status !== 'open') return null;   // ปิดแล้ว: แก้รายชื่อต้องเปิดรอบอีกครั้ง (ยอดเงินหารไปแล้ว)
    // อยู่ในสนามแล้ว → จัดการที่หน้าจัดคิว (ยกเลิก/ลบตอนนี้จะทำให้คิว/เกมเพี้ยน)
    if (entry.status !== 'signed') return null;
    if (entry.isGuest) {
      return h('button', {
        class: 'btn small danger', type: 'button',
        onclick: async () => (await askConfirm({ title: `ลบแขก "${entry.name}" ออกจากรอบนี้?`, ok: 'ลบแขก', danger: true }))
          && thenTell(() => attempt(() => deleteDoc(doc(db, 'sessions', sid, 'entries', entry.id)), `ลบ ${entry.name} แล้ว`),
            (now) => ({ ...now, entries: now.entries.filter((e) => e.id !== entry.id) }), `เลื่อนจากสำรองมาแทน ${entry.name}`),
      }, 'ลบ');
    }
    return h('button', {
      class: 'btn small secondary', type: 'button',
      onclick: async () => (await askConfirm({
        title: `ยกเลิกการลงชื่อของ "${entry.name}"?`, body: 'ถ้าลงใหม่จะไปต่อท้ายคิว', ok: 'ยกเลิกการลงชื่อ', cancel: 'ไม่ยกเลิก',
      }))
        && thenTell(() => attempt(() => updateDoc(doc(db, 'sessions', sid, 'entries', entry.id), { status: 'cancelled' }), `ยกเลิก ${entry.name} แล้ว`),
          (now) => ({ ...now, entries: now.entries.map((e) => (e.id === entry.id ? { ...e, status: 'cancelled' } : e)) }), `เลื่อนจากสำรองมาแทน ${entry.name}`),
    }, 'ยกเลิก');
  }

  // ---------- แก้ข้อมูลรอบ (Q7) ----------
  // ฟอร์มสร้างตอนเปิดแถว → ข้อมูลที่เข้ามาระหว่างพิมพ์ไม่เขียนทับ
  const editEl = h('div');
  const editFold = foldRow('edit', 'แก้ข้อมูลรอบ', 'วันที่ เวลา สนาม จำนวนคน', editEl);
  const closeEdit = () => { editFold.details.open = false; };
  editFold.details.addEventListener('toggle', () => render(editEl, editFold.details.open && session ? editForm() : null));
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
          title: `ลดเหลือ ${form.capacity} คน?`, body: `${active - Number(form.capacity)} คนท้ายจะตกไปเป็นสำรอง`, ok: 'ลดจำนวน',
        }))) return;
      const venueText = form.venue.trim();
      const named = courtNames(session).filter(Boolean);
      const dropNames = venueText !== session.venue && named.length > 0 && await askConfirm({
        title: 'ล้างชื่อคอร์ทเดิมไหม?', body: `เปลี่ยนสนามแล้ว ชื่อ ${named.join(', ')} อาจไม่ตรงกับป้ายของสนามใหม่`, ok: 'ล้างชื่อ', cancel: 'ใช้ชื่อเดิม',
      });
      save.disabled = true;
      const capacityNow = Number(form.capacity);
      await thenTell(async () => {
        const ok = await attempt(() => updateDoc(doc(db, 'sessions', sid), {
          date: form.date, startTime: form.startTime, endTime: form.endTime,
          venue: venueText, capacity: capacityNow, ...(dropNames ? { courts: nameCourts(session.courts, []) } : {}),
        }), 'บันทึกข้อมูลรอบแล้ว');
        save.disabled = false;
        if (ok) closeEdit();
        return ok;
      }, (now) => ({ ...now, capacity: capacityNow }), `เลื่อนจากสำรอง เพราะเพิ่มเป็น ${capacityNow} คน`);
    }
    return h('form', { class: 'stack', onsubmit: submit },
      field('วันที่', date),
      h('div', { class: 'grid-2' }, field('เวลาเริ่ม', startTime), field('เวลาจบ', endTime)),
      field('สนาม', venue),
      field('จุกี่คน', capacity),
      h('div', { class: 'row' }, save,
        h('button', { class: 'btn secondary', type: 'button', onclick: closeEdit }, 'ยกเลิก')),
    );
  }
  // ---------- รูปแบบจัดคิว (rotate | teams) ----------
  const modeEl = h('div', { class: 'stack' });
  const modeFold = foldRow('list', 'รูปแบบจัดคิว', null, modeEl);
  const MODES = [
    ['rotate', 'หมุนรายคน'],
    ['teams', 'ทีมคงที่ — ผู้ชนะอยู่ต่อ (สูงสุด 2 เกม)'],
  ];
  function drawMode() {
    const current = session.queueMode === 'teams' ? 'teams' : 'rotate';
    modeFold.setText('รูปแบบจัดคิว', MODES.find(([v]) => v === current)[1]);
    render(modeEl,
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

  const guestFold = foldRow('user', 'เพิ่มแขก', 'เฉพาะรอบนี้', h('form', { class: 'stack', onsubmit: addGuest },
    field('ชื่อ', guestName),
    h('div', { class: 'grid-2' }, field('ระดับมือ', guestLevel), field('หมายเหตุ', guestNote)),
    h('p', { class: 'muted small', style: 'margin-bottom:0' }, 'แขกจ่ายเท่าสมาชิก · ลงชื่อต่อท้าย (ถ้าเต็มจะเป็นสำรอง)'),
    guestBtn));
  const gamesRow = linkRow('shuttle', 'เกมที่เล่นแล้ว', `#/admin/s/${sid}/queue`, 'ดูและแก้สกอร์');   // เฉพาะรอบที่ปิดแล้ว
  const shareFold = foldRow('send', 'ส่งประกาศเข้า LINE', null, h('div', { class: 'grid-2 sheet-actions' },
    shareAnnouncementButton(() => ({ session, entries })), copyAnnouncementButton(() => ({ session, entries }))));
  const importRow = linkRow('import', 'วางรายชื่อจาก LINE', `#/admin/s/${sid}/import`);
  const peopleTitle = h('h2', {}, 'คนและประกาศ');
  const closedNote = h('p', { class: 'muted small', hidden: true }, 'ปิดรอบแล้ว แก้รายชื่อไม่ได้ — ถ้าต้องแก้ กด "เปิดรอบอีกครั้ง" ใน "สรุปเงิน" แล้วปิดใหม่ ยอดจะหารใหม่ให้');
  let shareChecked = false;
  const sheetEl = h('div', { class: 'sheet' },
    h('h2', {}, 'รอบนี้'),
    h('ul', { class: 'list link-list' }, closeFold, gamesRow, editFold, modeFold),
    peopleTitle,
    closedNote,
    h('ul', { class: 'list link-list' },
      guestFold,
      importRow,
      shareFold,
      linkRow('list', 'หน้าลงชื่อ (สมาชิก)', `#/s/${sid}`)),
    rosterEl,
    deleteEl);

  function draw() {
    sheetEl.hidden = !session;
    if (session === undefined) return render(headerEl, h('p', { class: 'muted center' }, 'กำลังโหลด…'));
    if (session === null) return render(headerEl, h('p', { class: 'error' }, 'ไม่พบรอบนี้'));
    const cancelled = entries.filter((e) => e.status === 'cancelled').length;
    const closed = session.status !== 'open';
    render(headerEl, pageBand([`#/admin/g/${groupIdOf(session)}`, 'จัดการก๊วน'], 'จัดการรอบ',
      `${session.venue} · ${courtCount(session).text}${closed ? ' · ปิดแล้ว' : ''}`,
      // ปุ่มเด่นปุ่มเดียวตามสถานะ: เปิดอยู่ = จัดคิว, ปิดแล้ว = ตามเก็บเงิน
      closed ? h('a', { class: 'btn block', href: `#/s/${sid}/bill` }, [icon('wallet'), 'หน้าจ่ายเงิน'])
        : h('a', { class: 'btn block', href: `#/admin/s/${sid}/queue` }, [icon('shuttle'), 'จัดคิวหน้างาน']),
      closed && canAdminGroup(getState(), groupIdOf(session)) ? repeatButton(groupIdOf(session), session) : null));
    gamesRow.hidden = closedNote.hidden = !closed;
    modeFold.hidden = guestFold.hidden = importRow.hidden = shareFold.hidden = closed;
    peopleTitle.textContent = closed ? 'คนในรอบนี้' : 'คนและประกาศ';
    closeFold.setText(closed ? 'สรุปเงิน' : 'จบคืนนี้ ปิดรอบ + คิดเงิน',
      closed && session.perHead != null ? `คนละ ${formatBaht(session.perHead)} บาท` : `ลูกที่ใช้ไป ${shuttleCount(session)} ลูก`);
    drawMode();
    render(rosterEl,
      rosterView(entries, session.capacity, { actions: entryActions }),
      cancelled ? h('p', { class: 'muted small' }, `ยกเลิกแล้ว ${cancelled} คน (ไม่แสดง)`) : null,
    );
  }

  render(outlet, headerEl, sheetEl);
  draw();

  const onError = (err) => toast('โหลดข้อมูลไม่สำเร็จ: ' + errorText(err), 'error');
  const stopSession = watchSession(sid, (s) => {
    session = s;
    if (s) {
      const gid = groupIdOf(s);
      setCurrentGroup(gid);
      if (!warned && !canAdminGroup(getState(), gid)) {
        warned = true;
        toast('คุณไม่ได้เป็นแอดมินก๊วนของรอบนี้ — ดูได้อย่างเดียว', 'error');
      }
    }
    // ปิดรอบแล้ว → สรุปเงินคือสิ่งที่ admin ต้องดู → กางให้เองครั้งแรก
    if (s?.status === 'closed' && !closeAutoOpened) { closeAutoOpened = true; closeFold.details.open = true; }
    draw(); close.draw(); drawDelete();
  }, onError);
  const stopEntries = watchEntries(sid, (list) => {
    entries = list;
    // รอบที่เพิ่งเปิด ยังไม่มีใครลงชื่อ → งานถัดไปคือส่งประกาศ
    if (!shareChecked) { shareChecked = true; if (!list.length) shareFold.details.open = true; }
    draw(); close.draw(); drawDelete(); }, onError);
  const stopGames = watchGames(sid, (list) => { games = list; close.draw(); drawDelete(); }, onError);
  return () => { stopSession(); stopEntries(); stopGames(); };
}
