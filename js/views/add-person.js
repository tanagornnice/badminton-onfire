// กล่อง "เพิ่มคนเข้าคิว" ในหน้าจัดคิว: สมาชิกที่ยังไม่ได้ลงชื่อ หรือแขก
import { h, render, toast } from '../dom.js';
import { openDialog } from '../dialogs.js';
import { LEVELS, NAME_MAX, validateGuestName } from '../validate.js';

/**
 * @param {Array|null} members  สมาชิกที่เพิ่มได้ (addableMembers); null = โหลดไม่ได้/ยังไม่มา
 * @returns {Promise<{member:object}|{guest:{name:string, level:number}}|null>}
 */
export async function askPerson(members) {
  const result = await openDialog((done, close) => {
    const list = h('div', { class: 'pick-list person-list' });
    const search = h('input', { type: 'search', placeholder: 'พิมพ์ค้นหาชื่อสมาชิก…', 'aria-label': 'ค้นหาสมาชิก', autocomplete: 'off', oninput: draw });
    function draw() {
      const q = search.value.trim().toLowerCase();
      const found = (members ?? []).filter((m) => m.name.toLowerCase().includes(q));
      render(list, found.length
        ? found.map((m) => h('button', { class: 'pick-row', type: 'button', onclick: () => done({ member: m }) },
            h('span', { class: 'name' }, m.name), h('span', { class: 'muted small' }, LEVELS[m.level] || '-')))
        : h('p', { class: 'muted', style: 'margin:8px 4px' }, members == null ? 'ยังไม่มีรายชื่อสมาชิกในเครื่อง — เพิ่มเป็นแขกได้'
            : q ? 'ไม่พบชื่อนี้ — เพิ่มเป็นแขกได้' : 'สมาชิกลงชื่อครบทุกคนแล้ว'));
    }
    draw();

    const name = h('input', { type: 'text', maxlength: NAME_MAX, placeholder: 'ชื่อแขก', 'aria-label': 'ชื่อแขก', autocomplete: 'off' });
    const level = h('select', { 'aria-label': 'ระดับมือของแขก' },
      Object.entries(LEVELS).map(([v, label]) => h('option', { value: v, selected: v === '2' }, label)));
    const addGuest = (e) => {
      e.preventDefault();
      const error = validateGuestName(name.value);
      if (error) { toast(error, 'error'); return name.focus(); }
      done({ guest: { name: name.value.trim(), level: Number(level.value) } });
    };

    return h('div', { class: 'stack' },
      h('strong', { class: 'app-dialog-title' }, 'เพิ่มคนเข้าคิว'),
      h('p', { class: 'app-dialog-body' }, 'คนที่มาถึงสนามแล้วแต่ยังไม่ได้ลงชื่อ'),
      members?.length ? search : null,
      list,
      h('form', { class: 'guest-add', onsubmit: addGuest },
        name, level, h('button', { class: 'btn', type: 'submit' }, 'เพิ่มแขก')),
      h('button', { class: 'btn secondary block', type: 'button', onclick: close }, 'ยกเลิก'));
  });
  return result ?? null;
}
