// สกอร์ (phase 2 ข้อ 2): กล่องกรอกสกอร์ + รายการเกมที่จบแล้ว — ใช้ทั้งหน้าคิวสด (สมาชิก) และหน้าจัดคิว (admin)
import { nameDialog } from '../dialogs.js';
import { h, render } from '../dom.js';
import { parseSets, gameWinner, gameResult, hasSet2, SCORE_MAX } from '../stats.js';
import { toMillis } from '../roster.js';
import { rollInput, openModal, closeModal } from '../motion.js';
import { icon } from '../icons.js';
import { endPic } from './end-pic.js';

const GAME_POINT = 21;   // ปุ่มลัด: แต้มจบเซ็ตปกติ

/**
 * กล่องสกอร์แบบป้ายคะแนนเข้ม: ทีมละแถว เริ่ม 0–0, กด +/−, ปุ่มลัด 21 หรือแตะตัวเลขเพื่อพิมพ์; แถวสว่าง = ฝั่งที่ชนะ/นำ
 * 0–0 = ไม่บันทึกสกอร์ (กติกาเดิม: เว้นว่างทั้งคู่ = ไม่มีสกอร์ — ตรวจด้วย parseSets)
 * 2 เซ็ต (2026-12-14): ปุ่ม "+ เซ็ตที่ 2" เพิ่มป้ายคะแนนชุดที่ 2 — ผลนับเซ็ต (1–1 = เสมอ)
 * nextSet: มีเซ็ต 1 อยู่แล้ว → กางเซ็ต 2 ให้เลย (จบเกมหลังบันทึกเซ็ต 1 ไว้ระหว่างเกม)
 * fixedWinner: ผู้ชนะที่เลือกไว้ตอนจบเกม (ยังไม่มีสกอร์) — สกอร์ต้องตรงกัน
 * ending (ตอนจบเกม): แตะแถวฝั่งที่ชนะ สกอร์ในแถวเดียวกันไม่บังคับ + ภาพลูกตกข้างหลัง (js/views/end-pic.js);
 *   ไม่ใช่โหมดทีม → มีปุ่มรอง "จบเกมแบบไม่รู้ผล" และคืน winner เฉพาะตอนไม่มีสกอร์ (มีสกอร์ = ผลอยู่ในสกอร์แล้ว)
 * requireWinner (โหมดทีมคงที่): ต้องเลือกทีมที่ชนะก่อนยืนยัน — กรอกสกอร์แล้วเลือกให้อัตโนมัติ;
 *   2 เซ็ตแล้วผลคิดจากเซ็ตเท่านั้น (ปุ่มเลือกปิดใช้ แถวสว่างตามผลของแต่ละเซ็ต)
 * @param {{title:string, teamA:string, teamB:string, initial?:{scoreA?:number|null, scoreB?:number|null, scoreA2?:number|null, scoreB2?:number|null, winner?:'A'|'B'|'draw'|null}, okLabel:any, requireWinner?:boolean, ending?:boolean}} opts
 * @returns {Promise<{score: {scoreA:number, scoreB:number, scoreA2?:number, scoreB2?:number}|null, winner: 'A'|'B'|'draw'|null} | null>} null = กดยกเลิก
 */
export function askScore({ title, teamA, teamB, initial = {}, okLabel, blankLabel = null, blankHint = '0–0 = ไม่มีสกอร์', nextSet = false, requireWinner = false, fixedWinner = null, ending = false }) {
  const picks = requireWinner || ending;   // มีปุ่มเลือกฝั่งที่ชนะ
  return new Promise((resolve) => {
    let result = null;
    let winner = picks && (initial.winner === 'A' || initial.winner === 'B') ? initial.winner : null;
    const saved1 = initial.scoreA != null && initial.scoreB != null;
    let two = (initial.scoreA2 != null && initial.scoreB2 != null) || (nextSet && saved1);
    const err = h('p', { class: 'error small', style: 'margin:0', role: 'alert', hidden: true });
    const hint = h('p', { class: 'muted small center', style: 'margin:0' }); // ใต้เซ็ต 1 (เซ็ตเดียว)
    const resultLine = h('p', { class: 'muted small center', style: 'margin:0' }); // ใต้เซ็ต 2: ผลรวม 2 เซ็ต

    const clamp = (n) => Math.min(SCORE_MAX, Math.max(0, n));
    const num = (input) => (/^\d+$/.test(input.value.trim()) ? Number(input.value.trim()) : 0);
    // ค่าที่ส่งให้ parseSets: 0–0 (หรือลบตัวเลขทิ้งหมด) = ว่าง; ช่องที่พิมพ์ผิดรูปแบบส่งค่าดิบให้แจ้ง error
    const raw = (bd) => {
      const blankA = bd.a.input.value.trim() === '', blankB = bd.b.input.value.trim() === '';
      if ((num(bd.a.input) === 0 || blankA) && (num(bd.b.input) === 0 || blankB)) return ['', ''];
      return [blankA ? '0' : bd.a.input.value, blankB ? '0' : bd.b.input.value];
    };
    const current = () => parseSets(raw(b1), two ? raw(b2) : null);
    const people = (team) => h('span', { class: 'bd-team' }, team.split(' + ').map((name) => h('span', {}, name)));   // คนละบรรทัด
    const label = (w) => (w === 'A' ? teamA : teamB);

    const refresh = () => {
      err.hidden = true;
      const r = current();
      const res = r.ok && r.score ? gameResult(r.score) : null;
      const twoSets = Boolean(r.ok && r.score && r.score.scoreA2 != null);
      if (picks) {
        if (twoSets) winner = res; // 2 เซ็ต: ผลจากเซ็ตเท่านั้น
        else {
          const x = num(b1.a.input), y = num(b1.b.input);
          if (x !== y) winner = x > y ? 'A' : 'B'; // สกอร์นำฝั่งไหน เลือกฝั่งนั้นให้
          else if (winner === 'draw') winner = null;
        }
        b1.a.pick.disabled = twoSets;
        b1.b.pick.disabled = twoSets;
        pickLabel.textContent = twoSets ? 'ผู้ชนะคิดจากผล 2 เซ็ตให้แล้ว' : pickTitle;
      }
      byScore = !picks || twoSets;
      paint();
      dialog.classList.toggle('two', two);
      unknownBtn.hidden = requireWinner || !ending || Boolean(r.ok && r.score);   // ใส่สกอร์แล้ว = รู้ผลแล้ว
      set2Btn.hidden = two;
      set2Wrap.hidden = !two;
      title1.hidden = !two;
      const set1Blank = num(b1.a.input) === 0 && num(b1.b.input) === 0;
      hint.textContent = set1Blank ? `แตะตัวเลขเพื่อพิมพ์ · ${ending ? 'เสมอ 1–1 ให้ใส่สกอร์ 2 เซ็ต' : blankHint}` : 'แตะตัวเลขเพื่อพิมพ์';
      hint.hidden = two && !set1Blank;
      // ปุ่มบอกผลจริง: กดตอน 0–0 = ไม่มีสกอร์
      if (blankLabel) render(okBtn, r.ok && !r.score ? blankLabel : okLabel);
      if (twoSets) {
        resultLine.textContent = res === 'draw'
          ? `ผล: เสมอ 1–1${requireWinner ? ' · ทั้งสองทีมออกจากคอร์ท' : ''}`
          : `ผล: ${label(res)} ชนะ 2–0`;
      } else resultLine.textContent = 'เซ็ตที่ 2 เป็น 0–0 = เล่นเซ็ตเดียว';
      // บอกทันทีเมื่อกรอกเซ็ต 2 แต่เซ็ต 1 ยังว่าง (ไม่รอกดยืนยัน)
      if (two && set1Blank && (num(b2.a.input) > 0 || num(b2.b.input) > 0)) {
        err.textContent = 'กรอกเซ็ตที่ 1 ก่อน';
        err.hidden = false;
      }
    };

    // แถวหนึ่งของป้ายคะแนน: ชื่อทีม (เซ็ตแรกแตะเลือกผู้ชนะได้) / ตัวเลขใหญ่ (พิมพ์ได้) / ปุ่ม − + 21
    const side = (w, value, setNo) => {
      const teamLabel = label(w);
      const suffix = setNo === 2 ? ' เซ็ตที่ 2' : '';
      const input = h('input', {
        type: 'number', inputmode: 'numeric', min: 0, max: SCORE_MAX, step: 1,
        class: 'score-num', 'aria-label': `แต้ม ${teamLabel}${suffix}`, value: String(value ?? 0),
        onfocus: (e) => e.target.select(), oninput: () => refresh(),
      });
      const setTo = (n) => {
        const was = num(input);
        input.value = String(clamp(n));
        rollInput(input, was, num(input));
        refresh();
      };
      const pick = picks && setNo === 1 ? h('button', {
        class: 'bd-pick', type: 'button', 'aria-pressed': 'false', 'aria-label': teamLabel,
        // เลือกเอง: ไม่ refresh เพื่อไม่ให้ทับด้วยสกอร์ (ถ้าขัดกับสกอร์จะ error ตอนยืนยัน)
        onclick: () => { winner = w; paint(); err.hidden = true; },
      }, h('span', { class: 'bd-dot' }, icon('check')), people(teamLabel)) : null;
      const row = h('div', { class: 'bd-row' },
        pick ?? h('div', { class: 'bd-pick' }, people(teamLabel)),
        h('div', { class: 'score-cell' }, input),
        h('div', { class: 'score-steps' },
          h('button', { type: 'button', 'aria-label': `ลดแต้ม ${teamLabel}${suffix}`, onclick: () => setTo(num(input) - 1) }, '−'),
          h('button', { type: 'button', 'aria-label': `เพิ่มแต้ม ${teamLabel}${suffix}`, onclick: () => setTo(num(input) + 1) }, '+'),
          h('button', { type: 'button', class: 'score-full', 'aria-label': `ให้ ${teamLabel}${suffix} ได้ ${GAME_POINT} แต้ม`, onclick: () => setTo(GAME_POINT) }, String(GAME_POINT))));
      return { input, pick, row };
    };
    const board = (va, vb, setNo) => {
      const a = side('A', va, setNo), b = side('B', vb, setNo);
      return { a, b, el: h('div', { class: 'scoreboard', ...(picks && setNo === 1 ? { role: 'group', 'aria-labelledby': 'pick-title' } : {}) }, a.row, b.row) };
    };
    let byScore = !picks;   // แถวสว่างตามสกอร์ของเซ็ตนั้น (ไม่ใช่ตามผู้ชนะที่เลือก)
    const paint = () => {
      for (const bd of [b1, b2]) {
        const [x, y] = [num(bd.a.input), num(bd.b.input)];
        const lit = bd === b1 && !byScore ? winner : x > y ? 'A' : x < y ? 'B' : null;
        bd.a.row.classList.toggle('win', lit === 'A');
        bd.b.row.classList.toggle('win', lit === 'B');
      }
      b1.a.pick?.setAttribute('aria-pressed', String(winner === 'A'));
      b1.b.pick?.setAttribute('aria-pressed', String(winner === 'B'));
    };
    const pickTitle = ending ? 'แตะฝั่งที่ชนะ แล้วใส่สกอร์ถ้าต้องการ' : 'แตะทีมที่ชนะ หรือใส่สกอร์';
    const pickLabel = h('p', { class: 'muted', style: 'margin:0', id: 'pick-title' }, pickTitle);
    const b1 = board(initial.scoreA, initial.scoreB, 1);
    const b2 = board(initial.scoreA2, initial.scoreB2, 2);
    const title1 = h('div', { class: 'set-title' }, nextSet && saved1 ? 'เซ็ตที่ 1 (บันทึกไว้แล้ว)' : 'เซ็ตที่ 1');

    const set2Btn = h('button', {
      class: 'btn secondary block', type: 'button',
      onclick: () => { two = true; refresh(); }, // ไม่ focus ช่องตัวเลข — คีย์บอร์ดมือถือจะบังปุ่ม +/−
    }, '+ เซ็ตที่ 2');
    const set2Wrap = h('div', { class: 'stack', style: 'gap:6px' },
      h('div', { class: 'row between' },
        h('span', { class: 'set-title' }, 'เซ็ตที่ 2'),
        h('button', {
          class: 'btn small secondary', type: 'button',
          onclick: () => { two = false; b2.a.input.value = '0'; b2.b.input.value = '0'; refresh(); },
        }, 'ลบเซ็ตที่ 2')),
      b2.el,
      resultLine);
    const unknownBtn = h('button', {
      class: 'btn-text', type: 'button',
      onclick: () => { result = { score: null, winner: null }; closeModal(dialog); },
    }, 'จบเกมแบบไม่รู้ผล');

    const submit = (e) => {
      e.preventDefault();
      const r = current();
      if (!r.ok) {
        err.textContent = r.error;
        err.hidden = false;
        return;
      }
      const res = r.score ? gameResult(r.score) : null;
      if (fixedWinner && r.score && res !== fixedWinner) {
        err.textContent = `สกอร์ต้องให้ ${label(fixedWinner)} ชนะ ตามที่เลือกไว้ตอนจบเกม`;
        err.hidden = false;
        return;
      }
      if (picks) {
        if (!winner) { err.textContent = ending ? 'แตะฝั่งที่ชนะก่อน' : 'เลือกทีมที่ชนะ'; err.hidden = false; return; }
        // สกอร์ที่ถูกต้อง (ไม่ใช่ 0–0) ต้องสอดคล้องกับทีมที่เลือก
        if (r.score && res !== winner) {
          err.textContent = 'ผู้ชนะไม่ตรงกับสกอร์'; err.hidden = false; return;
        }
      }
      // ทุกโหมด: 2 เซ็ตเสมอ → winner 'draw' (rules ยอมรับเฉพาะ 1–1); นอกนั้นเหมือนเดิม
      result = { score: r.score, winner: requireWinner || (ending && !r.score) ? winner : (res === 'draw' ? 'draw' : null) };
      closeModal(dialog);
    };

    const okBtn = h('button', { class: 'btn grow', type: 'submit', autofocus: true }, okLabel);
    const pic = ending ? endPic() : null;
    const dialog = h('dialog', { class: `text-dialog score-dialog${pic ? ' with-pic' : ''}` },
      pic?.el,
      h('form', { class: 'stack', onsubmit: submit },
        h('h2', {}, title),
        picks ? pickLabel : null,
        title1, b1.el, hint, set2Btn, set2Wrap,
        err,
        h('div', { class: 'row score-actions' },
          h('button', { class: 'btn secondary', type: 'button', onclick: () => closeModal(dialog) }, 'ยกเลิก'),
          // โฟกัสแรกที่ปุ่มยืนยัน — ไม่ให้คีย์บอร์ดมือถือเด้งขึ้นทันทีที่เปิด
          okBtn),
        unknownBtn),
    );
    nameDialog(dialog);
    refresh();
    const cancel = () => closeModal(dialog);   // เปลี่ยนหน้า = ยกเลิก (เหมือน js/dialogs.js)
    window.addEventListener('hashchange', cancel);
    openModal(dialog, () => { window.removeEventListener('hashchange', cancel); resolve(result); });
    dialog.scrollTop = dialog.querySelector('form').scrollTop = 0;   // โฟกัสอยู่ปุ่มล่าง แต่ให้เห็นหัวเรื่องก่อน
    pic?.drop();
  });
}

const hhmm = (t) => {
  const ms = toMillis(t);
  return Number.isFinite(ms) && ms > 0
    ? new Date(ms).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })
    : '';
};

/** "21–18" / "15–12, 10–15" หรือ null */
export function scoreText(game) {
  if (!gameWinner(game)) return null;
  return hasSet2(game)
    ? `${game.scoreA}–${game.scoreB}, ${game.scoreA2}–${game.scoreB2}`
    : `${game.scoreA}–${game.scoreB}`;
}

/**
 * ข้อความหลังจบเกม: "ก + ข ชนะ 21–15" (สกอร์จากมุมของผู้ชนะ)
 * @param {{teamA:string[], teamB:string[]}} game
 * @param {{score:object|null, winner:'A'|'B'|'draw'|null}} result ผลจาก askScore
 * @param {(ids:string[]) => string} teamText
 * @param {string} court "คอร์ท 5"
 */
export function endedText(game, result, teamText, court) {
  const done = { ...result.score, winner: result.winner };
  const won = gameResult(done);
  if (!won) return `จบเกม${court} แล้ว`;
  if (won === 'draw') return `${court} เสมอ 1–1`;
  const score = scoreText(won === 'A' ? done : { scoreA: done.scoreB, scoreB: done.scoreA, scoreA2: done.scoreB2, scoreB2: done.scoreA2 });
  return `${teamText(won === 'A' ? game.teamA : game.teamB)} ชนะ${score ? ` ${score}` : ''}`;
}

/** สกอร์ของเกมที่กำลังเล่น "เซ็ต 1: 21–15 · เซ็ต 2: 18–21" หรือ null */
export function liveScoreText(game) {
  if (!gameWinner(game)) return null;
  return `เซ็ต 1: ${game.scoreA}–${game.scoreB}${hasSet2(game) ? ` · เซ็ต 2: ${game.scoreA2}–${game.scoreB2}` : ''}`;
}

/** ปุ่มบนคอร์ทที่กำลังเล่น */
export const midScoreLabel = (game) => (liveScoreText(game) ? 'แก้สกอร์' : 'ใส่สกอร์');

/** กล่องสกอร์ระหว่างเกม (ยังไม่จบเกม ไม่ถามผู้ชนะ) — ผลเหมือน askScore */
export const askMidScore = (game, court, teamA, teamB) => askScore({
  title: `สกอร์${court}`, teamA, teamB, initial: game,
  okLabel: 'บันทึก เล่นต่อ', blankLabel: liveScoreText(game) ? 'ลบสกอร์' : 'บันทึก เล่นต่อ', blankHint: '0–0 = ไม่มีสกอร์',
});

/** คนในเกมเติมสกอร์หลังจบเกมได้ไหม (ครั้งเดียว ตอนยังไม่มีสกอร์) — rules ตรวจรอบเปิด/ยังว่างซ้ำ */
export const canAddScore = (game, myId) => game?.status === 'done' && game.scoreA == null && game.scoreB == null
  && Boolean(myId) && [...(game.teamA || []), ...(game.teamB || [])].includes(myId);

/**
 * รายการเกมที่จบแล้ว (ล่าสุดก่อน) แบบพับได้
 * @param {Array} games
 * @param {(id:string) => string} nameOf
 * @param {(court:number) => string} courtOf → "คอร์ท 5"
 *   onAdd = คนในเกมเติมสกอร์เกมที่ยังไม่มีสกอร์ (ปุ่มขึ้นเฉพาะเกมของ myId)
 * @param {{myId?:string|null, onEdit?:(game)=>void, onAdd?:(game)=>void, open?:boolean, onToggle?:(open:boolean)=>void}} [opts]
 *   badgeOf = ป้ายใต้เกม เช่น ล้างตาสำเร็จ (null = ไม่มี);  onEdit = admin แก้สกอร์ได้; open/onToggle = จำสถานะพับ/กาง (หน้าวาดใหม่ทุกครั้งที่ข้อมูลเปลี่ยน)
 */
export function gameHistory(games, nameOf, courtOf, { myId = null, onEdit = null, onAdd = null, badgeOf = null, open = false, onToggle = null } = {}) {
  const done = games.filter((g) => g.status === 'done')
    .sort((x, y) => toMillis(y.endedAt) - toMillis(x.endedAt));
  const team = (ids, won) => h('span', { class: won ? 'win' : '' },
    ids.map((id) => h('span', { class: id === myId ? 'me-name' : '' }, nameOf(id))).flatMap((x, i) => (i ? [' + ', x] : [x])));
  const items = done.map((g) => {
    // ผลเกม: จากสกอร์ (1–2 เซ็ต) ไม่งั้นจาก winner (โหมดทีม) — เกมแบบเดิมไม่มี winner = เหมือนเดิม
    const res = gameResult(g);
    const w = res === 'draw' ? null : res;
    return h('li', { class: 'history-row' },
      h('div', { class: 'row between' },
        h('span', { class: 'muted small' }, `${courtOf(g.court)}${hhmm(g.endedAt) ? ` · ${hhmm(g.endedAt)}` : ''}`),
        h('span', { class: 'row', style: 'gap:6px' },
          h('span', { class: `pill small${res ? ' info' : ''}` }, res === 'draw' ? `${scoreText(g)} · เสมอ` : (scoreText(g) || (w ? 'ชนะ (ไม่มีสกอร์)' : 'ไม่มีสกอร์'))),
          onEdit ? h('button', { class: 'btn small secondary', type: 'button', onclick: () => onEdit(g) }, res ? 'แก้สกอร์' : 'ใส่สกอร์')
            : onAdd && canAddScore(g, myId) ? h('button', { class: 'btn small secondary', type: 'button', onclick: () => onAdd(g) }, 'ใส่สกอร์') : null)),
      h('div', {}, team(g.teamA || [], w === 'A'), h('span', { class: 'muted' }, ' vs '), team(g.teamB || [], w === 'B')),
      badgeOf?.(g) ?? null);
  });
  return h('details', { class: 'card', open, ontoggle: onToggle ? (e) => onToggle(e.target.open) : null },
    h('summary', {}, h('strong', {}, `เกมที่จบแล้ว ${done.length} เกม`)),
    items.length ? h('ul', { class: 'list' }, items) : h('p', { class: 'muted small', style: 'margin:4px 0 0' }, 'ยังไม่มีเกมที่จบ'));
}
