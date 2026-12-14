// หน้า admin
//  #/admin        → รายชื่อก๊วนที่ดูแล (ดูแลก๊วนเดียว → เข้าก๊วนนั้นเลย) + owner สร้างก๊วนใหม่ / จัดการผู้ดูแล
//  #/admin/g/:gid → หน้าจัดการก๊วน: รอบที่เปิดอยู่ + เมนู + ตั้งค่าก๊วน
//    (ก๊วนแรก 'main' เก็บตั้งค่าที่ config/app เหมือนเดิม, ก๊วนอื่นที่ groups/{gid})
import { db, doc, collection, addDoc, setDoc, serverTimestamp } from '../firebase.js';
import { getState, subscribe, setCurrentGroup } from '../state.js';
import { h, render, toast, attempt } from '../dom.js';
import { navigate } from '../router.js';
import { watchOpenSessions } from '../data.js';
import { MAIN, canAdminGroup, groupTitle } from '../groups.js';
import { sessionSummary } from './roster.js';
import { loadOwedByPerson } from '../owed-data.js';
import { formatOwedSummary } from '../owed.js';
import { formatBaht } from '../cost.js';
import { shareLineButton } from './announce.js';
import { icon } from '../icons.js';
import { deleteGroup, countGroupData } from '../group-delete.js';
import { DeleteBlocked } from '../session-delete.js';
import { askText } from '../dialogs.js';
import {
  validateGroupName, validatePromptpayPhone, validateCapacity, normalizePhone,
} from '../validate.js';

const groupRef = (gid) => (gid === MAIN ? doc(db, 'config', 'app') : doc(db, 'groups', gid));

/** ข้อความเมื่อเปิดหน้าก๊วนที่ไม่มีสิทธิ์ */
export function noGroupAccess(gid) {
  return h('div', { class: 'card center stack' },
    h('p', {}, gid ? 'คุณไม่ได้เป็นผู้ดูแลก๊วนนี้' : 'ไม่พบก๊วนนี้'),
    h('a', { href: '#/admin', class: 'btn secondary' }, 'กลับหน้าจัดการ'));
}

export function adminHomeView(outlet) {
  const nameInput = h('input', { type: 'text', maxlength: 40, placeholder: 'ชื่อก๊วนใหม่' });
  const createBtn = h('button', { class: 'btn', type: 'submit' }, '+ สร้างก๊วน');
  let redirected = false;

  async function create(e) {
    e.preventDefault();
    const error = validateGroupName(nameInput.value);
    if (error) return toast(error, 'error');
    createBtn.disabled = true;
    let ref = null;
    const ok = await attempt(async () => {
      ref = await addDoc(collection(db, 'groups'), {
        groupName: nameInput.value.trim(), promptpayPhone: '', defaultCapacity: 12,
        createdBy: getState().user.uid, createdAt: serverTimestamp(),
      });
    }, `สร้างก๊วน "${nameInput.value.trim()}" แล้ว`);
    createBtn.disabled = false;
    if (ok) { nameInput.value = ''; navigate(`/admin/g/${ref.id}`); }
  }

  const createForm = h('form', { class: 'card stack', onsubmit: create },
    h('h2', { style: 'margin-top:0' }, 'สร้างก๊วนใหม่'),
    h('p', { class: 'muted small', style: 'margin:0' },
      'แต่ละก๊วนมีสมาชิก / รอบ / สถิติ / เบอร์ PromptPay แยกกัน · ตั้ง co-admin ให้ดูแลเฉพาะก๊วนได้ที่หน้า "ผู้ดูแล"'),
    h('label', { class: 'field' }, h('span', {}, 'ชื่อก๊วน'), nameInput),
    createBtn);

  return subscribe((s) => {
    if (!s.groups) return render(outlet, h('p', { class: 'muted center' }, 'กำลังโหลด…'));
    const mine = s.groups.filter((g) => canAdminGroup(s, g.id));
    const isOwner = s.adminRole === 'owner';
    // co-admin ที่ดูแลก๊วนเดียว → เข้าหน้าก๊วนเลย (เหมือนเดิมก่อนมีหลายก๊วน)
    if (!isOwner && mine.length === 1 && !redirected) {
      redirected = true;
      return location.replace(`#/admin/g/${mine[0].id}`);
    }
    render(outlet,
      h('h1', {}, 'จัดการก๊วน'),
      h('p', { class: 'muted small' }, `สิทธิ์ของคุณ: ${isOwner ? 'owner (ทุกก๊วน)' : 'co-admin'}`),
      mine.length
        ? h('div', { class: 'menu' }, mine.map((g) => h('a', { class: 'card', href: `#/admin/g/${g.id}` },
            h('strong', {}, groupTitle(g)))))
        : h('div', { class: 'card' }, h('p', { class: 'muted', style: 'margin:0' }, 'ยังไม่ได้รับสิทธิ์ดูแลก๊วนไหน — ติดต่อ owner')),
      isOwner ? createForm : null,
      h('nav', { class: 'menu' },
        h('a', { class: 'card', href: '#/admin/admins' }, 'ผู้ดูแล (co-admin)')),
    );
  });
}

export function adminGroupView(outlet, { gid }) {
  const groupName = h('input', { type: 'text', maxlength: 40, required: true });
  const phone = h('input', { type: 'tel', inputmode: 'numeric', maxlength: 12, placeholder: '0812345678' });
  const capacity = h('input', { type: 'number', inputmode: 'numeric', min: 4, max: 40, step: 1, required: true });
  const saveBtn = h('button', { class: 'btn', type: 'submit' }, 'บันทึก');
  let filledFor = null;   // กรอกค่าจาก config ครั้งเดียว (ไม่ทับที่กำลังพิมพ์ตอน snapshot มาใหม่)

  async function save(e) {
    e.preventDefault();
    const error = validateGroupName(groupName.value)
      || validatePromptpayPhone(phone.value)
      || validateCapacity(capacity.value);
    if (error) return toast(error, 'error');
    saveBtn.disabled = true;
    await attempt(() => setDoc(groupRef(gid), {
      groupName: groupName.value.trim(),
      promptpayPhone: normalizePhone(phone.value),
      defaultCapacity: Number(capacity.value),
    }, { merge: true }), 'บันทึกการตั้งค่าแล้ว');
    saveBtn.disabled = false;
  }

  // ---- ลบก๊วน (owner เท่านั้น, ก๊วนแรกลบไม่ได้) ----
  let deleting = false;
  const deleteBtn = h('button', { class: 'btn danger', type: 'button', onclick: () => remove() }, 'ลบก๊วนนี้');
  const deleteEl = h('div');
  async function remove() {
    const name = getState().groups?.find((g) => g.id === gid)?.groupName || '';
    deleteBtn.disabled = true;
    let n;
    try { n = await countGroupData(gid); } catch (err) { deleteBtn.disabled = false; return toast('โหลดข้อมูลไม่สำเร็จ: ' + err.message, 'error'); }
    deleteBtn.disabled = false;
    const typed = await askText({
      title: `ลบ "${groupTitle({ groupName: name })}"?`,
      body: `รอบ ${n.sessions} รอบ (รวมรายชื่อ/เกม/บิล) + สมาชิก ${n.members} คน จะถูกลบทั้งหมด\nลบแล้วกู้คืนไม่ได้`,
      label: `พิมพ์ชื่อก๊วน "${name}" เพื่อยืนยัน`, ok: 'ลบก๊วน', danger: true, mustEqual: name,
    });
    if (typed == null) return;
    deleting = true; deleteBtn.disabled = true; deleteBtn.textContent = 'กำลังลบ…';
    try {
      await deleteGroup(gid);
      setCurrentGroup(MAIN);
      toast(`ลบ "${groupTitle({ groupName: name })}" แล้ว`);
      navigate('/admin');
    } catch (err) {
      deleting = false; deleteBtn.disabled = false; deleteBtn.textContent = 'ลบก๊วนนี้';
      toast(err instanceof DeleteBlocked ? err.message : 'ลบไม่สำเร็จ: ' + err.message, 'error');
    }
  }

  const sessionsEl = h('div', { class: 'menu' }, h('p', { class: 'muted' }, 'กำลังโหลด…'));

  // ---- ยอดค้างจ่ายข้ามรอบ (10 รอบล่าสุดที่ปิดแล้ว) — โหลดเมื่อกดเปิด ----
  const owedBody = h('div', { class: 'stack', style: 'margin-top:8px' });
  let owedRows = null;
  const groupNameOf = () => getState().groups?.find((g) => g.id === gid)?.groupName || '';
  async function loadOwed() {
    render(owedBody, h('p', { class: 'muted small', style: 'margin:0' }, 'กำลังโหลด…'));
    try { owedRows = await loadOwedByPerson(gid); } catch (err) {
      return render(owedBody, h('p', { class: 'error', style: 'margin:0' }, 'โหลดไม่สำเร็จ: ' + err.message));
    }
    const total = owedRows.reduce((t, r) => t + Math.round(r.total * 100), 0) / 100;
    render(owedBody,
      owedRows.length
        ? h('ul', { class: 'list' }, owedRows.map((r) => h('li', { class: 'row between owed-row' },
            h('span', {}, h('strong', {}, r.name), h('span', { class: 'muted small' }, ` · ${r.items.length} รอบ`),
              r.items.some((i) => i.claimed) ? h('span', { class: 'pill small info', style: 'margin-left:6px' }, 'แจ้งโอนแล้ว') : null),
            h('strong', {}, `${formatBaht(r.total)} บาท`))))
        : h('p', { class: 'muted', style: 'margin:0' }, 'ไม่มียอดค้างจ่าย'),
      owedRows.length ? h('p', { class: 'muted small', style: 'margin:0' }, `รวม ${formatBaht(total)} บาท · ติ๊กจ่ายแล้วได้ที่หน้าจ่ายเงินของแต่ละรอบ`) : null,
      h('div', { class: 'row' },
        shareLineButton(() => formatOwedSummary(groupNameOf(), owedRows || [])),
        h('button', { class: 'btn small secondary', type: 'button', onclick: loadOwed }, [icon('refresh'), 'โหลดใหม่'])));
  }
  const owedEl = h('details', { class: 'card', ontoggle: (e) => { if (e.target.open && owedRows == null) loadOwed(); } },
    h('summary', {}, 'ยอดค้างจ่าย (10 รอบล่าสุด)'), owedBody);
  const titleEl = h('p', { class: 'muted', style: 'margin-top:-6px' });
  const page = h('div', {},
    h('p', {}, h('a', { href: '#/admin', class: 'back' }, '‹ ก๊วนทั้งหมด')),
    h('h1', {}, 'จัดการก๊วน'),
    titleEl,
    h('div', { class: 'row between' },
      h('h2', {}, 'รอบที่เปิดอยู่'),
      h('a', { class: 'btn small', href: `#/admin/g/${gid}/session/new` }, '+ เปิดรอบใหม่'),
    ),
    sessionsEl,
    h('h2', {}, 'เก็บเงิน'),
    owedEl,
    h('h2', {}, 'ข้อมูลก๊วน'),
    h('nav', { class: 'menu' },
      h('a', { class: 'card', href: `#/admin/g/${gid}/members` }, 'สมาชิก (เพิ่ม / ระดับ / ปิดใช้งาน)'),
      h('a', { class: 'card', href: `#/g/${gid}/stats` }, 'สถิติของก๊วน'),
    ),
    h('h2', {}, 'ตั้งค่าก๊วน'),
    h('form', { class: 'card stack', onsubmit: save },
      h('label', { class: 'field' }, h('span', {}, 'ชื่อก๊วน'), groupName),
      h('label', { class: 'field' },
        h('span', {}, 'เบอร์ PromptPay (มือถือ 10 หลัก — ใช้สร้าง QR รับเงิน)'), phone),
      h('label', { class: 'field' }, h('span', {}, 'จำนวนคนต่อรอบ (ค่าเริ่มต้นตอนเปิดรอบ)'), capacity),
      saveBtn,
    ),
    deleteEl,
  );

  let stopSessions = null;
  const stopState = subscribe((s) => {
    if (!s.groups) return render(outlet, h('p', { class: 'muted center' }, 'กำลังโหลด…'));
    const group = s.groups.find((g) => g.id === gid);
    if (deleting) return;   // กำลังลบ → รอ navigate ไป #/admin
    if (!group || !canAdminGroup(s, gid)) {
      stopSessions?.(); stopSessions = null; filledFor = null;
      return render(outlet, noGroupAccess(group ? gid : null));
    }
    setCurrentGroup(gid);
    titleEl.textContent = groupTitle(group);
    render(deleteEl, s.adminRole === 'owner' && gid !== MAIN
      ? [h('h2', {}, 'ลบก๊วน'),
         h('div', { class: 'card stack' },
           h('p', { class: 'muted small', style: 'margin:0' },
             'ลบก๊วนนี้พร้อมรอบ / สมาชิก / สถิติทั้งหมดของก๊วน และเอาออกจาก co-admin ที่ดูแล · กู้คืนไม่ได้'),
           deleteBtn)]
      : null);
    if (filledFor !== gid) {
      filledFor = gid;
      groupName.value = group.groupName || '';
      phone.value = group.promptpayPhone || '';
      capacity.value = group.defaultCapacity ?? 12;
    }
    if (!page.isConnected) render(outlet, page);
    if (!stopSessions) {
      stopSessions = watchOpenSessions(gid,
        (sessions) => render(sessionsEl, sessions.length
          ? sessions.map((x) => h('a', { class: 'card', href: `#/admin/s/${x.id}` }, sessionSummary(x)))
          : h('p', { class: 'muted' }, 'ยังไม่มีรอบที่เปิดอยู่')),
        (err) => render(sessionsEl, h('p', { class: 'error' }, err.message)));
    }
  });
  return () => { stopState(); stopSessions?.(); };
}
