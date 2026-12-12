// admin: จัดการสมาชิก (เพิ่ม / แก้ชื่อ / ระดับ / ปิดใช้งาน) และผู้ดูแล (co-admin)
import {
  db, collection, doc, addDoc, setDoc, updateDoc, deleteDoc, onSnapshot, serverTimestamp,
} from '../firebase.js';
import { getState } from '../state.js';
import { h, render, toast, attempt } from '../dom.js';
import { LEVELS, NAME_MAX, validateMemberName, validateUid } from '../validate.js';

const byThaiName = (a, b) => a.name.localeCompare(b.name, 'th');

function levelSelect(value, props = {}) {
  return h('select', props,
    Object.entries(LEVELS).map(([v, label]) =>
      h('option', { value: v, selected: Number(v) === Number(value) }, `${v} = ${label}`)),
  );
}

// ---------------- สมาชิก ----------------
export function adminMembersView(outlet) {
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
      name: nameInput.value.trim(),
      level: Number(newLevel.value),
      active: true,
      createdAt: serverTimestamp(),
    }), `เพิ่ม "${nameInput.value.trim()}" แล้ว`);
    addBtn.disabled = false;
    if (ok) { nameInput.value = ''; nameInput.focus(); }
  }

  function rename(m) {
    const next = prompt(`แก้ชื่อ "${m.name}" เป็น`, m.name);
    if (next == null || next.trim() === m.name) return;
    const error = validateMemberName(next, members, m.id);
    if (error) return toast(error, 'error');
    attempt(() => updateDoc(doc(db, 'members', m.id), { name: next.trim() }), 'แก้ชื่อแล้ว');
  }

  function drawList() {
    const sorted = [...members].sort((a, b) => (b.active - a.active) || byThaiName(a, b));
    const active = members.filter((m) => m.active).length;
    countEl.textContent = `ทั้งหมด ${members.length} คน · ใช้งาน ${active} คน`;
    render(listEl, sorted.length === 0
      ? h('li', { class: 'muted' }, 'ยังไม่มีสมาชิก')
      : sorted.map((m) => h('li', { class: m.active ? '' : 'inactive' },
          h('div', { class: 'row between' },
            h('span', { class: 'name grow' }, m.name, m.active ? null : h('span', { class: 'pill small' }, ' ปิดใช้งาน')),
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
          ),
        )),
    );
  }

  render(outlet,
    h('p', {}, h('a', { href: '#/admin' }, '‹ จัดการก๊วน')),
    h('h1', {}, 'สมาชิก'),
    h('form', { class: 'card stack', onsubmit: add },
      h('label', { class: 'field' }, h('span', {}, 'ชื่อ (ห้ามมีช่องว่าง)'), nameInput),
      h('label', { class: 'field' }, h('span', {}, 'ระดับมือ'), newLevel),
      addBtn,
    ),
    h('div', { class: 'card' }, countEl, listEl),
    h('p', { class: 'muted small' },
      'ปิดใช้งาน = ลงชื่อเองไม่ได้ แต่ข้อมูลเดิมยังอยู่ (ไม่มีปุ่มลบ เพื่อไม่ให้ประวัติรอบเก่าเสีย)'),
  );
  drawList();

  return onSnapshot(
    collection(db, 'members'),
    (snap) => { members = snap.docs.map((d) => ({ id: d.id, ...d.data() })); drawList(); },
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
  const roleSelect = h('select', {},
    h('option', { value: 'coadmin' }, 'co-admin'),
    h('option', { value: 'owner' }, 'owner (เพิ่ม/ลบผู้ดูแลได้)'),
  );

  async function add(e) {
    e.preventDefault();
    const error = validateUid(uidInput.value, admins) || (nameInput.value.trim() ? null : 'กรุณาใส่ชื่อเรียก');
    if (error) return toast(error, 'error');
    const ok = await attempt(() => setDoc(doc(db, 'admins', uidInput.value.trim()), {
      name: nameInput.value.trim(),
      role: roleSelect.value,
    }), 'เพิ่มผู้ดูแลแล้ว');
    if (ok) { uidInput.value = ''; nameInput.value = ''; roleSelect.value = 'coadmin'; }
  }

  function remove(a) {
    if (!confirm(`ลบ "${a.name}" ออกจากผู้ดูแล?`)) return;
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
      h('div', { class: 'muted small' }, h('code', {}, a.id)),
    )));
  }

  render(outlet,
    h('p', {}, h('a', { href: '#/admin' }, '‹ จัดการก๊วน')),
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
          h('button', { class: 'btn', type: 'submit' }, 'เพิ่มผู้ดูแล'),
        )
      : h('p', { class: 'muted small' }, 'เฉพาะ owner เท่านั้นที่เพิ่ม/ลบผู้ดูแลได้'),
  );

  return onSnapshot(
    collection(db, 'admins'),
    (snap) => { admins = snap.docs.map((d) => ({ id: d.id, ...d.data() })); drawList(); },
    (err) => toast('โหลดรายชื่อผู้ดูแลไม่สำเร็จ: ' + err.message, 'error'),
  );
}
