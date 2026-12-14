// admin: จัดคิวโหมดทีมคงที่ — ส่วน "ทีม" (แบ่งทีม / จับคู่เอง / แยกทีม / สลับคน) + การ์ดคอร์ทว่าง (ข้อเสนอทีม)
// ใช้จาก admin-queue.js เฉพาะเมื่อ session.queueMode === 'teams'
import { db, doc, updateDoc } from '../firebase.js';
import { h, toast } from '../dom.js';
import { createGame } from '../games.js';
import { pairTeams, teamOf, teamState, teamStateRank, swapPlayers, applyTeamPicks, gameTeamIds } from '../team-queue.js';
import { LEVELS } from '../validate.js';
import { teamLabel, holderText, teamStatePill, teamGamesText } from './teams.js';
import { icon } from '../icons.js';
import { askConfirm } from '../dialogs.js';

const PLAYING_MSG = 'ทีมนี้กำลังเล่นอยู่ — รอจบเกมก่อน';

/**
 * @param {{sid:string, run:(fn:Function, okMsg?:string)=>Promise<boolean>,
 *          btn:Function, redraw:()=>void, toggleCourt:(court:number, active:boolean)=>void}} ctx
 * @returns {{teamsSection:Function, resolveSuggestions:Function, freeCourtCard:Function}}
 */
export function createTeamsPanel({ sid, run, btn, redraw, toggleCourt }) {
  let selected = [];          // entryId ที่แตะเลือกไว้ (สลับคน / จับคู่เอง)
  let preview = null;         // { teams, leftover } หลังกด "แบ่งทีม" (ยังไม่บันทึก)
  const pick = new Map();     // court → teamId ที่ admin เลือกแทน (ฝั่งที่ไม่ใช่ผู้ครอง)
  const choosing = new Set(); // court ที่เปิด dropdown "เลือกทีมอื่น" อยู่

  const save = (teams, okMsg) => run(() => updateDoc(doc(db, 'sessions', sid), { teams }), okMsg);
  const teamBusy = (q, team) => team.players.some((id) => q.people.get(id)?.busy);

  // ---------- แตะเลือกคน ----------
  function tap(ctx, id) {
    const { q, teams } = ctx;
    if (selected.includes(id)) {
      selected = selected.filter((x) => x !== id);
      return redraw();
    }
    // เลือกคู่ (รอคู่ 2 คน) ไว้แล้ว → เริ่มเลือกใหม่
    if (selected.length !== 1) {
      selected = [id];
      return redraw();
    }
    const [first] = selected;
    const tA = teamOf(teams, first);
    const tB = teamOf(teams, id);
    if (!tA && !tB) { // รอคู่ทั้ง 2 คน → รอกด "จับคู่"
      selected = [first, id];
      return redraw();
    }
    if (tA && tB && tA.id === tB.id) { // ทีมเดียวกัน → เปลี่ยนคนที่เลือก
      selected = [id];
      return redraw();
    }
    selected = [];
    // คนที่แตะกำลังเล่นอยู่ (แม้ยังไม่มีทีม) → ห้ามสลับ
    const busyPerson = [first, id].find((x) => q.people.get(x)?.busy);
    if (busyPerson && !teamOf(teams, busyPerson)) {
      toast(`${ctx.nameOf(busyPerson)} กำลังเล่นอยู่ — รอจบเกมก่อน`, 'error');
      return redraw();
    }
    if (busyPerson || (tA && teamBusy(q, tA)) || (tB && teamBusy(q, tB))) {
      toast(PLAYING_MSG, 'error');
      return redraw();
    }
    save(swapPlayers(teams, first, id), `สลับ ${ctx.nameOf(first)} ↔ ${ctx.nameOf(id)}`);
  }

  const chip = (ctx, id) => h('button', {
    type: 'button',
    class: `player-chip${selected.includes(id) ? ' selected' : ''}`,
    'aria-pressed': selected.includes(id) ? 'true' : 'false',
    onclick: () => tap(ctx, id),
  }, ctx.nameOf(id));

  // ---------- แบ่งทีม / จับคู่ / แยกทีม ----------
  function autoPair({ q, teams, games }) {
    const candidates = [...q.people.values()]
      .filter((p) => p.status === 'arrived' && !teamOf(teams, p.id))
      .map((p) => ({ id: p.id, level: p.level }));
    if (candidates.length < 2) return toast('ต้องมีคนรอคู่อย่างน้อย 2 คน', 'error');
    preview = pairTeams(candidates, teams, gameTeamIds(games));
    selected = [];
    redraw();
  }

  function confirmPreview({ teams, games }) {
    const taken = new Set(teams.flatMap((t) => t.players));
    const ids = new Set([...teams.map((t) => t.id), ...gameTeamIds(games)]);
    const stale = preview.teams.some((t) => ids.has(t.id) || t.players.some((id) => taken.has(id)));
    const next = preview.teams;
    preview = null;
    if (stale) {
      toast('ทีมเปลี่ยนไปแล้ว — กดแบ่งทีมใหม่', 'error');
      return redraw();
    }
    save([...teams, ...next], `เพิ่ม ${next.length} ทีม`);
  }

  function pairSelected({ teams, games }) {
    const [a, b] = selected;
    selected = [];
    const [team] = pairTeams([{ id: a }, { id: b }], teams, gameTeamIds(games)).teams;
    save([...teams, team], 'จับคู่แล้ว');
  }

  async function splitTeam({ q, teams, nameOf }, team) {
    if (teamBusy(q, team)) return toast(PLAYING_MSG, 'error');
    if (!(await askConfirm({ title: `แยกทีม ${teamLabel(team, nameOf)}?`, body: 'ทั้ง 2 คนจะกลับไปรอคู่', ok: 'แยกทีม' }))) return;
    selected = selected.filter((id) => !team.players.includes(id));
    save(teams.filter((t) => t.id !== team.id), 'แยกทีมแล้ว');
  }

  // ---------- การ์ด "ทีม" ----------
  /** @param {{q:object, tq:object, teams:Array, games:Array, nameOf:(id:string)=>string}} ctx */
  function teamsSection(ctx) {
    const { q, tq, teams, games, nameOf } = ctx;
    // คนที่เลือกไว้หายไปจากรายการ (ถูกแยกทีม/กลับบ้าน) → ล้าง
    const visible = new Set([...teams.flatMap((t) => t.players), ...tq.unpaired]);
    selected = selected.filter((id) => visible.has(id));

    // เรียงตามสถานะ/ลำดับคิว (ไม่ใช่ลำดับที่สร้างทีม) — อ่านจากบนลงล่างได้เลยว่าใครถัดไป
    const ordered = teams.map((t) => ({ t, st: teamState(t, tq, games) }))
      .sort((a, b) => teamStateRank(a.st) - teamStateRank(b.st));
    const rows = ordered.map(({ t, st }) => {
      return h('li', { class: 'team-row' },
        h('div', { class: 'row' }, chip(ctx, t.players[0]), h('span', { class: 'muted' }, '+'), chip(ctx, t.players[1])),
        h('div', { class: 'row between' },
          h('span', { class: 'row' }, teamStatePill(st), h('span', { class: 'muted small' }, teamGamesText(t, games))),
          btn('แยกทีม', () => splitTeam(ctx, t))));
    });

    const unpaired = tq.unpaired.map((id) => {
      const p = q.people.get(id);
      return h('span', { class: 'row', style: 'gap:2px' }, chip(ctx, id),
        h('span', { class: 'muted small' }, `${LEVELS[p?.level] || '-'}${p?.busy ? ' · กำลังเล่น' : ''}`));
    });

    const canPair = selected.length === 2 && selected.every((id) => !teamOf(teams, id));
    const hint = selected.length === 1
      ? `เลือก ${nameOf(selected[0])} แล้ว — แตะคนในทีมอื่นหรือในรอคู่เพื่อสลับ (แตะซ้ำ = ยกเลิก)`
      : 'แตะชื่อเพื่อสลับคนระหว่างทีม หรือแตะ 2 คนในรอคู่เพื่อจับคู่เอง';

    const previewBox = preview ? h('div', { class: 'card stack team-preview' },
      h('strong', {}, `ทีมใหม่ ${preview.teams.length} ทีม`),
      h('ol', { class: 'list' }, preview.teams.map((t) => h('li', {}, teamLabel(t, nameOf)))),
      preview.leftover.length
        ? h('p', { class: 'muted small', style: 'margin:0' }, `รอคู่ต่อ: ${preview.leftover.map(nameOf).join(', ')}`)
        : null,
      h('div', { class: 'row' },
        btn([icon('check'), 'ยืนยัน'], () => confirmPreview(ctx), 'btn'),
        btn('ยกเลิก', () => { preview = null; redraw(); }))) : null;

    return h('div', {},
      h('h2', {}, 'ทีม'),
      h('div', { class: 'card stack' },
        h('p', { class: 'muted small', style: 'margin:0' }, hint),
        teams.length ? h('ul', { class: 'list team-list' }, rows) : h('p', { class: 'muted small', style: 'margin:0' }, 'ยังไม่มีทีม'),
        h('strong', {}, `รอคู่ (${tq.unpaired.length})`),
        unpaired.length ? h('div', { class: 'row' }, unpaired) : h('p', { class: 'muted small', style: 'margin:0' }, 'ไม่มีคนรอคู่'),
        h('div', { class: 'row' },
          // รองจาก "ยืนยัน" ของคอร์ท — ไม่ใช่ปุ่มหลักของหน้า
          btn('แบ่งทีม', () => autoPair(ctx)),
          canPair ? btn(`จับคู่ ${nameOf(selected[0])} + ${nameOf(selected[1])}`, () => pairSelected(ctx)) : null),
        previewBox));
  }

  // ---------- การ์ดคอร์ทว่าง (ข้อเสนอทีม) ----------
  /**
   * ข้อเสนอทุกคอร์ทว่างหลังใช้ทีมที่ admin เลือกเอง (ไม่มีทีมซ้ำข้ามคอร์ท)
   * @param {Array} sugs  จาก suggestTeamGames
   * @returns {Map<number, {court, teamA, teamB, holder, chosen, options}>}
   */
  function resolveSuggestions(tq, sugs) {
    const out = applyTeamPicks(sugs, tq, pick);
    const chosenCourts = new Set(out.filter((r) => r.chosen).map((r) => r.court));
    for (const court of [...pick.keys()]) if (!chosenCourts.has(court)) pick.delete(court);
    return new Map(out.map((r) => [r.court, r]));
  }

  /**
   * @param {number} court
   * @param {{court, teamA, teamB, holder, chosen, options}|undefined} sug  จาก resolveSuggestions
   */
  function freeCourtCard({ tq, nameOf }, court, sug) {
    const head = h('div', { class: 'row between' },
      h('strong', {}, `คอร์ท ${court}`), h('span', { class: 'pill warn' }, 'ว่าง'));
    if (!sug) {
      pick.delete(court);
      choosing.delete(court);
      return h('div', { class: 'card stack' }, head,
        h('p', { class: 'muted', style: 'margin:0' }, 'รอทีมเพิ่ม'),
        btn(`ปิดคอร์ท ${court}`, () => toggleCourt(court, false)));
    }
    const { teamA, teamB, chosen, options } = sug;

    const holderBadge = sug.holder
      ? h('span', { class: 'pill small ok' }, holderText(court, tq.holders.get(court)?.streak ?? 0))
      : null;
    const sideB = choosing.has(court)
      ? h('select', {
        class: 'compact',
        'aria-label': `เลือกทีมคู่แข่ง คอร์ท ${court}`,
        onchange: (e) => { pick.set(court, e.target.value); choosing.delete(court); redraw(); },
      }, options.map((t) => h('option', { value: t.id, selected: t.id === teamB.id }, teamLabel(t, nameOf))))
      : h('strong', {}, teamLabel(teamB, nameOf));

    return h('div', { class: 'card stack' }, head,
      h('div', { class: 'muted small' }, chosen ? 'ทีมที่คุณเลือกเอง' : 'ระบบเสนอ'),
      h('div', { class: 'teams' },
        h('div', { class: 'stack' }, h('strong', {}, teamLabel(teamA, nameOf)), holderBadge),
        h('div', { class: 'vs' }, 'vs'),
        h('div', { class: 'stack' }, sideB)),
      h('div', { class: 'row' },
        btn([icon('check'), 'ยืนยัน'], () => run(async () => {
          await createGame(sid, court, teamA.players, teamB.players, { teamAId: teamA.id, teamBId: teamB.id });
          pick.delete(court);
          choosing.delete(court);
        }, `เริ่มเกมคอร์ท ${court}`), 'btn'),
        options.length > 1 && !choosing.has(court)
          ? btn('เลือกทีมอื่น', () => { choosing.add(court); redraw(); })
          : null,
        chosen ? btn('กลับไปใช้ที่ระบบเสนอ', () => { pick.delete(court); redraw(); }) : null,
        btn(`ปิดคอร์ท ${court}`, () => toggleCourt(court, false))));
  }

  return { teamsSection, resolveSuggestions, freeCourtCard };
}
