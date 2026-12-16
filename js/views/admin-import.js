// admin: วางรายชื่อจาก LINE → จับคู่กับสมาชิก → ยืนยัน → เขียนลงรอบ (writeBatch)
import { errorText } from '../error-text.js';
import { db, collection, doc, getDocs, writeBatch, Timestamp } from '../firebase.js';
import { navigate } from '../router.js';
import { setCurrentGroup } from '../state.js';
import { groupIdOf, inGroup } from '../groups.js';
import { h, render, toast, attempt } from '../dom.js';
import { watchSession, watchEntries } from '../data.js';
import { parseLineList } from '../line-text.js';
import { planImport } from '../import-plan.js';
import { LEVELS } from '../validate.js';
import { courtCount } from '../line-text.js';
import { pageBand } from './page.js';

const byThaiName = (a, b) => a.name.localeCompare(b.name, 'th');

export function adminImportView(outlet, { sid }) {
  let session;
  let entries = [];
  let members = null;     // สมาชิกของก๊วนของรอบนี้ (null = ยังโหลดไม่ครบ)
  let allMembers = null;  // สมาชิกทุกก๊วน
  const syncMembers = () => {
    members = allMembers && session ? allMembers.filter(inGroup(groupIdOf(session))) : null;
  };
  let items = null;          // ผล parse ล่าสุด
  let choices = {};          // index → Choice (เฉพาะชื่อที่ไม่รู้จัก)

  const headerEl = h('div');
  const resultEl = h('div');
  const textarea = h('textarea', {
    rows: 10,
    placeholder: 'วางข้อความประกาศจากกลุ่ม LINE ทั้งก้อน เช่น\n1. รุ่ง 17.30\n2. มุก\n…\n——closed——',
  });
  const parseBtn = h('button', { class: 'btn', type: 'button', onclick: parse }, 'ตรวจรายชื่อ');

  function parse() {
    if (!members) return toast('กำลังโหลดรายชื่อสมาชิก…', 'error');
    if (session.status !== 'open') return toast('รอบนี้ปิดแล้ว — เปิดรอบอีกครั้งก่อนเพิ่มรายชื่อ', 'error');
    items = parseLineList(textarea.value, members, entries);
    choices = {};
    if (!items.length) toast('ไม่พบบรรทัดรายชื่อ (รูปแบบ "1. ชื่อ")', 'error');
    drawResult();
  }

  function setChoice(index, value, level) {
    if (!value) delete choices[index];
    else if (value === 'guest') choices[index] = { kind: 'guest', level: Number(level) || 2 };
    else if (value === 'skip') choices[index] = { kind: 'skip' };
    else choices[index] = { kind: 'member', memberId: value };
    drawResult();
  }

  function unknownControl(item, index) {
    const c = choices[index];
    const current = !c ? '' : c.kind === 'member' ? c.memberId : c.kind;
    const active = members.filter((m) => m.active).sort(byThaiName);
    const candidates = active.filter((m) => item.candidates.includes(m.id));
    const others = active.filter((m) => !item.candidates.includes(m.id));
    const select = h('select', { class: 'compact', onchange: (e) => setChoice(index, e.target.value) },
      h('option', { value: '', selected: current === '' }, '— เลือก —'),
      h('option', { value: 'guest', selected: current === 'guest' }, 'เพิ่มเป็นแขก'),
      h('option', { value: 'skip', selected: current === 'skip' }, 'ข้าม'),
      candidates.length ? h('optgroup', { label: 'ชื่อตรงกันหลายคน' },
        candidates.map((m) => h('option', { value: m.id, selected: current === m.id }, `= ${m.name}`))) : null,
      h('optgroup', { label: 'จับคู่กับสมาชิก' },
        others.map((m) => h('option', { value: m.id, selected: current === m.id }, `= ${m.name}`))),
    );
    const levelSelect = c?.kind === 'guest'
      ? h('select', { class: 'compact', 'aria-label': 'ระดับแขก', onchange: (e) => setChoice(index, 'guest', e.target.value) },
          Object.entries(LEVELS).map(([v, label]) =>
            h('option', { value: v, selected: Number(v) === c.level }, `${v} = ${label}`)))
      : null;
    return h('div', { class: 'row' },
      h('span', { class: 'pill warn' }, item.candidates.length > 1 ? 'ชื่อซ้ำ' : 'ไม่รู้จัก'), select, levelSelect);
  }

  function drawResult() {
    if (!items) return render(resultEl);
    const plan = planImport(items, choices, members, entries);
    const skippedBy = new Map(plan.skipped.map((s) => [s.index, s.reason]));
    const writing = new Set(plan.writes.map((w) => w.index));

    const rows = items.map((item, index) => {
      const matched = item.memberId ? members.find((m) => m.id === item.memberId) : null;
      const isUnknown = !item.memberId;
      return h('li', { class: `import-row${skippedBy.has(index) ? ' skip' : ''}` },
        h('span', { class: 'idx' }, `${item.order}.`),
        h('div', {},
          h('div', {},
            h('span', { class: 'name' }, item.name),
            item.note ? h('span', { class: 'muted' }, ` (${item.note})`) : null,
            item.waitlist ? h('span', { class: 'pill small' }, 'สำรอง') : null,
          ),
          isUnknown ? unknownControl(item, index) : null,
          !isUnknown && writing.has(index)
            ? h('div', { class: 'muted small' }, `✓ สมาชิก: ${matched.name}`, matched.active ? '' : ' (ปิดใช้งานอยู่)')
            : null,
          skippedBy.has(index) ? h('div', { class: 'muted small' }, `ข้าม — ${skippedBy.get(index)}`) : null,
        ),
      );
    });

    const ready = plan.unresolved.length === 0 && plan.writes.length > 0;
    const confirmBtn = h('button', {
      class: 'btn', type: 'button', disabled: !ready, onclick: () => commit(confirmBtn),
    }, `ยืนยัน เพิ่ม ${plan.writes.length} คน`);

    render(resultEl,
      h('div', { class: 'card' },
        h('p', { style: 'margin-top:0' },
          `พบ ${items.length} ชื่อ · จะเพิ่ม ${plan.writes.length} · ข้าม ${plan.skipped.length}`,
          plan.unresolved.length ? h('strong', { style: 'color:var(--danger)' }, ` · ยังไม่ได้เลือก ${plan.unresolved.length}`) : null),
        h('ol', { class: 'list' }, rows),
      ),
      h('p', { class: 'muted small' },
        'ลำดับการลงชื่อจะเรียงตามเลขในข้อความ และต่อท้ายคนที่ลงชื่อในแอปไว้แล้ว'),
      confirmBtn,
    );
  }

  async function commit(btn) {
    // วางแผนใหม่ด้วยข้อมูลล่าสุด (เผื่อมีคนลงชื่อในแอประหว่างนั้น)
    const plan = planImport(items, choices, members, entries);
    if (plan.unresolved.length) return toast('ยังมีชื่อที่ไม่ได้เลือก', 'error');
    if (!plan.writes.length) return toast('ไม่มีรายชื่อที่จะเพิ่ม', 'error');

    btn.disabled = true;
    const base = Date.now();
    const ok = await attempt(async () => {
      const batch = writeBatch(db);
      plan.writes.forEach((w, i) => {
        const id = w.memberId ?? `guest_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
        batch.set(doc(db, 'sessions', sid, 'entries', id), {
          name: w.name,
          level: w.level,
          isGuest: w.isGuest,
          status: 'signed',
          note: w.note,
          signedAt: Timestamp.fromMillis(base + i), // +1 ms ต่อคน → ลำดับตรงกับใน LINE
          arrivedAt: null,
          gameOffset: 0,
          waitSince: null,
          paid: false,
        });
      });
      await batch.commit();
    }, `เพิ่ม ${plan.writes.length} คนแล้ว`);
    btn.disabled = false;
    if (ok) navigate(`/admin/s/${sid}`);
  }

  function drawHeader() {
    render(headerEl,
      pageBand([`#/admin/s/${sid}`, 'จัดการรอบ'], 'วางรายชื่อจาก LINE',
        session ? `${session.venue} · ${courtCount(session).text}` : session === null ? 'ไม่พบรอบนี้' : null),
    );
  }

  render(outlet,
    headerEl,
    h('div', { class: 'sheet' }, h('div', { class: 'card stack' },
      h('label', { class: 'field' }, h('span', {}, 'ข้อความจากกลุ่ม LINE'), textarea),
      h('p', { class: 'muted small', style: 'margin:0' },
        'บรรทัดที่ขึ้นต้นด้วยเลข เช่น "1. รุ่ง 17.30" = ชื่อ + หมายเหตุ · หลังบรรทัด closed = สำรอง'),
      parseBtn,
    ),
    resultEl),
  );
  drawHeader();

  getDocs(collection(db, 'members'))
    .then((snap) => { allMembers = snap.docs.map((d) => ({ id: d.id, ...d.data() })); syncMembers(); })
    .catch((err) => toast('โหลดสมาชิกไม่สำเร็จ: ' + errorText(err), 'error'));

  const onError = (err) => toast('โหลดข้อมูลไม่สำเร็จ: ' + errorText(err), 'error');
  const stops = [
    watchSession(sid, (s) => {
      session = s;
      if (s) setCurrentGroup(groupIdOf(s));
      syncMembers();
      drawHeader();
    }, onError),
    watchEntries(sid, (list) => {
      entries = list;
      // อัปเดตสถานะ "ลงชื่อในแอปแล้ว" ถ้ามีคนลงชื่อระหว่างตรวจ
      if (items) { items = parseLineList(textarea.value, members, entries); drawResult(); }
    }, onError),
  ];
  return () => stops.forEach((stop) => stop());
}
