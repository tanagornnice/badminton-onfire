// หน้า admin
//  #/admin        → รายชื่อก๊วนที่ดูแล (ดูแลก๊วนเดียว → เข้าก๊วนนั้นเลย) + owner สร้างก๊วนใหม่ / จัดการผู้ดูแล
//  #/admin/g/:gid → หน้าจัดการก๊วน: รอบที่เปิดอยู่ + เมนู + ตั้งค่าก๊วน
//    (ก๊วนแรก 'main' เก็บตั้งค่าที่ config/app เหมือนเดิม, ก๊วนอื่นที่ groups/{gid})
import { errorText } from '../error-text.js';
import { db, doc, collection, addDoc, setDoc, serverTimestamp } from '../firebase.js';
import { getState, subscribe, setCurrentGroup } from '../state.js';
import { h, render, toast, attempt, needNet } from '../dom.js';
import { navigate } from '../router.js';
import { watchOpenSessions } from '../data.js';
import { MAIN, canAdminGroup, groupTitle, roleName, soleGroup } from '../groups.js';
import { sessionLines } from './roster.js';
import { pageBand, linkRow, foldRow } from './page.js';
import { loadOwedByPerson } from '../owed-data.js';
import { formatOwedSummary } from '../owed.js';
import { formatBaht, payViaOf } from '../cost.js';
import { shareLineButton } from './announce.js';
import { repeatButton } from './repeat.js';
import { monthSummaryRow } from './month-summary.js';
import { seasonsRow } from './seasons.js';
import { tallyRow } from './tally-row.js';
import { backupRow } from './backup-row.js';
import { inviteRow } from './invite-row.js';
import { TALLIES_READY } from '../tally.js';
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
    h('p', {}, gid ? 'คุณไม่ได้เป็นแอดมินก๊วนนี้' : 'ไม่พบก๊วนนี้'),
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
        groupName: nameInput.value.trim(), promptpayPhone: '', defaultCapacity: 12, talliesReady: TALLIES_READY,
        createdBy: getState().user.uid, createdAt: serverTimestamp(),
      });
    }, `สร้างก๊วน "${nameInput.value.trim()}" แล้ว`);
    createBtn.disabled = false;
    if (ok) { nameInput.value = ''; navigate(`/admin/g/${ref.id}`); }
  }

  // สร้างครั้งเดียว (ข้อมูลเปลี่ยน = วาดหน้าใหม่ แต่ฟอร์มที่เปิด/พิมพ์ค้างไว้ยังอยู่)
  const createRow = foldRow('edit', 'สร้างก๊วนใหม่', null, h('form', { class: 'stack', onsubmit: create },
    h('p', { class: 'muted small', style: 'margin:0' },
      'แต่ละก๊วนมีสมาชิก / รอบ / สถิติ / เบอร์ PromptPay แยกกัน · ตั้งแอดมินก๊วนให้ดูแลเฉพาะก๊วนได้ที่หน้า "แอดมิน"'),
    h('label', { class: 'field' }, h('span', {}, 'ชื่อก๊วน'), nameInput),
    createBtn));

  return subscribe((s) => {
    if (!s.groups) return render(outlet, h('p', { class: 'muted center' }, 'กำลังโหลด…'));
    const mine = s.groups.filter((g) => canAdminGroup(s, g.id));
    const isOwner = s.adminRole === 'owner';
    // co-admin ที่ดูแลก๊วนเดียว → เข้าหน้าก๊วนเลย (เหมือนเดิมก่อนมีหลายก๊วน)
    const sole = soleGroup(s);
    if (sole && !redirected) {
      redirected = true;
      return location.replace(`#/admin/g/${sole}`);
    }
    render(outlet,
      pageBand(null, 'จัดการก๊วน', `สิทธิ์ของคุณ: ${roleName(s.adminRole)}${isOwner ? ' (ทุกก๊วน)' : ''}`),
      h('div', { class: 'sheet' },
        h('h2', {}, 'ก๊วนที่ดูแล'),
        mine.length
          ? h('ul', { class: 'list link-list' }, mine.map((g) => linkRow('users', groupTitle(g), `#/admin/g/${g.id}`)))
          : h('p', { class: 'muted' }, 'ยังไม่ได้รับสิทธิ์ดูแลก๊วนไหน — ติดต่อแอดมินหลัก'),
        h('h2', {}, 'ระบบ'),
        h('ul', { class: 'list link-list' },
          linkRow('user', 'แอดมิน', '#/admin/admins'),
          isOwner ? createRow : null)),
    );
  });
}

export function adminGroupView(outlet, { gid }) {
  const groupName = h('input', { type: 'text', maxlength: 40, required: true });
  const phone = h('input', { type: 'tel', inputmode: 'numeric', maxlength: 12, placeholder: '0812345678' });
  const capacity = h('input', { type: 'number', inputmode: 'numeric', min: 4, max: 40, step: 1, required: true });
  const payVia = h('select', {},
    h('option', { value: 'promptpay' }, 'PromptPay ในแอป'),
    h('option', { value: 'khunthong' }, 'ขุนทองในกลุ่ม LINE'));
  const payViaHint = h('p', { class: 'muted small', style: 'margin:6px 0 0' });
  const syncPayVia = () => {
    payViaHint.textContent = payVia.value === 'khunthong'
      ? 'แอปคิดยอดให้ แล้วแอดมินสร้างบิลในขุนทองเอง · QR พับไว้ให้คนที่ไม่ได้อยู่ในกลุ่ม · มีผลกับรอบเก่าด้วย'
      : 'สมาชิกสแกน QR ในแอปแล้วกด "ฉันโอนแล้ว"';
  };
  payVia.addEventListener('change', syncPayVia);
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
      payVia: payVia.value,
    }, { merge: true }), 'บันทึกการตั้งค่าแล้ว');
    saveBtn.disabled = false;
  }

  // ---- ลบก๊วน (owner เท่านั้น, ก๊วนแรกลบไม่ได้) ----
  let deleting = false;
  const deleteBtn = h('button', { class: 'btn danger', type: 'button', onclick: () => remove() }, 'ลบก๊วนนี้');
  const deleteEl = h('div');
  async function remove() {
    if (needNet()) return;
    const name = getState().groups?.find((g) => g.id === gid)?.groupName || '';
    deleteBtn.disabled = true;
    let n;
    try { n = await countGroupData(gid); } catch (err) { deleteBtn.disabled = false; return toast('โหลดข้อมูลไม่สำเร็จ: ' + errorText(err), 'error'); }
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
      toast(err instanceof DeleteBlocked ? err.message : 'ลบไม่สำเร็จ: ' + errorText(err), 'error');
    }
  }

  const sessionsEl = h('div', {}, h('p', { class: 'muted' }, 'กำลังโหลด…'));

  // ---- ยอดค้างจ่ายข้ามรอบ (10 รอบล่าสุดที่ปิดแล้ว) — โหลดเมื่อกดเปิด ----
  const owedBody = h('div', { class: 'stack' });
  let owedRows = null;
  const groupNameOf = () => getState().groups?.find((g) => g.id === gid)?.groupName || '';
  async function loadOwed() {
    render(owedBody, h('p', { class: 'muted small', style: 'margin:0' }, 'กำลังโหลด…'));
    try { owedRows = await loadOwedByPerson(gid); } catch (err) {
      return render(owedBody, h('p', { class: 'error', style: 'margin:0' }, 'โหลดไม่สำเร็จ: ' + errorText(err)));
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
  const owedEl = foldRow('wallet', 'ยอดค้างจ่าย', '10 รอบล่าสุด', owedBody);
  owedEl.details.addEventListener('toggle', () => { if (owedEl.details.open && owedRows == null) loadOwed(); });
  const seasonRow = seasonsRow(() => groupRef(gid));
  const talliesRow = tallyRow(gid, () => groupRef(gid));
  const backup = backupRow(() => groupRef(gid));
  const invite = inviteRow(gid, () => groupRef(gid));
  const band = pageBand(['#/admin', 'ก๊วนทั้งหมด'], 'จัดการก๊วน', null,
    h('a', { class: 'btn block', href: `#/admin/g/${gid}/session/new` }, '+ เปิดรอบใหม่'),
    repeatButton(gid));
  const backRow = band.firstElementChild;   // ดูแลก๊วนเดียว → ไม่มีหน้ารวมให้กลับไป
  const page = h('div', {},
    band,
    h('div', { class: 'sheet' },
      h('h2', {}, 'รอบที่เปิดอยู่'),
      sessionsEl,
      h('h2', {}, 'ก๊วนนี้'),
      h('ul', { class: 'list link-list' },
        linkRow('users', 'สมาชิก', `#/admin/g/${gid}/members`, 'เพิ่ม ระดับมือ ปิดใช้งาน'),
        invite,
        owedEl,
        monthSummaryRow(gid, groupNameOf),
        linkRow('chart', 'สถิติของก๊วน', `#/g/${gid}/stats`),
        linkRow('speaker', 'เสียงเรียก', `#/admin/g/${gid}/voice`, 'สร้างเสียงเรียกชื่อลงคอร์ท และลองฟัง'),
        seasonRow,
        talliesRow,
        backup,
        foldRow('edit', 'ตั้งค่าก๊วน', 'ชื่อ วิธีเก็บเงิน PromptPay จำนวนคนต่อรอบ', h('form', { class: 'stack', onsubmit: save },
          h('label', { class: 'field' }, h('span', {}, 'ชื่อก๊วน'), groupName),
          h('label', { class: 'field' }, h('span', {}, 'เก็บเงินผ่าน'), payVia),
          payViaHint,
          h('label', { class: 'field' },
            h('span', {}, 'เบอร์ PromptPay (มือถือ 10 หลัก — ใช้สร้าง QR รับเงิน)'), phone),
          h('label', { class: 'field' }, h('span', {}, 'จำนวนคนต่อรอบ (ค่าเริ่มต้นตอนเปิดรอบ)'), capacity),
          saveBtn))),
      deleteEl));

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
    backRow.hidden = soleGroup(s) === gid;
    render(deleteEl, s.adminRole === 'owner' && gid !== MAIN
      ? [h('h2', {}, 'ลบก๊วน'),
         h('div', { class: 'card stack' },
           h('p', { class: 'muted small', style: 'margin:0' },
             'ลบก๊วนนี้พร้อมรอบ / สมาชิก / สถิติทั้งหมดของก๊วน และเอาออกจากสิทธิ์ของแอดมินก๊วน · กู้คืนไม่ได้'),
           deleteBtn)]
      : null);
    seasonRow.sync(group);
    talliesRow.sync(group);
    backup.sync(group);
    invite.sync(group);
    if (filledFor !== gid) {
      filledFor = gid;
      groupName.value = group.groupName || '';
      phone.value = group.promptpayPhone || '';
      capacity.value = group.defaultCapacity ?? 12;
      payVia.value = payViaOf(group);
      syncPayVia();
    }
    if (!page.isConnected) render(outlet, page);
    if (!stopSessions) {
      stopSessions = watchOpenSessions(gid,
        (sessions) => render(sessionsEl, sessions.length
          ? h('ul', { class: 'list link-list' }, sessions.map((x) => linkRow('shuttle', ...sessionLines(x, `#/admin/s/${x.id}`))))
          : h('p', { class: 'muted' }, 'ยังไม่มีรอบที่เปิดอยู่')),
        (err) => render(sessionsEl, h('p', { class: 'error' }, errorText(err))));
    }
  });
  return () => { stopState(); stopSessions?.(); };
}
