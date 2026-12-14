// admin: จัดคิวหน้างาน (#/admin/s/:sid/queue)
// คอร์ท (เปิด/ปิด, เกมที่กำลังเล่น, จบ/ยกเลิกเกม) → คู่ที่ระบบเสนอ (ยืนยัน / สลับคน / เสนอใหม่)
// → คนรอคิว → check-in / พัก / กลับ แทนสมาชิก (รวมคนใน waitlist — Q3)
// โหมดทีมคงที่ (session.queueMode === 'teams'): ข้อเสนอเป็นทีม + ส่วน "ทีม" (admin-teams.js)
import { db, doc, updateDoc } from '../firebase.js';
import { getState, setCurrentGroup } from '../state.js';
import { groupIdOf } from '../groups.js';
import { h, render, toast, attempt } from '../dom.js';
import { watchSession, watchEntries, watchGames } from '../data.js';
import { buildQueue, freeCourts, pairHistory } from '../queue-state.js';
import { rankGames, scoreSplit } from '../pairing.js';
import { createGame, endGame, cancelGame, setScore, gameErrorMessage } from '../games.js';
import { checkIn, rest, resume, leave } from '../onsite.js';
import { splitRoster, toMillis, formatElapsed, isStaleGame } from '../roster.js';
import { LEVELS } from '../validate.js';
import { sessionSummary } from './roster.js';
import { askScore, gameHistory } from './score.js';
import { courtDiagram } from './court.js';
import { icon } from '../icons.js';
import { teamQueue, suggestTeamGames } from '../team-queue.js';
import { playingHolderNote } from './teams.js';
import { createTeamsPanel } from './admin-teams.js';
import { createShuttleCard } from './shuttle.js';
import { getMyMemberId } from '../me.js';
import { askConfirm } from '../dialogs.js';

/** pill "กำลังเล่น · 12 นาที" — นานผิดปกติ (≥ 3 ชม.) เปลี่ยนเป็นเตือน "ลืมจบเกม?" */
function playingClock(t) {
  const ms = Date.now() - toMillis(t);
  return isStaleGame(ms)
    ? h('span', { class: 'pill warn' }, [icon('clock'), `กำลังเล่น · ${formatElapsed(ms)} · ลืมจบเกม?`])
    : h('span', { class: 'pill ok' }, [icon('clock'), `กำลังเล่น · ${formatElapsed(ms)}`]);
}

export function adminQueueView(outlet, { sid }) {
  let session;        // undefined = กำลังโหลด, null = ไม่พบ
  let entries = [];
  let games = [];
  let rank = 0;         // อันดับที่เสนอ (เสนอใหม่ = +1)
  let override = null;  // { teamA:[id,id], teamB:[id,id] } หลัง admin สลับคน
  let busy = false;
  let historyOpen = false;

  const el = h('div');
  render(outlet, h('p', {}, h('a', { href: `#/admin/s/${sid}`, class: 'back' }, '‹ จัดการรอบ')), el);

  async function run(fn, okMsg) {
    if (busy) return false;
    busy = true;
    draw();
    try {
      await fn();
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
  function toggleCourt(court, active) {
    const courts = session.courts.map((c) => (c.id === court ? { ...c, active } : c));
    attempt(() => updateDoc(doc(db, 'sessions', sid), { courts }), active ? `เปิดคอร์ท ${court}` : `ปิดคอร์ท ${court}`);
  }

  // โหมดทีม: state ของส่วนทีม (เลือกคน / preview / ทีมที่เลือกแทน) อยู่ใน panel
  // ตัวนับลูก: admin กดก็ใช้ชื่อสมาชิกที่ผูกเครื่องนี้ ไม่งั้น "admin"
  const shuttleCard = createShuttleCard(sid, () => ({
    uid: getState().user.uid,
    name: (session && entries.find((e) => e.id === getMyMemberId(groupIdOf(session)))?.name) || 'admin',
  }), () => draw());
  const panel = createTeamsPanel({ sid, run, btn, redraw: () => draw(), toggleCourt });

  function nameOf(q, id) {
    const p = q.people.get(id);
    return p ? p.name : '(ไม่พบ)';
  }
  const team = (q, ids) => ids.map((id) => nameOf(q, id)).join(' + ');

  function playingCard(q, game) {
    return h('div', { class: 'card court-card stack' },
      h('div', { class: 'row between' },
        h('strong', {}, `คอร์ท ${game.court}`),
        playingClock(game.startedAt)),
      courtDiagram({ teamA: game.teamA, teamB: game.teamB, nameOf: (id) => nameOf(q, id) }),
      session.queueMode === 'teams' ? playingHolderNote(game, session.teams || [], games, (id) => nameOf(q, id)) : null,
      // จบเกม (ซ้าย) กับ ยกเลิกเกม (ชิดขวา) แยกห่างกัน — กันกดผิด
      h('div', { class: 'row between' },
        btn([icon('check'), 'จบเกม'], async () => {
          const ans = await askScore({
            title: `จบเกมคอร์ท ${game.court}`, teamA: team(q, game.teamA), teamB: team(q, game.teamB), okLabel: [icon('check'), 'จบเกม'],
            requireWinner: session?.queueMode === 'teams' && Boolean(game.teamAId),
          });
          if (ans) run(() => endGame(sid, game, getState().user.uid, { score: ans.score, winner: ans.winner }), `จบเกมคอร์ท ${game.court}`);
        }, 'btn'),
        btn('ยกเลิกเกม', async () => (await askConfirm({
          title: `ยกเลิกเกมคอร์ท ${game.court}?`, body: 'ไม่นับเป็นเกมที่เล่น — ทั้ง 4 คนกลับเข้าคิวที่เดิม',
          ok: 'ยกเลิกเกม', cancel: 'ไม่ยกเลิก', danger: true,
        })) && run(() => cancelGame(sid, game), 'ยกเลิกเกมแล้ว'), 'btn small danger')),
    );
  }

  // คู่ที่เสนอ (override ถ้า admin สลับคนแล้ว)
  function currentSuggestion(q) {
    const avail = q.available;
    const ids = new Set(avail.map((p) => p.id));
    if (override && [...override.teamA, ...override.teamB].every((id) => ids.has(id))) {
      const get = (id) => q.people.get(id);
      const tA = override.teamA.map(get);
      const tB = override.teamB.map(get);
      return { teamA: tA, teamB: tB, ...scoreSplit(tA, tB, pairHistory(games)), swapped: true };
    }
    override = null;
    const ranked = rankGames(avail, games);
    if (!ranked.length) return null;
    return { ...ranked[rank % ranked.length], total: ranked.length, index: rank % ranked.length };
  }

  function swapSelect(q, sug, side, i) {
    const current = sug[side][i].id;
    const inGame = new Set([...sug.teamA, ...sug.teamB].map((p) => p.id));
    const options = q.available.filter((p) => p.id === current || !inGame.has(p.id));
    return h('select', {
      class: 'compact',
      'aria-label': `${side === 'teamA' ? 'ทีม A' : 'ทีม B'} คนที่ ${i + 1}`,
      onchange: (e) => {
        const next = { teamA: sug.teamA.map((p) => p.id), teamB: sug.teamB.map((p) => p.id) };
        next[side][i] = e.target.value;
        override = next;
        draw();
      },
    }, options.map((p) => h('option', { value: p.id, selected: p.id === current },
      `${p.name} (${LEVELS[p.level] || '-'} · ${p.effectiveGames} เกม)`)));
  }

  function suggestCard(q, court) {
    const sug = currentSuggestion(q);
    const head = h('div', { class: 'row between' },
      h('strong', {}, `คอร์ท ${court}`), h('span', { class: 'pill warn' }, 'ว่าง'));
    if (!sug) {
      return h('div', { class: 'card stack' }, head,
        h('p', { class: 'muted', style: 'margin:0' }, `รอคนเพิ่ม (ว่างอยู่ ${q.available.length} คน ต้องมี 4)`),
        btn(`ปิดคอร์ท ${court}`, () => toggleCourt(court, false)));
    }
    return h('div', { class: 'card stack' }, head,
      h('div', { class: 'muted small' }, sug.swapped ? 'คู่ที่คุณเลือกเอง' : `ระบบเสนอ (ตัวเลือก ${sug.index + 1}/${sug.total})`),
      // เรียงแนวตั้ง (ทีมละแถวเต็มความกว้าง) → ชื่อ + ระดับ + จำนวนเกม ไม่ถูกตัดบนมือถือ
      h('div', { class: 'matchup' },
        h('div', { class: 'match-team a pick' }, h('span', { class: 'team-label' }, 'ทีม A'),
          swapSelect(q, sug, 'teamA', 0), swapSelect(q, sug, 'teamA', 1)),
        h('div', { class: 'vs', 'aria-hidden': 'true' }, 'VS'),
        h('div', { class: 'match-team b pick' }, h('span', { class: 'team-label' }, 'ทีม B'),
          swapSelect(q, sug, 'teamB', 0), swapSelect(q, sug, 'teamB', 1))),
      h('div', { class: 'muted small' },
        `ระดับมือต่าง ${sug.levelDiff} · คู่ซ้ำ ${sug.repeatPart} · เจอกันซ้ำ ${sug.repeatOpp}`),
      h('div', { class: 'row' },
        btn([icon('check'), 'ยืนยัน ลงคอร์ท'], () => run(async () => {
          await createGame(sid, court, sug.teamA.map((p) => p.id), sug.teamB.map((p) => p.id));
          override = null;
          rank = 0;
        }, `เริ่มเกมคอร์ท ${court}`), 'btn'),
        btn([icon('refresh'), 'เสนอใหม่'], () => { override = null; rank += 1; draw(); }),
        sug.swapped ? btn('กลับไปใช้ที่ระบบเสนอ', () => { override = null; draw(); }) : null,
        btn(`ปิดคอร์ท ${court}`, () => toggleCourt(court, false))),
    );
  }

  function closedCourtCard(court) {
    return h('div', { class: 'card row between' },
      h('span', { class: 'muted' }, `คอร์ท ${court} — ปิดอยู่`), btn(`เปิดคอร์ท ${court}`, () => toggleCourt(court, true)));
  }

  // โหมดทีม: เสนอทุกคอร์ทว่างพร้อมกัน (suggestTeamGames ไม่ใช้ทีมซ้ำข้ามคอร์ท)
  function teamCourtsSection(ctx) {
    const { q, tq } = ctx;
    const sugs = panel.resolveSuggestions(tq, suggestTeamGames(freeCourts(session, games), tq));
    const playingByCourt = new Map(q.playing.map((g) => [g.court, g]));
    const cards = [...session.courts].sort((a, b) => a.id - b.id).map((c) => {
      const game = playingByCourt.get(c.id);
      if (game) return playingCard(q, game);
      if (!c.active) return closedCourtCard(c.id);
      return panel.freeCourtCard(ctx, c.id, sugs.get(c.id));
    });
    return h('div', {}, h('h2', {}, 'คอร์ท'), cards);
  }

  function courtsSection(q) {
    const free = freeCourts(session, games);
    const playingByCourt = new Map(q.playing.map((g) => [g.court, g]));
    const cards = [];
    let suggested = false;
    for (const c of [...session.courts].sort((a, b) => a.id - b.id)) {
      const game = playingByCourt.get(c.id);
      if (game) cards.push(playingCard(q, game));
      else if (!c.active) {
        cards.push(closedCourtCard(c.id));
      } else if (!suggested && free.includes(c.id)) {
        // เสนอทีละคอร์ท (spec ข้อ 6): คอร์ทว่างคอร์ทแรกเท่านั้น
        cards.push(suggestCard(q, c.id));
        suggested = true;
      } else {
        cards.push(h('div', { class: 'card row between' },
          h('strong', {}, `คอร์ท ${c.id}`), h('span', { class: 'muted small' }, 'ว่าง — ยืนยันคอร์ทก่อนหน้าก่อน')));
      }
    }
    // จำนวนคอร์ทตั้งตอนเปิดรอบ (Decisions) — หน้านี้เปิด/ปิดได้อย่างเดียว
    return h('div', {}, h('h2', {}, 'คอร์ท'), cards);
  }

  // ---------- คนในสนาม ----------
  function peopleSection(q, teamsMode) {
    const { confirmed } = splitRoster(entries, session.capacity);
    const confirmedIds = new Set(confirmed.map((e) => e.id));
    const tag = (p) => `${LEVELS[p.level] || '-'} · ${p.gamesPlayed} เกม${p.gameOffset ? ` (+${p.gameOffset} มาสาย)` : ''}`;
    const row = (p, ...actions) => h('li', { class: 'roster-row' },
      h('span', { class: 'grow' }, h('span', { class: 'name' }, p.name), ' ', h('span', { class: 'muted small' }, tag(p))),
      ...actions);

    // โหมดทีม: ลำดับรายคนไม่มีความหมาย (คิวเป็นทีม) → ไม่แสดง #ลำดับ
    const waiting = q.available.map((p, i) => row(p,
      teamsMode ? null : h('span', { class: 'pill small ok' }, `#${i + 1}`),
      btn('พัก', () => run(() => rest(sid, p), `${p.name} พัก`)),
      btn('กลับบ้าน', async () => (await askConfirm({ title: `${p.name} กลับบ้านแล้ว?`, body: 'ยังนับว่ามาเล่นรอบนี้ (หารค่าใช้จ่ายด้วย)', ok: 'กลับบ้านแล้ว' })) && run(() => leave(sid, p), `${p.name} กลับบ้านแล้ว`))));
    const resting = q.resting.map((p) => row(p,
      btn('▶ เข้าคิว', () => run(() => resume(sid, p), `${p.name} เข้าคิว`)),
      btn('กลับบ้าน', async () => (await askConfirm({ title: `${p.name} กลับบ้านแล้ว?`, body: 'ยังนับว่ามาเล่นรอบนี้ (หารค่าใช้จ่ายด้วย)', ok: 'กลับบ้านแล้ว' })) && run(() => leave(sid, p), `${p.name} กลับบ้านแล้ว`))));
    const notArrived = q.notArrived
      .sort((a, b) => toMillis(a.signedAt) - toMillis(b.signedAt))
      .map((p) => row(p,
        confirmedIds.has(p.id) ? null : h('span', { class: 'pill small warn' }, 'waitlist'),
        btn([icon('pin'), 'check-in'], () => run(() => checkIn(sid, p, entries, games), `${p.name} เข้าคิว`))));
    const left = q.left.map((p) => row(p,
      btn([icon('pin'), 'กลับมา'], () => run(() => checkIn(sid, p, entries, games), `${p.name} เข้าคิว`))));

    const block = (title, items, empty) => h('div', { class: 'card' },
      h('strong', {}, `${title} (${items.length})`),
      items.length ? h('ul', { class: 'list roster-list' }, items) : h('p', { class: 'muted small', style: 'margin:4px 0 0' }, empty));

    return h('div', {},
      h('h2', {}, 'คนในสนาม'),
      block('รอคิว', waiting, 'ไม่มีคนรอ'),
      q.resting.length ? block('พักอยู่', resting) : null,
      block('ยังไม่มา', notArrived, 'มาครบแล้ว'),
      q.left.length ? block('กลับแล้ว', left) : null,
    );
  }

  // ---------- สกอร์ย้อนหลัง (admin — รวมรอบที่ปิดแล้ว) ----------
  async function editScore(q, game) {
    const ans = await askScore({
      title: `สกอร์คอร์ท ${game.court}`, teamA: team(q, game.teamA), teamB: team(q, game.teamB),
      initial: game, okLabel: 'บันทึก',
      // เกมทีมคงที่ที่มี winner ต้องแก้ให้สอดคล้อง (รวมเกมทีมที่เสมอ)
      requireWinner: game.winner === 'A' || game.winner === 'B' || (game.winner === 'draw' && Boolean(game.teamAId)),
    });
    // เขียน winner ทุกครั้ง: ลบเซ็ต 2 ของเกมเสมอ → winner ต้องกลับเป็น null (rules ไม่ยอม 'draw' เซ็ตเดียว)
    if (ans) run(() => setScore(sid, game.id, ans.score, ans.winner), ans.score ? 'บันทึกสกอร์แล้ว' : 'ลบสกอร์แล้ว');
  }

  // ---------- วาด ----------
  function draw() {
    if (session === undefined) return render(el, h('p', { class: 'muted' }, 'กำลังโหลด…'));
    if (session === null) return render(el, h('p', { class: 'error' }, 'ไม่พบรอบนี้'));
    const q = buildQueue(entries.filter((e) => e.status !== 'cancelled'), games);
    const done = games.filter((g) => g.status === 'done').length;
    const teamsMode = session.queueMode === 'teams';
    let ctx = null;
    if (teamsMode) {
      const teams = session.teams || [];
      ctx = { q, tq: teamQueue(teams, q.people, games, freeCourts(session, games)), teams, games, nameOf: (id) => nameOf(q, id) };
    }
    render(el,
      h('h1', {}, 'จัดคิว'),
      h('p', { class: 'muted', style: 'margin-top:-6px' }, `${sessionSummary(session)} · จบไปแล้ว ${done} เกม`),
      session.status !== 'open' ? h('p', { class: 'error' }, 'รอบนี้ปิดแล้ว — จัดเกมไม่ได้') : null,
      h('div', { class: 'row', style: 'margin-bottom:4px' },
        h('a', { class: 'btn small secondary', href: `#/s/${sid}/queue` }, 'หน้าคิวสด (สมาชิก)')),
      teamsMode ? teamCourtsSection(ctx) : courtsSection(q),
      shuttleCard(session),
      teamsMode ? panel.teamsSection(ctx) : null,
      gameHistory(games, (id) => nameOf(q, id), { onEdit: (g) => editScore(q, g), open: historyOpen, onToggle: (v) => { historyOpen = v; } }),
      peopleSection(q, teamsMode),
    );
  }
  draw();

  const onError = (err) => toast('โหลดข้อมูลไม่สำเร็จ: ' + err.message, 'error');
  const stops = [
    watchSession(sid, (s) => { session = s; if (s) setCurrentGroup(groupIdOf(s)); draw(); }, onError),
    watchEntries(sid, (list) => { entries = list; draw(); }, onError),
    watchGames(sid, (list) => { games = list; draw(); }, onError),
  ];
  // อัปเดตเวลาที่เล่นไปทุก 30 วิ (ไม่วาดระหว่างเลือกใน select เพื่อไม่ให้ dropdown ปิด)
  const timer = setInterval(() => { if (document.activeElement?.tagName !== 'SELECT') draw(); }, 30000);
  return () => { stops.forEach((s) => s()); clearInterval(timer); };
}
