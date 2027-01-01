// แอดมิน: เพิ่มคนจากก๊วนอื่นที่ตัวเองดูแล (แถวพับในหน้าสมาชิก) — ติ๊กหลายคนพร้อมกัน ไม่ต้องพิมพ์ชื่อใหม่
import { db, collection, doc, serverTimestamp, writeBatch } from '../firebase.js';
import { getState } from '../state.js';
import { canAdminGroup, groupTitle } from '../groups.js';
import { h, render, toast, attempt } from '../dom.js';
import { LEVELS } from '../validate.js';
import { addablePeople, sameNamePicked } from '../person-admin.js';
import { copyMember } from '../person.js';
import { avatar } from './avatar.js';
import { foldRow } from './page.js';

/** @returns {HTMLElement & {update:(members:object[]) => void}} ul ที่ซ่อนเองถ้าดูแลก๊วนเดียว */
export function addFromOthers(gid) {
  let all = [];
  let busy = false;
  const picked = new Set();
  const search = h('input', { type: 'search', placeholder: 'พิมพ์ค้นหาชื่อ…', 'aria-label': 'ค้นหาชื่อ', autocomplete: 'off', oninput: () => draw() });
  const listEl = h('ul', { class: 'list add-list' });
  const addBtn = h('button', { class: 'btn block', type: 'button', onclick: add });
  const noteEl = h('p', { class: 'muted small' });
  const row = foldRow('users', 'เพิ่มคนจากก๊วนอื่น', 'เลือกจากก๊วนที่คุณดูแล ไม่ต้องพิมพ์ชื่อใหม่', search, listEl, addBtn, noteEl);
  const el = h('ul', { class: 'list link-list', hidden: true }, row);

  const groups = () => (getState().groups ?? []).filter((g) => canAdminGroup(getState(), g.id));
  const find = () => addablePeople(all, gid, groups().map((g) => g.id));
  const chosen = (people) => people.filter((m) => picked.has(m.id));

  function toggle(m, box) {
    if (!box.checked) picked.delete(m.id);
    else if (sameNamePicked(chosen(find().people), m)) {
      box.checked = false;
      return toast(`เลือก "${m.name}" ไว้แล้วจากอีกก๊วน ชื่อในก๊วนห้ามซ้ำ เพิ่มได้คนเดียว`, 'error');
    } else picked.add(m.id);
    drawButton();
  }

  async function add() {
    const people = chosen(find().people);
    if (!people.length || busy) return;
    busy = true; draw();
    const ok = await attempt(() => {
      const b = writeBatch(db);
      for (const m of people) b.set(doc(collection(db, 'members')), { ...copyMember(m, gid), createdAt: serverTimestamp() });
      return b.commit();
    }, people.length > 1 ? `เพิ่ม ${people.length} คนแล้ว` : `เพิ่ม "${people[0].name}" แล้ว`);
    if (ok) picked.clear();
    busy = false; draw();
  }

  function drawButton() {
    const n = chosen(find().people).length;
    addBtn.textContent = busy ? 'กำลังเพิ่ม…' : n ? `เพิ่ม ${n} คนเข้าก๊วนนี้` : 'เลือกคนที่จะเพิ่มก่อน';
    addBtn.disabled = busy || !n;
  }

  function draw() {
    el.hidden = groups().length < 2;
    const { people, hidden } = find();
    const q = search.value.trim();
    const shown = people.filter((m) => !q || m.name.includes(q));
    const nameOf = (id) => groupTitle(groups().find((g) => g.id === id));
    search.hidden = addBtn.hidden = !people.length;
    render(listEl, shown.length ? shown.map((m) => h('li', {}, h('label', { class: 'add-row' },
      h('input', { type: 'checkbox', checked: picked.has(m.id), disabled: busy, onchange: (e) => toggle(m, e.target) }),
      avatar({ name: m.name, photo: m.profile?.photo }),
      h('span', { class: 'grow' }, h('strong', {}, m.name),
        h('span', { class: 'muted small' }, [m.from.map(nameOf).join(', '), m.lineKey ? 'LINE' : null].filter(Boolean).join(' · '))),
      h('span', { class: 'muted small' }, LEVELS[m.level] || '-'))))
      : h('li', { class: 'muted' }, people.length ? 'ไม่พบชื่อนี้' : 'ไม่มีคนให้เพิ่ม ทุกคนอยู่ในก๊วนนี้แล้ว'));
    noteEl.textContent = [hidden ? `ไม่แสดง ${hidden} คนที่อยู่ในก๊วนนี้แล้ว` : null,
      people.length ? 'ระดับคัดลอกมาให้ แก้ได้ในรายชื่อด้านล่าง' : null].filter(Boolean).join(' · ');
    drawButton();
  }
  draw();
  el.update = (members) => { all = members; draw(); };
  return el;
}
