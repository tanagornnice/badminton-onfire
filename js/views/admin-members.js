// admin: จัดการสมาชิก (เพิ่ม / แก้ชื่อ / ระดับ / ปิดใช้งาน / ลบข้อมูล) และผู้ดูแล (co-admin)
// หลายก๊วน: สมาชิกแยกต่อก๊วน (#/admin/g/:gid/members), co-admin กำหนดก๊วนที่ดูแลได้ (admins/{uid}.groups)
// คนเดียวกันในหลายก๊วน (LINE เดียวกัน): ชื่อ การผูก LINE เครื่อง โปรไฟล์ ตัวในสนาม แก้ครั้งเดียวมีผลทุกก๊วนที่แอดมินคนนี้ดูแล; ระดับ/ปิดใช้งาน/ลบข้อมูล เฉพาะก๊วนนี้
// LIFF (phase 2 ข้อ 1): ดูว่าใครผูกชื่อกับ LINE แล้ว + ยกเลิกการผูก (ผูกผิดคน / เปลี่ยนบัญชี LINE)
import { errorText } from '../error-text.js';
import {
  db, collection, doc, addDoc, setDoc, updateDoc, deleteDoc, deleteField, onSnapshot, serverTimestamp, writeBatch,
} from '../firebase.js';
import { getState, subscribe, setCurrentGroup } from '../state.js';
import { MAIN, canAdminGroup, groupTitle, inGroup, roleName } from '../groups.js';
import { watchAllMembers } from '../data.js';
import { leftIn, managedDocs, renameError, scopeText } from '../person-admin.js';
import { addFromOthers } from './admin-add-others.js';
import { clearDevices } from '../device-data.js';
import { lockJoin } from '../join-data.js';
import { noGroupAccess } from './admin.js';
import { pageBand } from './page.js';
import { byThaiName } from '../names.js';
import { icon } from '../icons.js';
import { h, render, toast, attempt } from '../dom.js';
import { LEVELS, NAME_MAX, validateMemberName, validateUid } from '../validate.js';
import { askConfirm, askText } from '../dialogs.js';
import { clearProfile, saveFigure } from '../profile-data.js';
import { FIGURES, hasFigure } from '../figure.js';
import { blockedText, isRemoved, removeBody } from '../member-remove.js';
import { checkRemove, removeMember } from '../member-remove-data.js';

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
  let all = [];       // ทุกก๊วน (หาชื่อของคนเดียวกัน)
  let members = [];   // ก๊วนนี้
  const titleOf = (id) => groupTitle(getState().groups?.find((g) => g.id === id));
  /** ชื่อของคนนี้ทุกก๊วนที่ฉันดูแล */
  const samePerson = (m) => managedDocs(all, m, (g) => canAdminGroup(getState(), g));
  const withScope = (docs, body) => [body, scopeText(docs, titleOf)].filter(Boolean).join('\n\n');
  const updateAll = (docs, change) => {
    const b = writeBatch(db);
    for (const d of docs) b.update(doc(db, 'members', d.id), change);
    return b.commit();
  };
  const othersEl = addFromOthers(gid);
  const opened = new Set();   // แถวที่กางอยู่ (รายชื่อวาดใหม่ทุกครั้งที่ข้อมูลเปลี่ยน)
  const listEl = h('ul', { class: 'list link-list' });
  const countEl = h('p', { class: 'band-sub' });
  const goneEl = h('p', { class: 'muted small' });
  let removing = null;   // กำลังลบข้อมูลของใคร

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
    const next = await askText({ title: `แก้ชื่อ "${m.name}"`, body: withScope(samePerson(m)), label: 'ชื่อใหม่', value: m.name, maxLength: 30 });
    if (next == null) return;
    const docs = samePerson(m);
    if (docs.every((d) => d.name === next.trim())) return;
    const error = renameError(all, docs, next, titleOf);
    if (error) return toast(error, 'error');
    attempt(() => updateAll(docs, { name: next.trim() }), 'แก้ชื่อแล้ว');
  }

  async function unbindLine(m) {
    if (!(await askConfirm({
      title: `ยกเลิกการผูก LINE ของ "${m.name}"?`,
      body: withScope(samePerson(m), 'เจ้าของชื่อต้องเปิดลิงก์ใน LINE แล้วเลือกชื่อใหม่อีกครั้ง'), ok: 'ยกเลิกการผูก', cancel: 'ไม่ยกเลิก', danger: true,
    }))) return;
    attempt(() => updateAll(samePerson(m), { lineKey: deleteField(), uids: deleteField() }), `ยกเลิกการผูก LINE ของ ${m.name} แล้ว`);
  }

  async function resetDevices(m) {
    if (!(await askConfirm({
      title: `ล้างเครื่องของ "${m.name}"?`,
      body: withScope(samePerson(m), 'ใช้เมื่อเจ้าของชื่อเปลี่ยนมือถือหรือเครื่องเดิมใช้ไม่ได้แล้ว — เครื่องแรกที่เปิดลิงก์ใน LINE หลังจากนี้จะได้ใช้ชื่อนี้'),
      ok: 'ล้างเครื่อง', danger: true,
    }))) return;
    attempt(() => clearDevices(samePerson(m).map((d) => d.id)), `ล้างเครื่องของ ${m.name} แล้ว`);
  }

  async function resetProfile(m) {
    if (!(await askConfirm({
      title: `ล้างโปรไฟล์ของ "${m.name}"?`,
      body: withScope(samePerson(m), 'รูปและข้อมูลที่สมาชิกใส่ไว้จะถูกลบถาวร'), ok: 'ล้างโปรไฟล์', danger: true,
    }))) return;
    attempt(() => clearProfile(samePerson(m).map((d) => d.id)), `ล้างโปรไฟล์ของ ${m.name} แล้ว`);
  }

  /** เข้าร่วมเอง: ตั้งหรือยืนยันระดับแล้ว = ตรวจแล้ว ป้ายหาย */
  const setLevel = (m, level) => attempt(
    () => updateDoc(doc(db, 'members', m.id), { level, ...(m.joinedFrom ? { joinedFrom: deleteField() } : {}) }),
    `${m.name}: ระดับ ${LEVELS[level]}`);

  /** ปิดใช้งานแล้ว เจ้าตัวต้องเข้าร่วมเองซ้ำไม่ได้ */
  const setActive = (m, active) => attempt(() => {
    const b = writeBatch(db);
    b.update(doc(db, 'members', m.id), { active });
    if (!active) lockJoin(b, m);
    return b.commit();
  }, active ? `เปิดใช้งาน ${m.name} แล้ว` : `ปิดใช้งาน ${m.name} แล้ว`);

  async function removeData(m) {
    if (removing) return;
    removing = m.id; drawList();
    let plan = null;
    if (await attempt(async () => { plan = await checkRemove(m, members); })) {
      const blocked = blockedText(plan);
      if (blocked) toast(blocked, 'error');
      else if (await askConfirm({ title: `ลบข้อมูลของ "${m.name}"?`, body: [removeBody(plan), leftIn(all, m, titleOf)].filter(Boolean).join('\n\n'), ok: 'ลบข้อมูล', danger: true })) {
        await attempt(async () => toast(`ลบข้อมูลแล้ว ผลเกมเก่าอยู่ในชื่อ ${await removeMember(m, members)}`));
      }
    }
    removing = null; drawList();
  }

  function drawList() {
    const here = members.filter((m) => !isRemoved(m));
    const gone = members.length - here.length;
    const fresh = (m) => (m.active && m.joinedFrom ? 1 : 0);   // เข้าร่วมเอง ยังไม่ตรวจระดับ → ขึ้นก่อน
    const sorted = here.sort((a, b) => (b.active - a.active) || fresh(b) - fresh(a) || byThaiName(a, b));
    const joined = here.filter(fresh).length;
    const active = here.filter((m) => m.active).length;
    const bound = here.filter((m) => m.lineKey).length;
    goneEl.textContent = gone ? `อดีตสมาชิก ${gone} คน ลบข้อมูลแล้ว` : '';
    countEl.textContent = `ทั้งหมด ${here.length} คน · ใช้งาน ${active} คน`
      + (bound ? ` · ผูก LINE แล้ว ${bound} คน` : '')
      + (joined ? ` · เข้าร่วมเอง ${joined} คน รอตรวจระดับ` : '');
    render(listEl, sorted.length === 0
      ? h('li', { class: 'muted' }, 'ยังไม่มีสมาชิก')
      : sorted.map((m) => h('li', { class: m.active ? '' : 'inactive' }, h('details', {
          class: 'fold-row', open: opened.has(m.id),
          ontoggle: (e) => (e.target.open ? opened.add(m.id) : opened.delete(m.id)),
        },
          h('summary', { class: 'link-row' },
            h('span', { class: 'grow' }, h('span', { class: 'name' }, m.name), fresh(m) ? [' ', h('span', { class: 'pill info joined-tag' }, 'เข้าร่วมเอง')] : null),
            h('span', { class: 'muted small q-meta' },
              [m.active ? null : 'ปิดใช้งาน', m.lineKey ? 'LINE' : null, m.uids?.length ? `${m.uids.length} เครื่อง` : null, LEVELS[m.level] || '-'].filter(Boolean).join(' · ')),
            icon('chevron')),
          h('div', { class: 'fold-body row' },
            fresh(m) ? h('p', { class: 'muted small joined-note' }, 'เข้าร่วมเองผ่านลิงก์เชิญ ระดับคัดลอกมาจากก๊วนเดิม เลือกระดับใหม่ หรือกด “ระดับถูกแล้ว”') : null,
            levelSelect(m.level, {
              class: 'compact',
              'aria-label': `ระดับของ ${m.name}`,
              onchange: (e) => setLevel(m, Number(e.target.value)),
            }),
            fresh(m) ? h('button', { class: 'btn small', type: 'button', onclick: () => setLevel(m, m.level) }, 'ระดับถูกแล้ว') : null,
            h('select', {
              class: 'compact',
              'aria-label': `ตัวในสนามของ ${m.name}`,
              onchange: (e) => attempt(() => saveFigure(samePerson(m).map((d) => d.id), e.target.value), `${m.name}: ตัว${FIGURES[e.target.value]}`),
            },
              hasFigure(m) ? null : h('option', { value: '', disabled: true, selected: true }, 'เลือกตัวในสนาม'),
              Object.entries(FIGURES).map(([v, label]) => h('option', { value: v, selected: v === m.figure }, `ตัว${label}`))),
            h('button', { class: 'btn small secondary', type: 'button', onclick: () => rename(m) }, 'แก้ชื่อ'),
            h('button', {
              class: `btn small ${m.active ? 'danger' : 'secondary'}`,
              type: 'button',
              onclick: () => setActive(m, !m.active),
            }, m.active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'),
            m.lineKey
              ? h('button', { class: 'btn small secondary', type: 'button', onclick: () => unbindLine(m) }, 'ยกเลิกการผูก LINE')
              : null,
            m.uids?.length
              ? h('button', { class: 'btn small secondary', type: 'button', onclick: () => resetDevices(m) }, 'ล้างเครื่อง')
              : null,
            m.profile
              ? h('button', { class: 'btn small danger', type: 'button', onclick: () => resetProfile(m) }, 'ล้างโปรไฟล์')
              : null,
            h('button', { class: 'btn small danger', type: 'button', disabled: removing != null, onclick: () => removeData(m) },
              removing === m.id ? 'รอสักครู่…' : 'ลบข้อมูลสมาชิก'),
          )))),
    );
  }

  render(outlet,
    pageBand([`#/admin/g/${gid}`, 'จัดการก๊วน'], 'สมาชิก', null, countEl),
    h('div', { class: 'sheet' },
      h('form', { class: 'card stack', onsubmit: add },
        h('h2', {}, 'เพิ่มสมาชิก'),
        h('label', { class: 'field' }, h('span', {}, 'ชื่อ (ห้ามมีช่องว่าง)'), nameInput),
        h('label', { class: 'field' }, h('span', {}, 'ระดับมือ'), newLevel),
        addBtn),
      othersEl,
      h('h2', {}, 'รายชื่อสมาชิก'),
      h('p', { class: 'muted small', style: 'margin:0' }, 'แตะชื่อเพื่อแก้ชื่อ ระดับมือ ตัวหญิง/ชายในสนาม ปิดใช้งาน หรือลบข้อมูล'),
      listEl,
      goneEl,
      h('p', { class: 'muted small' }, 'ปิดใช้งาน = ลงชื่อเองไม่ได้ แต่ข้อมูลเดิมยังอยู่'),
      h('p', { class: 'muted small' },
        'ลบข้อมูลสมาชิก = ลบชื่อ รูป และการผูก LINE ถาวร ผลเกมเก่ายังอยู่ในชื่อ “อดีตสมาชิก” ใช้เมื่อเจ้าของชื่อขอลบ'),
      h('p', { class: 'muted small' }, 'ปิดใช้งานหรือลบข้อมูลแล้ว เจ้าตัวเข้าร่วมเองซ้ำผ่านลิงก์เชิญไม่ได้ จนกว่าแอดมินจะเปิดใช้งานหรือเพิ่มให้ใหม่'),
      h('p', { class: 'muted small' },
        'LINE = สมาชิกผูกชื่อกับบัญชี LINE แล้ว (เลือกชื่ออื่นเองไม่ได้) · ผูกผิดคน → กด "ยกเลิกการผูก LINE" แล้วให้เจ้าของชื่อเลือกใหม่')),
  );
  drawList();

  return watchAllMembers(
    (list) => { all = list; members = list.filter(inGroup(gid)); drawList(); othersEl.update(list); },
    (err) => toast('โหลดสมาชิกไม่สำเร็จ: ' + errorText(err), 'error'),
  );
}

// ---------------- ผู้ดูแล (co-admin) ----------------
export function adminAdminsView(outlet) {
  const me = getState();
  const isOwner = me.adminRole === 'owner';
  let admins = [];
  const listEl = h('ul', { class: 'list' });

  const uidInput = h('input', { type: 'text', placeholder: 'รหัสบัญชี', autocomplete: 'off', spellcheck: false });
  const nameInput = h('input', { type: 'text', maxlength: NAME_MAX, placeholder: 'ชื่อเรียก' });
  const roleSelect = h('select', { onchange: () => drawGroupPick() },
    h('option', { value: 'coadmin' }, 'แอดมินก๊วน (ดูแลเฉพาะก๊วนที่เลือก)'),
    h('option', { value: 'owner' }, 'แอดมินหลัก (ทุกก๊วน + เพิ่ม/ลบแอดมินได้)'),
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
    if (!next.length) { toast('แอดมินก๊วนต้องดูแลอย่างน้อย 1 ก๊วน (ถ้าไม่ให้ดูแลแล้ว กดลบแทน)', 'error'); drawList(); return; }
    attempt(() => updateDoc(doc(db, 'admins', a.id), { groups: next }), `${a.name}: อัปเดตก๊วนที่ดูแลแล้ว`);
  }

  async function add(e) {
    e.preventDefault();
    const error = validateUid(uidInput.value, admins) || (nameInput.value.trim() ? null : 'กรุณาใส่ชื่อเรียก');
    if (error) return toast(error, 'error');
    const coadmin = roleSelect.value === 'coadmin';
    if (coadmin && !newGroups.length) return toast('เลือกก๊วนที่แอดมินคนนี้จะดูแลอย่างน้อย 1 ก๊วน', 'error');
    const ok = await attempt(() => setDoc(doc(db, 'admins', uidInput.value.trim()), {
      name: nameInput.value.trim(),
      role: roleSelect.value,
      ...(coadmin ? { groups: newGroups } : {}),
    }), 'เพิ่มแอดมินแล้ว');
    if (ok) { uidInput.value = ''; nameInput.value = ''; roleSelect.value = 'coadmin'; newGroups = [MAIN]; drawGroupPick(); }
  }

  async function remove(a) {
    if (!(await askConfirm({ title: `ลบ "${a.name}" ออกจากแอดมิน?`, body: 'คนนี้จะจัดการก๊วนไม่ได้อีก', ok: 'ลบแอดมิน', danger: true }))) return;
    attempt(() => deleteDoc(doc(db, 'admins', a.id)), `ลบ ${a.name} แล้ว`);
  }

  function drawList() {
    const sorted = [...admins].sort((a, b) => (a.role === 'owner' ? -1 : 1) - (b.role === 'owner' ? -1 : 1));
    render(listEl, sorted.map((a) => h('li', {},
      h('div', { class: 'row between' },
        h('span', { class: 'grow' },
          h('span', { class: 'name' }, a.name || '(ไม่มีชื่อ)'), ' ',
          h('span', { class: `pill ${a.role === 'owner' ? 'ok' : ''}` }, roleName(a.role)),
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
    pageBand(['#/admin', 'ก๊วนทั้งหมด'], 'แอดมิน'),
    h('div', { class: 'sheet' }, h('div', { class: 'card' }, listEl),
    isOwner
      ? h('form', { class: 'card stack', onsubmit: add },
          h('h2', {}, 'เพิ่มแอดมิน'),
          h('p', { class: 'muted small' },
            'ให้คนที่จะเพิ่ม เปิดเมนูโปรไฟล์ → เข้าสู่ระบบสำหรับแอดมิน (Google) → เปิดหน้า "สถานะระบบ" → คัดลอกรหัสบัญชีส่งมาให้'),
          h('label', { class: 'field' }, h('span', {}, 'รหัสบัญชี'), uidInput),
          h('label', { class: 'field' }, h('span', {}, 'ชื่อเรียก'), nameInput),
          h('label', { class: 'field' }, h('span', {}, 'สิทธิ์'), roleSelect),
          groupPickEl,
          h('button', { class: 'btn', type: 'submit' }, 'เพิ่มแอดมิน'),
        )
      : h('p', { class: 'muted small' }, 'เฉพาะแอดมินหลักเท่านั้นที่เพิ่ม/ลบแอดมินได้')),
  );

  const stopAdmins = onSnapshot(
    collection(db, 'admins'),
    (snap) => { admins = snap.docs.map((d) => ({ id: d.id, ...d.data() })); drawList(); },
    (err) => toast('โหลดรายชื่อแอดมินไม่สำเร็จ: ' + errorText(err), 'error'),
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
