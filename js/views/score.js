// สกอร์ (phase 2 ข้อ 2): กล่องกรอกสกอร์ + รายการเกมที่จบแล้ว — ใช้ทั้งหน้าคิวสด (สมาชิก) และหน้าจัดคิว (admin)
import { h } from '../dom.js';
import { parseScore, gameWinner, SCORE_MAX } from '../stats.js';
import { toMillis } from '../roster.js';

/**
 * กล่องกรอกสกอร์แบบป้ายคะแนน (ธีมคอร์ทแบด ขั้น 4): เริ่ม 0–0, กด +/− หรือแตะตัวเลขเพื่อพิมพ์
 * 0–0 = ไม่บันทึกสกอร์ (กติกาเดิม: เว้นว่างทั้งคู่ = ไม่มีสกอร์ — ตรวจด้วย parseScore ตัวเดิม)
 * @param {{title:string, teamA:string, teamB:string, initial?:{scoreA?:number|null, scoreB?:number|null}, okLabel:any}} opts
 * @returns {Promise<{score: {scoreA:number, scoreB:number}|null} | null>} null = กดยกเลิก
 */
export function askScore({ title, teamA, teamB, initial = {}, okLabel }) {
  return new Promise((resolve) => {
    let result = null;
    const err = h('p', { class: 'error small', style: 'margin:0', role: 'alert', hidden: true });
    const hint = h('p', { class: 'muted small center', style: 'margin:0' });

    const clamp = (n) => Math.min(SCORE_MAX, Math.max(0, n));
    const num = (input) => (/^\d+$/.test(input.value.trim()) ? Number(input.value.trim()) : 0);
    const refresh = () => {
      err.hidden = true;
      const x = num(a.input), y = num(b.input);
      a.side.classList.toggle('lead', x > y);
      b.side.classList.toggle('lead', y > x);
      hint.textContent = x === 0 && y === 0 ? '0–0 = จบเกมโดยไม่บันทึกสกอร์' : 'เกมละ 1 เซ็ต · แตะตัวเลขเพื่อพิมพ์เองได้';
    };

    // ฝั่งหนึ่งของป้ายคะแนน: ชื่อทีม / ตัวเลขใหญ่ (พิมพ์ได้) / ปุ่ม − +
    const side = (value, label) => {
      const input = h('input', {
        type: 'number', inputmode: 'numeric', min: 0, max: SCORE_MAX, step: 1,
        class: 'score-num', 'aria-label': `แต้ม ${label}`, value: String(value ?? 0),
        onfocus: (e) => e.target.select(), oninput: () => refresh(),
      });
      const step = (d) => { input.value = String(clamp(num(input) + d)); refresh(); };
      const sideEl = h('div', { class: 'score-side' },
        h('span', { class: 'score-team', title: label }, label),
        input,
        h('div', { class: 'score-steps' },
          h('button', { class: 'btn secondary', type: 'button', 'aria-label': `ลดแต้ม ${label}`, onclick: () => step(-1) }, '−'),
          h('button', { class: 'btn', type: 'button', 'aria-label': `เพิ่มแต้ม ${label}`, onclick: () => step(1) }, '+')));
      return { input, side: sideEl };
    };
    const a = side(initial.scoreA, teamA);
    const b = side(initial.scoreB, teamB);

    const submit = (e) => {
      e.preventDefault();
      const x = num(a.input), y = num(b.input);
      const blankA = a.input.value.trim() === '', blankB = b.input.value.trim() === '';
      // 0–0 (หรือลบตัวเลขทิ้งหมด) = ไม่มีสกอร์; ช่องที่พิมพ์ผิดรูปแบบส่งค่าดิบให้ parseScore แจ้ง error
      const r = (x === 0 || blankA) && (y === 0 || blankB)
        ? parseScore('', '')
        : parseScore(blankA ? '0' : a.input.value, blankB ? '0' : b.input.value);
      if (!r.ok) {
        err.textContent = r.error;
        err.hidden = false;
        return;
      }
      result = { score: r.score };
      dialog.close();
    };

    const dialog = h('dialog', { class: 'text-dialog score-dialog' },
      h('form', { class: 'stack', onsubmit: submit },
        h('strong', {}, title),
        h('div', { class: 'scoreboard' }, a.side, h('span', { class: 'score-dash', 'aria-hidden': 'true' }, '–'), b.side),
        hint,
        err,
        h('div', { class: 'row' },
          // โฟกัสแรกที่ปุ่มยืนยัน — ไม่ให้คีย์บอร์ดมือถือเด้งขึ้นทันทีที่เปิด
          h('button', { class: 'btn', type: 'submit', autofocus: true }, okLabel),
          h('button', { class: 'btn secondary', type: 'button', onclick: () => dialog.close() }, 'ยกเลิก'))),
    );
    refresh();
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
