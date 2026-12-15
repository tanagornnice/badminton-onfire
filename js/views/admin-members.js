// admin: จัดการสมาชิก (เพิ่ม / แก้ชื่อ / ระดับ / ปิดใช้งาน) และผู้ดูแล (co-admin)
// หลายก๊วน: สมาชิกแยกต่อก๊วน (#/admin/g/:gid/members), co-admin กำหนดก๊วนที่ดูแลได้ (admins/{uid}.groups)
// LIFF (phase 2 ข้อ 1): ดูว่าใครผูกชื่อกับ LINE แล้ว + ยกเลิกการผูก (ผูกผิดคน / เปลี่ยนบัญชี LINE)
import {
  db, collection, doc, addDoc, setDoc, updateDoc, deleteDoc, deleteField, onSnapshot, serverTimestamp,
} from '../firebase.js';
import { getState, subscribe, setCurrentGroup } from '../state.js';
import { MAIN, canAdminGroup, groupTitle } from '../groups.js';
import { watchMembers } from '../data.js';
import { noGroupAccess } from './admin.js';
import { h, render, toast, attempt } from '../dom.js';
import { LEVELS, NAME_MAX, validateMemberName, validateUid } from '../validate.js';
import { askConfirm, askText } from '../dialogs.js';
import { clearProfile } from '../profile-data.js';

const byThaiName = (a, b) => a.name.localeCompare(b.name, 'th');

function levelSelect(value, props = {}) {
  return h('select', props,
    Object.entries(LEVELS).map(([v, label]) =>
      h('option', { value: v, selected: Number(v) === Number(value) }, `${v} = ${label}`)),
  );
}

// ---------------- สมาชิก ----------------
export function adminMembersView(outlet, { gid }) {
  const box = h('div');
  let inner = null;
  const stopState = subscribe((s) => {
    if (!s.groups) return render(outlet, h('p', { class: 'muted center' }, 'กำลังโหลด…'));
    const group = s.groups.find((g) => g.id === gid);
    if (!group || !canAdminGroup(s, gid)) {
      inner?.(); inner = null;
      return render(outlet, noGroupAccess(group ? gid : null));
    }
    setCurrentGroup(gid);
    if (!inner) { render(outlet, box); inner = membersPage(box, gid, group); }
  });
  return () => { stopState(); inner?.(); };
}

function membersPage(outlet, gid, group) {
  let members = [];
  const listEl = h('ul', { class: 'list' });
  const countEl = h('span', { class: 'muted small' });

  const nameInput = h('input', { type: 'text', maxlength: NAME_MAX, placeholder: 'ชื่อ (ให้ตรงกับที่ใช้ใน LINE)' });
  const newLevel = levelSelect(2);
  const addBtn = h('button', { class: 'btn', type: 'submit' }, 'เพิ่มสมาชิก');

  async function add(e) {
    e.preventDefault();
    const error = validateMemberName(nameInput.value, members);
    if (error) return toast(error, 'error');
    addBtn.disabled = true;
    const ok = await attempt(() => addDoc(collection(db, 'members'), {
      groupId: gid,
      name: nameInput.value.trim(),
      level: Number(newLevel.value),
      active: true,
      createdAt: serverTimestamp(),
    }), `เพิ่ม "${nameInput.value.trim()}" แล้ว`);
    addBtn.disabled = false;
    if (ok) { nameInput.value = ''; nameInput.focus(); }
  }

  async function rename(m) {
    const next = await askText({ title: `แก้ชื่อ "${m.name}"`, label: 'ชื่อใหม่', value: m.name, maxLength: 30 });
    if (next == null || next.trim() === m.name) return;
    const error = validateMemberName(next, members, m.id);
    if (error) return toast(error, 'error');
    attempt(() => updateDoc(doc(db, 'members', m.id), { name: next.trim() }), 'แก้ชื่อแล้ว');
  }

  async function unbindLine(m) {
    if (!(await askConfirm({
      title: `ยกเลิกการผูก LINE ของ "${m.name}"?`,
      body: 'เจ้าของชื่อต้องเปิดลิงก์ใน LINE แล้วเลือกชื่อใหม่อีกครั้ง', ok: 'ยกเลิกการผูก', cancel: 'ไม่ยกเลิก', danger: true,
    }))) return;
    attempt(() => updateDoc(doc(db, 'members', m.id), { lineKey: deleteField() }), `ยกเลิกการผูก LINE ของ ${m.name} แล้ว`);
  }

  async function resetProfile(m) {
    if (!(await askConfirm({
      title: `ล้างโปรไฟล์ของ "${m.name}"?`,
      body: 'รูปและข้อมูลที่สมาชิกใส่ไว้จะถูกลบถาวร', ok: 'ล้างโปรไฟล์', danger: true,
    }))) return;
    attempt(() => clearProfile(m.id), `ล้างโปรไฟล์ของ ${m.name} แล้ว`);
  }

  function drawList() {
    const sorted = [...members].sort((a, b) => (b.active - a.active) || byThaiName(a, b));
    const active = members.filter((m) => m.active).length;
    const bound = members.filter((m) => m.lineKey).length;
    countEl.textContent = `ทั้งหมด ${members.length} คน · ใช้งาน ${active} คน`
      + (bound ? ` · ผูก LINE แล้ว ${bound} คน` : '');
    render(listEl, sorted.length === 0
      ? h('li', { class: 'muted' }, 'ยังไม่มีสมาชิก')
      : sorted.map((m) => h('li', { class: m.active ? '' : 'inactive' },
          h('div', { class: 'row between' },
            h('span', { class: 'name grow' }, m.name,
              m.active ? null : h('span', { class: 'pill small' }, ' ปิดใช้งาน'),
              m.lineKey ? [' ', h('span', { class: 'pill ok small' }, 'LINE')] : null),
            levelSelect(m.level, {
              class: 'compact',
              'aria-label': `ระดับของ ${m.name}`,
              onchange: (e) => attempt(
                () => updateDoc(doc(db, 'members', m.id), { level: Number(e.target.value) }),
                `${m.name}: ระดับ ${LEVELS[e.target.value]}`),
            }),
          ),
          h('div', { class: 'row', style: 'margin-top:6px' },
            h('button', { class: 'btn small secondary', type: 'button', onclick: () => rename(m) }, 'แก้ชื่อ'),
            h('button', {
              class: `btn small ${m.active ? 'danger' : 'secondary'}`,
              type: 'button',
              onclick: () => attempt(
                () => updateDoc(doc(db, 'members', m.id), { active: !m.active }),
                m.active ? `ปิดใช้งาน ${m.name} แล้ว` : `เปิดใช้งาน ${m.name} แล้ว`),
            }, m.active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'),
            m.lineKey
              ? h('button', { class: 'btn small secondary', type: 'button', onclick: () => unbindLine(m) }, 'ยกเลิกการผูก LINE')
              : null,
            m.profile
              ? h('button', { class: 'btn small danger', type: 'button', onclick: () => resetProfile(m) }, 'ล้างโปรไฟล์')
              : null,
          ),
        )),
    );
  }

  render(outlet,
    h('p', {}, h('a', { href: `#/admin/g/${gid}`, class: 'back' }, '‹ จัดการก๊วน')),
    h('h1', {}, 'สมาชิก'),
    h('p', { class: 'muted', style: 'margin-top:-6px' }, groupTitle(group)),
    h('form', { class: 'card stack', onsubmit: add },
      h('label', { class: 'field' }, h('span', {}, 'ชื่อ (ห้ามมีช่องว่าง)'), nameInput),
      h('label', { class: 'field' }, h('span', {}, 'ระดับมือ'), newLevel),
      addBtn,
    ),
    h('div', { class: 'card' }, countEl, listEl),
    h('p', { class: 'muted small' },
      'ปิดใช้งาน = ลงชื่อเองไม่ได้ แต่ข้อมูลเดิมยังอยู่ (ไม่มีปุ่มลบ เพื่อไม่ให้ประวัติรอบเก่าเสีย)'),
    h('p', { class: 'muted small' },
      'LINE = สมาชิกผูกชื่อกับบัญชี LINE แล้ว (เลือกชื่ออื่นเองไม่ได้) · ผูกผิดคน → กด "ยกเลิกการผูก LINE" แล้วให้เจ้าของชื่อเลือกใหม่'),
  );
  drawList();

  return watchMembers(gid,
    (list) => { members = list; drawList(); },
    (err) => toast('โหลดสมาชิกไม่สำเร็จ: ' + err.message, 'error'),
  );
}

// ---------------- ผู้ดูแล (co-admin) ----------------
export function adminAdminsView(outlet) {
  const me = getState();
  const isOwner = me.adminRole === 'owner';
  let admins = [];
  const listEl = h('ul', { class: 'list' });

  const uidInput = h('input', { type: 'text', placeholder: 'UID', autocomplete: 'off', spellcheck: false });
  const nameInput = h('input', { type: 'text', maxlength: NAME_MAX, placeholder: 'ชื่อเรียก' });
  const roleSelect = h('select', { onchange: () => drawGroupPick() },
    h('option', { value: 'coadmin' }, 'co-admin (ดูแลเฉพาะก๊วนที่เลือก)'),
    h('option', { value: 'owner' }, 'owner (ทุกก๊วน + เพิ่ม/ลบผู้ดูแลได้)'),
  );
  // ก๊วนที่ co-admin ใหม่จะดูแล (ค่าเริ่มต้น: ก๊วนแรก)
  let newGroups = [MAIN];
  const groupPickEl = h('div');
  const groupsList = () => getState().groups || [];
  const nameOfGroup = (gid) => groupTitle(groupsList().find((g) => g.id === gid)) + (groupsList().some((g) => g.id === gid) ? '' : ` (${gid})`);
  const adminGroups = (a) => (Array.isArray(a.groups) ? a.groups : [MAIN]);

  /** เช็คบ็อกซ์เลือกก๊วน — ใช้ทั้งตอนเพิ่ม และตอนแก้ co-admin ที่มีอยู่ */
  function groupChecks(selected, onToggle) {
    return h('div', { class: 'group-checks' }, groupsList().map((g) => h('label', { class: 'paid-toggle' },
      h('input', { type: 'checkbox', checked: selected.includes(g.id), onchange: (e) => onToggle(g.id, e.target.checked) }),
      groupTitle(g))));
  }
  function drawGroupPick() {
    render(groupPickEl, roleSelect.value === 'coadmin'
      ? h('div', { class: 'field' }, h('span', {}, 'ดูแลก๊วน'),
          groupChecks(newGroups, (gid, on) => {
            newGroups = on ? [...new Set([...newGroups, gid])] : newGroups.filter((x) => x !== gid);
          }))
      : null);
  }
  function setGroups(a, gid, on) {
    const next = on ? [...new Set([...adminGroups(a), gid])] : adminGroups(a).filter((x) => x !== gid);
    if (!next.length) { toast('co-admin ต้องดูแลอย่างน้อย 1 ก๊วน (ถ้าไม่ให้ดูแลแล้ว กดลบแทน)', 'error'); drawList(); return; }
    attempt(() => updateDoc(doc(db, 'admins', a.id), { groups: next }), `${a.name}: อัปเดตก๊วนที่ดูแลแล้ว`);
  }

  async function add(e) {
    e.preventDefault();
    const error = validateUid(uidInput.value, admins) || (nameInput.value.trim() ? null : 'กรุณาใส่ชื่อเรียก');
    if (error) return toast(error, 'error');
    const coadmin = roleSelect.value === 'coadmin';
    if (coadmin && !newGroups.length) return toast('เลือกก๊วนที่ co-admin จะดูแลอย่างน้อย 1 ก๊วน', 'error');
    const ok = await attempt(() => setDoc(doc(db, 'admins', uidInput.value.trim()), {
      name: nameInput.value.trim(),
      role: roleSelect.value,
      ...(coadmin ? { groups: newGroups } : {}),
    }), 'เพิ่มผู้ดูแลแล้ว');
    if (ok) { uidInput.value = ''; nameInput.value = ''; roleSelect.value = 'coadmin'; newGroups = [MAIN]; drawGroupPick(); }
  }

  async function remove(a) {
    if (!(await askConfirm({ title: `ลบ "${a.name}" ออกจากผู้ดูแล?`, body: 'คนนี้จะจัดการก๊วนไม่ได้อีก', ok: 'ลบผู้ดูแล', danger: true }))) return;
    attempt(() => deleteDoc(doc(db, 'admins', a.id)), `ลบ ${a.name} แล้ว`);
  }

  function drawList() {
    const sorted = [...admins].sort((a, b) => (a.role === 'owner' ? -1 : 1) - (b.role === 'owner' ? -1 : 1));
    render(listEl, sorted.map((a) => h('li', {},
      h('div', { class: 'row between' },
        h('span', { class: 'grow' },
          h('span', { class: 'name' }, a.name || '(ไม่มีชื่อ)'), ' ',
          h('span', { class: `pill ${a.role === 'owner' ? 'ok' : ''}` }, a.role === 'owner' ? 'owner' : 'co-admin'),
          a.id === me.user?.uid ? h('span', { class: 'muted small' }, ' (คุณ)') : null,
        ),
        isOwner && a.id !== me.user?.uid
          ? h('button', { class: 'btn small danger', type: 'button', onclick: () => remove(a) }, 'ลบ')
          : null,
      ),
      a.role === 'owner'
        ? h('div', { class: 'muted small' }, 'ดูแลทุกก๊วน')
        : isOwner && groupsList().length > 1
          ? groupChecks(adminGroups(a), (gid, on) => setGroups(a, gid, on))
          : h('div', { class: 'muted small' }, 'ดูแล: ', adminGroups(a).map(nameOfGroup).join(', ')),
      h('div', { class: 'muted small' }, h('code', {}, a.id)),
    )));
  }

  render(outlet,
    h('p', {}, h('a', { href: '#/admin', class: 'back' }, '‹ ก๊วนทั้งหมด')),
    h('h1', {}, 'ผู้ดูแล'),
    h('div', { class: 'card' }, listEl),
    isOwner
      ? h('form', { class: 'card stack', onsubmit: add },
          h('h2', { style: 'margin-top:0' }, 'เพิ่มผู้ดูแล'),
          h('p', { class: 'muted small' },
            'ให้คนที่จะเพิ่ม เปิดแอป → กดปุ่ม Admin → เข้าระบบด้วย Google → คัดลอก UID ที่หน้าแรกส่งมาให้'),
          h('label', { class: 'field' }, h('span', {}, 'UID'), uidInput),
          h('label', { class: 'field' }, h('span', {}, 'ชื่อเรียก'), nameInput),
          h('label', { class: 'field' }, h('span', {}, 'สิทธิ์'), roleSelect),
          groupPickEl,
          h('button', { class: 'btn', type: 'submit' }, 'เพิ่มผู้ดูแล'),
        )
      : h('p', { class: 'muted small' }, 'เฉพาะ owner เท่านั้นที่เพิ่ม/ลบผู้ดูแลได้'),
  );

  const stopAdmins = onSnapshot(
    collection(db, 'admins'),
    (snap) => { admins = snap.docs.map((d) => ({ id: d.id, ...d.data() })); drawList(); },
    (err) => toast('โหลดรายชื่อผู้ดูแลไม่สำเร็จ: ' + err.message, 'error'),
  );
  // รายชื่อก๊วนมาทีหลังได้ → วาดตัวเลือกก๊วนใหม่
  let groupsSeen = null;
  const stopState = subscribe((st) => {
    if (st.groups === groupsSeen) return;
    groupsSeen = st.groups;
    drawGroupPick();
    drawList();
  });
  return () => { stopAdmins(); stopState(); };
}
