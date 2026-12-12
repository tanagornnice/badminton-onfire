// สกอร์ (phase 2 ข้อ 2): กล่องกรอกสกอร์ + รายการเกมที่จบแล้ว — ใช้ทั้งหน้าคิวสด (สมาชิก) และหน้าจัดคิว (admin)
import { h } from '../dom.js';
import { parseScore, gameWinner, SCORE_MAX } from '../stats.js';
import { toMillis } from '../roster.js';

/**
 * กล่องกรอกสกอร์ — เว้นว่างทั้ง 2 ช่อง = ไม่บันทึกสกอร์
 * @param {{title:string, teamA:string, teamB:string, initial?:{scoreA?:number|null, scoreB?:number|null}, okLabel:string}} opts
 * @returns {Promise<{score: {scoreA:number, scoreB:number}|null} | null>} null = กดยกเลิก
 */
export function askScore({ title, teamA, teamB, initial = {}, okLabel }) {
  return new Promise((resolve) => {
    let result = null;
    const input = (value, label) => h('input', {
      type: 'number', inputmode: 'numeric', min: 0, max: SCORE_MAX, step: 1,
      class: 'score-input', 'aria-label': `แต้ม ${label}`, value: value ?? '',
    });
    const a = input(initial.scoreA, teamA);
    const b = input(initial.scoreB, teamB);
    const err = h('p', { class: 'error small', style: 'margin:0', hidden: true });

    const submit = (e) => {
      e.preventDefault();
      const r = parseScore(a.value, b.value);
      if (!r.ok) {
        err.textContent = r.error;
        err.hidden = false;
        return;
      }
      result = { score: r.score };
      dialog.close();
    };

    const dialog = h('dialog', { class: 'text-dialog' },
      h('form', { class: 'stack', onsubmit: submit },
        h('strong', {}, title),
        h('div', { class: 'score-grid' },
          h('span', {}, teamA), a,
          h('span', {}, teamB), b),
        h('p', { class: 'muted small', style: 'margin:0' }, 'เกมละ 1 เซ็ต · เว้นว่างทั้ง 2 ช่อง = ไม่บันทึกสกอร์'),
        err,
        h('div', { class: 'row' },
          h('button', { class: 'btn', type: 'submit' }, okLabel),
          h('button', { class: 'btn secondary', type: 'button', onclick: () => dialog.close() }, 'ยกเลิก'))),
    );
    dialog.addEventListener('close', () => { dialog.remove(); resolve(result); });
    document.body.append(dialog);
    dialog.showModal();
  });
}

const hhmm = (t) => {
  const ms = toMillis(t);
  return Number.isFinite(ms) && ms > 0
    ? new Date(ms).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })
    : '';
};

/** "21–18" หรือ null */
export function scoreText(game) {
  return gameWinner(game) ? `${game.scoreA}–${game.scoreB}` : null;
}

/**
 * รายการเกมที่จบแล้ว (ล่าสุดก่อน) แบบพับได้
 * @param {Array} games
 * @param {(id:string) => string} nameOf
 * @param {{myId?:string|null, onEdit?:(game)=>void, open?:boolean, onToggle?:(open:boolean)=>void}} [opts]
 *   onEdit = admin แก้สกอร์ได้; open/onToggle = จำสถานะพับ/กาง (หน้าวาดใหม่ทุกครั้งที่ข้อมูลเปลี่ยน)
 */
export function gameHistory(games, nameOf, { myId = null, onEdit = null, open = false, onToggle = null } = {}) {
  const done = games.filter((g) => g.status === 'done')
    .sort((x, y) => toMillis(y.endedAt) - toMillis(x.endedAt));
  const team = (ids, won) => h('span', { class: won ? 'win' : '' },
    ids.map((id) => h('span', { class: id === myId ? 'me-name' : '' }, nameOf(id))).flatMap((x, i) => (i ? [' + ', x] : [x])));
  const items = done.map((g) => {
    const w = gameWinner(g);
    return h('li', { class: 'history-row' },
      h('div', { class: 'row between' },
        h('span', { class: 'muted small' }, `คอร์ท ${g.court}${hhmm(g.endedAt) ? ` · ${hhmm(g.endedAt)}` : ''}`),
        h('span', { class: 'row', style: 'gap:6px' },
          h('span', { class: `pill small${w ? ' info' : ''}` }, scoreText(g) || 'ไม่มีสกอร์'),
          onEdit ? h('button', { class: 'btn small secondary', type: 'button', onclick: () => onEdit(g) }, w ? 'แก้สกอร์' : 'ใส่สกอร์') : null)),
      h('div', {}, team(g.teamA || [], w === 'A'), h('span', { class: 'muted' }, ' vs '), team(g.teamB || [], w === 'B')));
  });
  return h('details', { class: 'card', open, ontoggle: onToggle ? (e) => onToggle(e.target.open) : null },
    h('summary', {}, h('strong', {}, `เกมที่จบแล้ว (${done.length})`)),
    items.length ? h('ul', { class: 'list' }, items) : h('p', { class: 'muted small', style: 'margin:4px 0 0' }, 'ยังไม่มีเกมที่จบ'));
}
