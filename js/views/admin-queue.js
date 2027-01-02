// admin: จัดคิวหน้างาน (#/admin/s/:sid/queue)
// คอร์ท (เปิด/ปิด, เกมที่กำลังเล่น, จบ/ยกเลิกเกม) → คู่ที่ระบบเสนอ (ยืนยัน / สลับคน / เสนอใหม่)
// → คนรอคิว → check-in / พัก / กลับ แทนสมาชิก (รวมคนใน waitlist — Q3)
// โหมดทีมคงที่ (session.queueMode === 'teams'): ข้อเสนอเป็นทีม + ส่วน "ทีม" (admin-teams.js)
// แบบเดิม: วิธีจัดคู่ + คู่ที่ล็อก (admin-pairing.js)
import { errorText } from '../error-text.js';
import { db, doc, updateDoc } from '../firebase.js';
import { getState, setCurrentGroup } from '../state.js';
import { groupIdOf } from '../groups.js';
import { h, render, toast, attempt } from '../dom.js';
import { watchSession, watchEntries, watchGames, watchMembers } from '../data.js';
import { buildQueue, freeCourts, pairHistory, addableMembers } from '../queue-state.js';
import { rankGames, scoreSplit, isLocked, pairingOf } from '../pairing.js';
import { courtLabel, courtNames, nameCourts } from '../courts.js';
import { createGame, endGame, cancelGame, setScore, setClosedScore, gameErrorMessage } from '../games.js';
import { checkIn, rest, resume, leave, addArrived, newGuestId } from '../onsite.js';
import { askPerson } from './add-person.js';
import { createWake } from '../wake.js';
import { outbox } from '../outbox.js';
import { stamp } from '../offline.js';
import { splitRoster, toMillis, formatElapsed, isStaleGame } from '../roster.js';
import { LEVELS } from '../validate.js';
import { askScore, askMidScore, liveScoreText, midScoreLabel, gameHistory } from './score.js';
import { loadEndPic } from './end-pic.js';
import { courtWide, courtPick } from './court.js';
import { icon } from '../icons.js';
import { teamQueue, suggestTeamGames } from '../team-queue.js';
import { playingHolderNote } from './teams.js';
import { createTeamsPanel } from './admin-teams.js';
import { askCourtNames } from './admin-courts.js';
import { createPairing } from './admin-pairing.js';
import { createShuttleCard } from './shuttle.js';
import { getMyMemberId } from '../me.js';
import { askConfirm, askPick } from '../dialogs.js';
import { createCallUi } from './call-ui.js';

/** "12 นาที" — นานผิดปกติ (≥ 3 ชม.) เปลี่ยนเป็นเตือน "ลืมจบเกม?" */
function playingClock(t) {
  const ms = Date.now() - toMillis(t);
  return isStaleGame(ms)
    ? h('span', { class: 'pill warn' }, [icon('clock'), `${formatElapsed(ms)} · ลืมจบเกม?`])
    : h('span', { class: 'muted small' }, formatElapsed(ms));
}

export function adminQueueView(outlet, { sid }) {
  let session;        // undefined = กำลังโหลด, null = ไม่พบ
  let entries = [];
  let games = [];
  let members = null;     // สมาชิกของก๊วน (ปุ่ม "เพิ่มคน"); null = ยังไม่มา
  let stopMembers = null;
  const wake = createWake();
  let rank = 0;         // อันดับที่เสนอ (เสนอใหม่ = +1)
  let override = null;  // { teamA:[id,id], teamB:[id,id] } หลัง admin สลับคน
  let busy = false;
  let historyOpen = false;
  let gotEntries = false;
  let gotGames = false;

  const el = h('div', { class: 'desk' });   // iPad แนวนอน: ซ้ายคอร์ท ขวาคน (css/app.css)
  render(outlet, el);
  const call = createCallUi({ root: el, gid: () => groupIdOf(session), redraw: () => draw() });
  /** เสียงเรียกตามข้อมูลล่าสุด (ได้ข้อมูลครบแล้วเท่านั้น) */
  function lookCall() {
    if (session === undefined) return;
    if (session?.status !== 'open') call.look(null);
    else if (gotEntries && gotGames) call.look({ session, entries, games, members });
  }

  /** direct = fn จัดการตอนออฟไลน์เอง (createGame); อย่างอื่นเขียนลงเครื่องแล้วไปต่อ ไม่รอ server */
  async function run(fn, okMsg, { direct = false } = {}) {
    if (busy) return false;
    busy = true;
    draw();
    try {
      await (direct ? fn() : outbox.send(fn()));
      if (okMsg) toast(okMsg);
      return true;
    } catch (err) {
      console.error(err);
      toast('ไม่สำเร็จ: ' + gameErrorMessage(err), 'error');
      return false;
    } finally {
      busy = false;
      draw();
    }
  }

  const btn = (label, onclick, cls = 'btn small secondary', disabled = false) =>
    h('button', { class: cls, type: 'button', disabled: busy || disabled, onclick }, label);

  // ---------- คอร์ท ----------
  const courtOf = (id) => courtLabel(session, id);
  function toggleCourt(court, active) {
    const courts = session.courts.map((c) => (c.id === court ? { ...c, active } : c));
    attempt(() => updateDoc(doc(db, 'sessions', sid), { courts }), `${active ? 'เปิด' : 'ปิด'}${courtOf(court)}`, { queue: true });
  }

  async function renameCourts() {
    const names = await askCourtNames(courtNames(session));
    if (!names || !session) return;
    // มีคนเปิด/ปิดคอร์ทระหว่างเปิดกล่องอยู่ → ใช้ค่าล่าสุด เปลี่ยนแค่ชื่อ
    attempt(() => updateDoc(doc(db, 'sessions', sid), { courts: nameCourts(session.courts, names) }), 'บันทึกชื่อคอร์ทแล้ว', { queue: true });
  }

  // โหมดทีม: state ของส่วนทีม (เลือกคน / preview / ทีมที่เลือกแทน) อยู่ใน panel
  // ตัวนับลูก: admin กดก็ใช้ชื่อสมาชิกที่ผูกเครื่องนี้ ไม่งั้น "admin"
  const shuttleCard = createShuttleCard(sid, () => ({
    uid: getState().user.uid,
    name: (session && entries.find((e) => e.id === getMyMemberId(groupIdOf(session)))?.name) || 'admin',
  }), () => draw());
  const panel = createTeamsPanel({ sid, run, btn, redraw: () => draw(), toggleCourt });
  const pairBox = createPairing(sid);
  let pairing = pairingOf(null);   // { style, locks } ล่าสุด

  function nameOf(q, id) {
    const p = q.people.get(id);
    return p ? p.name : '(ไม่พบ)';
  }
  const team = (q, ids) => ids.map((id) => nameOf(q, id)).join(' + ');

  function playingCard(q, game) {
    const side = (ids) => h('div', {}, ids.map((id) => h('div', {}, h('span', { 'data-who': id }, nameOf(q, id)))));
    return h('section', { class: 'card stack', 'data-court': String(game.court) },
      h('div', { class: 'row between' },
        h('div', { class: 'call-title' }, h('h2', {}, `${courtOf(game.court)} เล่นอยู่`), call.courtBell(game, courtOf(game.court))),
        playingClock(game.startedAt)),
      h('div', { class: 'next-pair' }, side(game.teamA), h('span', { class: 'muted small' }, 'พบ'), side(game.teamB)),
      session.queueMode === 'teams' ? playingHolderNote(game, session.teams || [], games, (id) => nameOf(q, id), courtOf) : null,
      liveScoreText(game) ? h('p', { class: 'center', style: 'margin:8px 0 0' }, h('strong', {}, liveScoreText(game))) : null,
      // จบเกม (ซ้าย) กับ ยกเลิกเกม (ชิดขวา) แยกห่างกัน — กันกดผิด
      h('div', { class: 'row between' },
        h('div', { class: 'row' }, btn([icon('check'), 'จบเกม'], async () => {
          const ans = await askScore({
            title: `จบเกม${courtOf(game.court)}`, teamA: team(q, game.teamA), teamB: team(q, game.teamB), okLabel: [icon('check'), 'จบเกม'], initial: game, nextSet: true, ending: true,
            requireWinner: session?.queueMode === 'teams' && Boolean(game.teamAId),
          });
          if (ans) run(() => endGame(sid, game, getState().user.uid, { score: ans.score, winner: ans.winner }, stamp()), `จบเกม${courtOf(game.court)}`);
        }, 'btn'),
        btn(midScoreLabel(game), () => midScore(q, game))),
        btn('ยกเลิกเกม', async () => (await askConfirm({
          title: `ยกเลิกเกม${courtOf(game.court)}?`, body: 'ไม่นับเป็นเกมที่เล่น — ทั้ง 4 คนกลับเข้าคิวที่เดิม',
          ok: 'ยกเลิกเกม', cancel: 'ไม่ยกเลิก', danger: true,
        })) && run(() => cancelGame(sid, game), 'ยกเลิกเกมแล้ว'), 'btn small danger')),
    );
  }

  /** บันทึกสกอร์ทีละเซ็ตระหว่างเกม (เกมยังเล่นต่อ) */
  async function midScore(q, game) {
    const ans = await askMidScore(game, courtOf(game.court), team(q, game.teamA), team(q, game.teamB));
    if (!ans || (!ans.score && !liveScoreText(game))) return;
    // จบ/ยกเลิกเกมไปแล้วระหว่างเปิดกล่อง → ไม่เขียนทับผลสุดท้าย
    if (games.find((g) => g.id === game.id)?.status !== 'playing') return toast('เกมนี้จบไปแล้ว', 'error');
    run(() => setScore(sid, game.id, ans.score), ans.score ? 'บันทึกสกอร์แล้ว เล่นต่อได้เลย' : 'ลบสกอร์แล้ว');
  }

  // คู่ที่เสนอ (override ถ้า admin สลับคนแล้ว)
  function currentSuggestion(q) {
    const avail = q.available;
    const ids = new Set(avail.map((p) => p.id));
    if (override && [...override.teamA, ...override.teamB].every((id) => ids.has(id))) {
      const get = (id) => q.people.get(id);
      const tA = override.teamA.map(get);
      const tB = override.teamB.map(get);
      return { teamA: tA, teamB: tB, ...scoreSplit(tA, tB, pairHistory(games), pairing), swapped: true };
    }
    override = null;
    const ranked = rankGames(avail, games, pairing);
    if (!ranked.length) return null;
    return { ...ranked[rank % ranked.length], total: ranked.length, index: rank % ranked.length };
  }

  const info = (p) => `${LEVELS[p.level] || '-'} · ${p.effectiveGames} เกม`;
  const closeBtn = (court) => btn(`ปิด${courtOf(court)}`, () => toggleCourt(court, false), 'btn small line');

  /** แตะชื่อในสนาม → เลือกคนรอคิวมาแทน */
  async function swap(q, sug, side, i) {
    const current = sug[side][i];
    const inGame = new Set([...sug.teamA, ...sug.teamB].map((p) => p.id));
    const options = q.available.filter((p) => !inGame.has(p.id));
    if (!options.length) return toast('ไม่มีคนรอคิวให้สลับ', 'error');
    const id = await askPick({
      title: `เปลี่ยน ${current.name} เป็นใคร?`,
      options: options.map((p) => ({ value: p.id, label: p.name, sub: info(p) })),
    });
    if (!id) return;
    const next = { teamA: sug.teamA.map((p) => p.id), teamB: sug.teamB.map((p) => p.id) };
    next[side][i] = id;
    override = next;
    draw();
  }

  function suggestCard(q, court) {
    const sug = currentSuggestion(q);
    if (!sug) {
      return h('section', { class: 'court-free' },
        h('h2', {}, `${courtOf(court)} ว่าง`),
        h('p', {}, `รอคนเพิ่ม (ว่างอยู่ ${q.available.length} คน ต้องมี 4)`),
        h('div', { class: 'row' }, closeBtn(court)));
    }
    const half = (side) => {
      const [first, second] = sug[side].map((p, i) => courtPick(p.name, info(p), () => swap(q, sug, side, i), `เปลี่ยน ${p.name} (${info(p)})`));
      return [first, isLocked(pairing.locks, sug[side].map((p) => p.id)) ? pairBox.tag() : null, second];
    };
    return h('section', { class: 'court-free' },
      h('div', { class: 'row between' },
        h('h2', {}, `${courtOf(court)} ว่าง`),
        h('span', { class: 'band-sub' }, sug.swapped ? 'คู่ที่คุณเลือกเอง' : `ระบบเสนอ ${sug.index + 1}/${sug.total}`)),
      courtWide(half('teamA'), half('teamB')),
      h('p', { class: 'band-sub' }, 'แตะชื่อเพื่อสลับคน'),
      sug.released ? pairBox.releasedLine(sug.released)
        : h('p', { class: 'band-sub' }, `ระดับมือต่าง ${sug.levelDiff} · คู่ซ้ำ ${sug.repeatPart} · เจอกันซ้ำ ${sug.repeatOpp}`),
      btn([icon('check'), `ยืนยัน ลง${courtOf(court)}`], () => run(async () => {
        await createGame(sid, court, sug.teamA.map((p) => p.id), sug.teamB.map((p) => p.id));
        override = null;
        rank = 0;
      }, `เริ่มเกม${courtOf(court)}`, { direct: true }), 'btn block'),
      h('div', { class: 'grid-2' },
        sug.swapped
          ? btn('ใช้ที่ระบบเสนอ', () => { override = null; draw(); }, 'btn small line')
          : btn([icon('refresh'), 'เสนอใหม่'], () => { override = null; rank += 1; draw(); }, 'btn small line'),
        closeBtn(court)));
  }

  const courtRow = (text, ...actions) => h('section', { class: 'card row between' }, h('h2', {}, text), ...actions);
  const closedCourtCard = (court) => courtRow(`${courtOf(court)} ปิดอยู่`, btn(`เปิด${courtOf(court)}`, () => toggleCourt(court, true)));

  /**
   * แยกคอร์ทเป็น 2 ส่วน: free = คอร์ทว่างพร้อมข้อเสนอ (พื้นเขียวบนสุด), rest = กำลังเล่น / ปิดอยู่ (แผ่นขาว)
   * จำนวนคอร์ทตั้งตอนเปิดรอบ (Decisions) — หน้านี้เปิด/ปิดได้อย่างเดียว
   */
  function courtCards(q, ctx) {
    const open = session.status === 'open';
    const freeIds = freeCourts(session, games);
    // ปกติคอร์ทละ 1 เกม — จัดคิวคนละเครื่องตอนออฟไลน์อาจซ้อนกัน → แสดงทุกเกมให้ยกเลิก/จบได้
    const playingOn = (id) => q.playing.filter((g) => g.court === id);
    // โหมดทีม: เสนอทุกคอร์ทว่างพร้อมกัน (suggestTeamGames ไม่ใช้ทีมซ้ำข้ามคอร์ท)
    const sugs = ctx && open ? panel.resolveSuggestions(ctx.tq, suggestTeamGames(freeIds, ctx.tq)) : null;
    const free = [];
    const rest = [];
    for (const c of [...session.courts].sort((a, b) => a.id - b.id)) {
      const playing = playingOn(c.id);
      if (playing.length) rest.push(...playing.map((g) => playingCard(q, g)));
      else if (!open) continue;
      else if (!c.active) rest.push(closedCourtCard(c.id));
      else if (ctx) free.push(panel.freeCourtCard(ctx, c.id, sugs.get(c.id)));
      // แบบเดิมเสนอทีละคอร์ท (spec ข้อ 6): คอร์ทว่างคอร์ทแรกเท่านั้น
      else if (!free.length && freeIds.includes(c.id)) free.push(suggestCard(q, c.id));
      else rest.push(courtRow(`${courtOf(c.id)} ว่าง`, h('span', { class: 'muted small' }, 'ยืนยันคอร์ทก่อนหน้าก่อน')));
    }
    return { free, rest };
  }

  // ---------- คนในสนาม ----------
  /** คนที่มาถึงแล้วแต่ยังไม่ได้ลงชื่อ: สมาชิกหรือแขก → เข้าคิวทันที */
  async function addPerson() {
    const picked = await askPerson(members && addableMembers(members, entries));
    if (!picked) return;
    const person = picked.member
      ? { id: picked.member.id, name: picked.member.name, level: picked.member.level, isGuest: false }
      : { id: newGuestId(), ...picked.guest, isGuest: true };
    if (splitRoster(entries, session.capacity).full && !(await askConfirm({
      title: `คนเต็ม ${session.capacity} คนแล้ว`, body: `เพิ่ม ${person.name} เข้าคิวเลยไหม?`, ok: 'เพิ่มเข้าคิว',
    }))) return;
    // ลงชื่อเองจากมือถือระหว่างเปิดกล่องอยู่ → ไม่เขียนทับ
    if (entries.some((e) => e.id === person.id && e.status !== 'cancelled')) return toast(`${person.name} อยู่ในรายชื่อแล้ว`, 'error');
    run(() => addArrived(sid, person, entries, games, stamp()), `${person.name} เข้าคิว`);
  }

  function peopleSection(q, teamsMode) {
    const { confirmed } = splitRoster(entries, session.capacity);
    const confirmedIds = new Set(confirmed.map((e) => e.id));
    const tag = (p) => `${LEVELS[p.level] || '-'} · ${p.gamesPlayed} เกม${p.gameOffset ? ` (+${p.gameOffset} มาสาย)` : ''}${pairBox.mateText(p.id)}`;
    const row = (p, pos, ...actions) => h('li', { class: 'roster-row' },
      pos ? h('span', { class: 'idx' }, String(pos)) : null,
      h('div', { class: 'grow' }, h('div', { class: 'name' }, p.name), h('div', { class: 'muted small' }, tag(p))),
      ...actions);

    // โหมดทีม: ลำดับรายคนไม่มีความหมาย (คิวเป็นทีม) → ไม่แสดง #ลำดับ
    const waiting = q.available.map((p, i) => row(p, teamsMode ? null : i + 1,
      btn('พัก', () => run(() => rest(sid, p), `${p.name} พัก`)),
      btn('กลับบ้าน', async () => (await askConfirm({ title: `${p.name} กลับบ้านแล้ว?`, body: 'ยังนับว่ามาเล่นรอบนี้ (หารค่าใช้จ่ายด้วย)', ok: 'กลับบ้านแล้ว' })) && run(() => leave(sid, p), `${p.name} กลับบ้านแล้ว`))));
    const resting = q.resting.map((p) => row(p, null,
      btn('เข้าคิว', () => run(() => resume(sid, p, stamp()), `${p.name} เข้าคิว`)),
      btn('กลับบ้าน', async () => (await askConfirm({ title: `${p.name} กลับบ้านแล้ว?`, body: 'ยังนับว่ามาเล่นรอบนี้ (หารค่าใช้จ่ายด้วย)', ok: 'กลับบ้านแล้ว' })) && run(() => leave(sid, p), `${p.name} กลับบ้านแล้ว`))));
    const notArrived = q.notArrived
      .sort((a, b) => toMillis(a.signedAt) - toMillis(b.signedAt))
      .map((p) => row(p, null,
        confirmedIds.has(p.id) ? null : h('span', { class: 'pill small warn' }, 'สำรอง'),
        btn([icon('pin'), 'มาแล้ว'], () => run(() => checkIn(sid, p, entries, games, stamp()), `${p.name} เข้าคิว`))));
    const left = q.left.map((p) => row(p, null,
      btn([icon('pin'), 'กลับมา'], () => run(() => checkIn(sid, p, entries, games, stamp()), `${p.name} เข้าคิว`))));

    const block = (title, items, empty, action = null) => h('section', { class: 'card' },
      h('div', { class: 'row between' }, h('h2', {}, `${title} ${items.length} คน`), action),
      items.length ? h('ul', { class: 'list roster-list' }, items) : h('p', { class: 'muted small', style: 'margin:4px 0 0' }, empty));

    return h('div', {},
      block('รอคิว', waiting, 'ไม่มีคนรอ', session.status === 'open' ? btn('+ เพิ่มคน', addPerson) : null),
      q.resting.length ? block('พักอยู่', resting) : null,
      block('ยังไม่มา', notArrived, 'มาครบแล้ว'),
      q.left.length ? block('กลับแล้ว', left) : null,
    );
  }

  // ---------- สกอร์ย้อนหลัง (admin — รวมรอบที่ปิดแล้ว) ----------
  async function editScore(q, game) {
    const ans = await askScore({
      title: `สกอร์${courtOf(game.court)}`, teamA: team(q, game.teamA), teamB: team(q, game.teamB),
      initial: game, okLabel: 'บันทึก',
      // เกมทีมคงที่ที่มี winner ต้องแก้ให้สอดคล้อง (รวมเกมทีมที่เสมอ)
      requireWinner: game.winner === 'A' || game.winner === 'B' || (game.winner === 'draw' && Boolean(game.teamAId)),
    });
    // เขียน winner ทุกครั้ง: ลบเซ็ต 2 ของเกมเสมอ → winner ต้องกลับเป็น null (rules ไม่ยอม 'draw' เซ็ตเดียว)
    if (ans) run(() => (session.status === 'open' ? setScore(sid, game.id, ans.score, ans.winner)
      : setClosedScore(sid, game.id, ans.score, ans.winner, { entries, games })), ans.score ? 'บันทึกสกอร์แล้ว' : 'ลบสกอร์แล้ว');
  }

  // ---------- วาด ----------
  function draw() {
    lookCall();
    if (session === undefined) return render(el, h('p', { class: 'muted' }, 'กำลังโหลด…'));
    if (session === null) return render(el, h('p', { class: 'error' }, 'ไม่พบรอบนี้'));
    const q = buildQueue(entries.filter((e) => e.status !== 'cancelled'), games);
    const teamsMode = session.queueMode === 'teams';
    pairing = pairBox.look(session, q.people);
    let ctx = null;
    if (teamsMode) {
      const teams = session.teams || [];
      ctx = { q, tq: teamQueue(teams, q.people, games, freeCourts(session, games)), teams, games, courtOf, nameOf: (id) => nameOf(q, id) };
    }
    if (session.status === 'open') loadEndPic();   // กล่องจบเกม
    const { free, rest: otherCourts } = courtCards(q, ctx);
    render(el,
      h('div', { class: 'band' },
        h('h1', { class: 'sr-only' }, 'จัดคิว'),
        h('div', { class: 'row between band-nav' },
          h('a', { href: `#/admin/s/${sid}`, class: 'back' }, '‹ จัดการรอบ'),
          h('a', { href: `#/s/${sid}/queue`, class: 'back' }, 'หน้าคิวสด ›')),
        session.status !== 'open' ? [h('div', { class: 'band-mid' }, 'รอบนี้ปิดแล้ว'), h('p', {}, 'จัดเกมไม่ได้')]
          : free.length ? free
          : [h('div', { class: 'band-mid' }, 'ไม่มีคอร์ทว่าง'), h('p', {}, q.playing.length ? 'พอจบเกม คู่ถัดไปจะขึ้นตรงนี้' : 'เปิดคอร์ทก่อนถึงจะจัดคู่ได้')]),
      h('div', { class: 'sheet' },
        h('div', { class: 'desk-courts' },
          session.status === 'open' ? [h('div', { class: 'desk-tools' }, call.button(), btn([icon('edit'), 'ชื่อคอร์ท'], renameCourts), teamsMode ? null : pairBox.button()), call.note()] : null,
          otherCourts, shuttleCard(session)),
        h('div', { class: 'desk-people' }, teamsMode ? panel.teamsSection(ctx) : null, peopleSection(q, teamsMode)),
        h('div', { class: 'desk-more' }, gameHistory(games, (id) => nameOf(q, id), courtOf, { onEdit: (g) => editScore(q, g), open: historyOpen, onToggle: (v) => { historyOpen = v; } }))),
    );
    call.paint();
  }
  draw();

  const onError = (err) => toast('โหลดข้อมูลไม่สำเร็จ: ' + errorText(err), 'error');
  const stops = [
    watchSession(sid, (s) => {
      // เปลี่ยนวิธีจัดคู่หรือคู่ที่ล็อก → เริ่มจากข้อเสนอแรกใหม่
      if (JSON.stringify(pairingOf(s)) !== JSON.stringify(pairingOf(session))) { rank = 0; override = null; }
      session = s;
      wake.want(s?.status === 'open');
      if (s) {
        setCurrentGroup(groupIdOf(s));
        stopMembers ??= watchMembers(groupIdOf(s), (list) => { members = list; lookCall(); }, (err) => console.warn('โหลดสมาชิกไม่สำเร็จ:', err));
      }
      draw();
    }, onError),
    watchEntries(sid, (list) => { entries = list; gotEntries = true; draw(); }, onError),
    watchGames(sid, (list) => { games = list; gotGames = true; draw(); }, onError),
  ];
  const timer = setInterval(draw, 30000);   // อัปเดตเวลาที่เล่นไป
  return () => { stops.forEach((s) => s()); stopMembers?.(); call.close(); wake.stop(); clearInterval(timer); };
}
