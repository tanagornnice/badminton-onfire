// หน้าคิวสด (#/s/:sid/queue) — สมาชิกดูได้ทุกคน, realtime
// บน (พื้นเขียว): สนามทุกคอร์ท · แผ่นขาว: คู่ถัดไป + คิว · ล่าง (แถบส้ม): สถานะของฉัน + ปุ่มหลัก 1 ปุ่ม (js/my-bar.js)
// โหมดทีมคงที่: คิวทีม + ผู้ครองคอร์ท แทนคู่ถัดไป/คนรอรายคน
import { errorText } from '../error-text.js';
import { afterSignIn, getState, subscribe, setCurrentGroup } from '../state.js';
import { groupIdOf, canAdminGroup } from '../groups.js';
import { h, render, toast, attempt, needNet } from '../dom.js';
import { outbox } from '../outbox.js';
import { stamp } from '../offline.js';
import { watchSession, watchEntries, watchGames, watchMembers } from '../data.js';
import { buildQueue, freeCourts } from '../queue-state.js';
import { suggestNextGame } from '../pairing.js';
import { endGame, setScore, gameErrorMessage } from '../games.js';
import { toMillis, formatElapsed, isStaleGame, splitRoster } from '../roster.js';
import { checkIn, rest, resume } from '../onsite.js';
import { myBar } from '../my-bar.js';
import { createQueueMotion, createBarMotion } from '../motion.js';
import { mebar, askRest, createCall } from './mebar.js';
import { LEVELS } from '../validate.js';
import { getMyMemberId } from '../me.js';
import { createWake, keepAwake } from '../wake.js';
import { createShuttleCard } from './shuttle.js';
import { levelLegend } from './roster.js';
import { askScore, askMidScore, liveScoreText, midScoreLabel, gameHistory, canAddScore } from './score.js';
import { courtField } from './court.js';
import { personTag } from './avatar.js';
import { icon } from '../icons.js';
import { createStories } from '../stories.js';
import { pastGames } from '../story-data.js';
import { teamQueue, teamOf, MAX_STREAK } from '../team-queue.js';
import { teamGamesText, playingHolder } from './teams.js';

const STORY_ICON = { revenge: 'flame', hot: 'users', badge: 'medal', new: 'users' };
const since = (t) => Date.now() - toMillis(t);

export function queueView(outlet, { sid }) {
  let session;
  let entries = [];
  let games = [];
  let gotEntries = false;   // ข้อมูลมาครบหรือยัง (ก่อนครบ = ไม่ขยับ)
  let gotGames = false;
  let busy = false;
  let historyOpen = false;
  let helpOpen = false;
  const call = createCall();
  let gid = null;   // ก๊วนของรอบนี้ (รู้หลังโหลด session)
  let myId = null;  // "ฉันคือใคร" ของก๊วนนี้
  let members = new Map();   // รูปโปรไฟล์ — โหลดไม่สำเร็จ คิวยังใช้ได้ (เห็นตัวอักษรแทนรูป)
  let stopMembers = null;
  let past = null;   // เกมของรอบก่อน ๆ ใช้แต่งเรื่องเล่า (null = ยังไม่มี/โหลดไม่ได้ → ไม่มีเรื่องเล่า คิวใช้ได้ปกติ)
  let askedPast = false;
  let told = { games: null, past: null, stories: null };   // คิดใหม่เฉพาะเมื่อเกมเปลี่ยน ไม่ใช่ทุกครั้งที่วาด
  function storiesNow() {
    if (!past || !session) return null;
    if (told.games !== games || told.past !== past) told = { games, past, stories: createStories(past, session, games) };
    return told.stories;
  }
  const wake = createWake();
  const syncWake = () => wake.want(session?.status === 'open' && keepAwake.get());
  const awakeSwitch = () => (wake.supported && session.status === 'open' ? h('label', { class: 'awake', 'data-flip': 's-awake' },
    h('input', { type: 'checkbox', checked: keepAwake.get(), onchange: (e) => { keepAwake.set(e.target.checked); syncWake(); } }),
    'เปิดจอค้างไว้ในหน้านี้') : null);
  // ตัวนับลูก: ชื่อคนกด = ชื่อที่ผูกเครื่องนี้ไว้ (ไม่รู้ = "ใครสักคน")
  const shuttleCard = createShuttleCard(sid, () => ({
    uid: getState().user.uid,
    name: entries.find((e) => e.id === myId)?.name || 'ใครสักคน',
  }), () => draw());

  const el = h('div', { class: 'live' });   // iPad แนวนอน: คอร์ทเรียงแถวเดียว, คู่ถัดไป | คิว
  const motion = createQueueMotion(el);
  const barMotion = createBarMotion();
  render(outlet, el);

  async function finish(game, teamText) {
    const asAdmin = canAdminGroup(getState(), gid);
    if (busy || (!asAdmin && needNet())) return;   // จบเกมตอนออฟไลน์ได้เฉพาะ admin
    // phase 2: กรอกสกอร์ตอนจบเกม (ไม่บังคับ) — กดยกเลิก = ยังไม่จบเกม
    const ans = await askScore({
      title: `จบเกมคอร์ท ${game.court}`,
      teamA: teamText(game.teamA), teamB: teamText(game.teamB), okLabel: [icon('check'), 'จบเกม'], blankLabel: 'จบเกม ไม่ใส่สกอร์', initial: game, nextSet: true,
      requireWinner: session?.queueMode === 'teams' && Boolean(game.teamAId),
    });
    if (!ans) return;
    busy = true;
    draw();
    try {
      const result = { score: ans.score, winner: ans.winner };
      await (asAdmin ? outbox.send(endGame(sid, game, getState().user.uid, result, stamp()))
        : endGame(sid, game, getState().user.uid, result));
      toast(`จบเกมคอร์ท ${game.court} แล้ว`);
    } catch (err) {
      console.error(err);
      // อีกคนกดจบไปก่อนแล้ว → rules ปฏิเสธ (เกมไม่ใช่ playing แล้ว)
      toast('ไม่สำเร็จ: ' + (err?.code === 'permission-denied' ? 'เกมนี้อาจถูกจบไปแล้ว' : gameErrorMessage(err)), 'error');
    } finally {
      busy = false;
      draw();
    }
  }

  /** บันทึกสกอร์ทีละเซ็ตระหว่างเกม (เกมยังเล่นต่อ) */
  async function saveMidScore(game, teamText) {
    const asAdmin = canAdminGroup(getState(), gid);
    if (busy || (!asAdmin && needNet())) return;
    const ans = await askMidScore(game, teamText(game.teamA), teamText(game.teamB));
    if (!ans || busy || (!ans.score && !liveScoreText(game))) return;
    // จบ/ยกเลิกเกมไปแล้วระหว่างเปิดกล่อง → ไม่เขียนทับผลสุดท้าย
    if (games.find((g) => g.id === game.id)?.status !== 'playing') return toast('เกมนี้จบไปแล้ว', 'error');
    busy = true;
    draw();
    await attempt(() => setScore(sid, game.id, ans.score), ans.score ? 'บันทึกสกอร์แล้ว เล่นต่อได้เลย' : 'ลบสกอร์แล้ว', { queue: asAdmin });
    busy = false;
    draw();
  }

  /** เติมสกอร์เกมของฉันที่จบไปโดยไม่มีสกอร์ (ครั้งเดียว — แก้ทีหลังเป็นของ admin) */
  async function addLateScore(game, teamText) {
    if (busy || needNet()) return;
    const ans = await askScore({
      title: `สกอร์คอร์ท ${game.court}`, teamA: teamText(game.teamA), teamB: teamText(game.teamB),
      okLabel: 'บันทึก', blankHint: 'บันทึกได้ครั้งเดียว ถ้ากรอกผิดให้แอดมินแก้', fixedWinner: game.winner ?? null,
    });
    if (!ans?.score || busy) return;
    if (!canAddScore(games.find((g) => g.id === game.id), myId)) return toast('มีคนใส่สกอร์เกมนี้แล้ว', 'error');
    if (needNet()) return;
    busy = true;
    draw();
    try {
      await setScore(sid, game.id, ans.score, ans.winner ?? undefined);
      toast('บันทึกสกอร์แล้ว');
    } catch (err) {
      console.error(err);
      toast(err?.code === 'permission-denied' ? 'ใส่ไม่ได้ อาจมีคนใส่ไปแล้วหรือรอบปิดแล้ว' : 'ไม่สำเร็จ: ' + errorText(err), 'error');
    }
    busy = false;
    draw();
  }

  // ปุ่มในแถบสถานะของฉัน: พัก / กลับมาเล่น / มาถึงแล้ว
  async function changeStatus(action, entry) {
    if (busy) return;
    if (action === 'rest' && !(await askRest())) return;
    if (busy) return;
    busy = true;
    draw();
    await (action === 'rest' ? attempt(() => rest(sid, entry), 'พักแล้ว ไม่ถูกจัดลงเกม')
      : action === 'resume' ? attempt(() => resume(sid, entry), 'เข้าคิวแล้ว')
      : attempt(() => checkIn(sid, entry, entries, games), 'เข้าคิวแล้ว'));
    busy = false;
    draw();
  }

  function draw() {
    if (session === undefined) return render(el, h('p', { class: 'muted center' }, 'กำลังโหลด…'));
    if (session === null) {
      return render(el, h('div', { class: 'card center' }, h('p', {}, 'ไม่พบรอบนี้'), h('a', { href: '#/', class: 'btn secondary' }, 'กลับหน้าแรก')));
    }
    const q = buildQueue(entries.filter((e) => e.status !== 'cancelled'), games);
    const name = (id) => q.people.get(id)?.name || '(?)';
    const teamText = (ids) => ids.map(name).join(' + ');
    const stories = storiesNow();
    const storyLine = (teamA, teamB) => {
      const s = stories?.storyOf(teamA, teamB, name);
      return s ? h('p', { class: 'story' }, [icon(STORY_ICON[s.kind]), ...s.parts.flatMap((p) => [h('span', {}, p), ' '])]) : null;
    };
    const revengeBadge = (g) => {
      const ids = stories?.revenged.get(g.id);
      return ids ? h('p', { class: 'history-story' }, h('span', { class: 'pill small ok' }, [icon('flame'), `${ids.map(name).join(', ')} ล้างตาสำเร็จ`])) : null;
    };
    const isAdmin = canAdminGroup(getState(), gid);
    const isOpen = session.status === 'open';
    const teamsMode = session.queueMode === 'teams';
    const teams = teamsMode ? (session.teams || []) : [];
    const tq = teamsMode ? teamQueue(teams, q.people, games, freeCourts(session, games)) : null;

    // ---- สนาม ----
    const holdLine = (team, streak) => h('p', { class: 'ct-note' }, h('b', {}, teamText(team.players)), ` ชนะติด ${streak}/${MAX_STREAK}`);
    const playingByCourt = new Map(q.playing.map((g) => [g.court, g]));
    const sorted = [...(session.courts || [])].sort((a, b) => a.id - b.id);
    const shown = sorted.filter((c) => c.active || playingByCourt.has(c.id));
    const closed = sorted.filter((c) => !shown.includes(c)).map((c) => c.id);
    const head = (id, right) => h('div', { class: 'ct-head' }, h('h2', {}, `คอร์ท ${id}`), h('span', {}, right));
    const courts = shown.map((c) => {
      const g = playingByCourt.get(c.id);
      if (!g) {
        const hd = tq?.holders.get(c.id);
        return h('section', { class: 'ct', 'data-court': c.id }, head(c.id, 'ว่าง'),
          courtField({ message: !isOpen ? 'รอบนี้ปิดแล้ว' : hd ? 'รอทีมคู่แข่ง' : 'รอแอดมินจัดคู่ถัดไป' }),
          hd && isOpen ? holdLine(hd.team, hd.streak) : null);
      }
      const ms = since(g.startedAt);
      const inGame = [...g.teamA, ...g.teamB].includes(myId);
      const hd = teamsMode ? playingHolder(g, teams, games) : null;
      return h('section', { class: `ct${inGame ? ' mine' : ''}`, 'data-court': c.id },
        head(c.id, formatElapsed(ms)),
        courtField({ teamA: g.teamA, teamB: g.teamB, nameOf: name, myId }),
        storyLine(g.teamA, g.teamB),
        hd ? holdLine(hd.team, hd.streak) : null,
        liveScoreText(g) ? h('p', { class: 'ct-note' }, h('b', {}, liveScoreText(g))) : null,
        isStaleGame(ms) ? h('p', { class: 'ct-note' }, h('span', { class: 'pill warn' }, [icon('clock'), 'ลืมจบเกม?'])) : null,
        isOpen && (isAdmin || inGame)
          ? h('button', { class: 'btn small line block', type: 'button', disabled: busy, 'aria-label': `${midScoreLabel(g)}คอร์ท ${c.id}`, onclick: () => saveMidScore(g, teamText) }, midScoreLabel(g))
          : null,
        // คนในเกมจบเกมจากแถบส้มด้านล่าง — ตรงนี้ให้ admin จบแทนคอร์ทอื่น
        isAdmin && !inGame
          ? h('button', { class: 'btn small block', type: 'button', disabled: busy, 'aria-label': `จบเกมคอร์ท ${c.id}`, onclick: () => finish(g, teamText) }, [icon('check'), 'จบเกม'])
          : null);
    });

    // ---- คู่ถัดไป (คาดการณ์ — admin อาจสลับคน) ----
    function nextSection() {
      const next = suggestNextGame(q.available, games);
      // คู่ที่เสนอไม่ใช่ 4 คนแรกของคิว → บอกเหตุผล (กันคนในคิวสงสัยว่าทำไมถูกข้าม)
      const first4 = new Set(q.available.slice(0, 4).map((p) => p.id));
      const skips = next && [...next.teamA, ...next.teamB].some((p) => !first4.has(p.id));
      const pair = (list) => h('div', {}, list.map((p) => h('div', {}, h('span', { class: p.id === myId ? 'me-name' : '' }, p.name))));
      return h('section', { class: 'card', 'data-flip': 's-next' },
        h('div', { class: 'row between' }, h('h2', {}, 'คู่ถัดไป'), next ? h('span', { class: 'muted small' }, 'คาดการณ์ แอดมินอาจสลับคน') : null),
        next
          ? [h('div', { class: 'next-pair' }, pair(next.teamA), h('span', { class: 'muted small' }, 'พบ'), pair(next.teamB)),
              storyLine(next.teamA.map((p) => p.id), next.teamB.map((p) => p.id)),
              skips ? h('p', { class: 'muted small center', style: 'margin:4px 0 0' }, 'จับคู่ตามระดับมือให้สูสี จึงอาจไม่ตรงลำดับคิว') : null]
          : h('p', { class: 'muted', style: 'margin:0' }, `รอคนเพิ่ม (ว่าง ${q.available.length} คน ต้องมี 4)`));
    }

    // ---- คิว ----
    const restingLine = q.resting.length
      ? h('p', { class: 'muted small', style: 'margin:10px 0 0' }, [icon('coffee'), `พัก: ${q.resting.map((p) => p.name).join(', ')}`]) : null;
    const queueRow = (id, i, mine, people, meta) => h('li', { class: `roster-row${mine ? ' me' : ''}`, 'data-flip': `q-${id}` },
      h('span', { class: 'idx' }, String(i + 1)), h('span', { class: 'grow team-people' }, people), h('span', { class: 'muted small q-meta' }, meta));
    const queueHelp = () => h('details', { class: 'queue-help', open: helpOpen, ontoggle: (e) => { helpOpen = e.target.open; } },
      h('summary', {}, 'ระบบจัดคู่ถัดไปยังไง'),
      h('ul', {},
        h('li', {}, 'คนที่เล่นน้อยกว่าได้ลงก่อน'),
        h('li', {}, 'เล่นเท่ากัน ดูจากคนที่รอนาน แล้วจับให้ระดับมือสูสีและไม่ซ้ำคู่เดิม'),
        h('li', {}, 'มาสาย เริ่มนับเกมเท่าคนที่เล่นน้อยสุดตอนนั้น'),
        h('li', {}, 'พักแล้วกลับมา เวลารอเริ่มนับใหม่'),
        h('li', {}, 'แอดมินสลับคนได้เสมอ')));
    const waiting = () => h('section', { class: 'card', 'data-flip': 's-queue' },
      h('h2', {}, `รอคิว ${q.available.length} คน`),
      q.available.length
        ? [h('ol', { class: 'list roster-list', id: 'queue-list' }, q.available.map((p, i) => queueRow(p.id, i, p.id === myId, personTag(p.name, members.get(p.id)),
            `${LEVELS[p.level] || '-'} · ${p.gamesPlayed} เกม · รอ ${formatElapsed(since(p.waitSince))}`))), levelLegend(), queueHelp()]
        : h('p', { class: 'muted', style: 'margin:0' }, 'ไม่มีคนรอ'),
      restingLine);
    const myTeamId = teamOf(teams, myId)?.id;
    const teamWaiting = () => h('section', { class: 'card', 'data-flip': 's-queue' },
      h('h2', {}, `คิวทีม ${tq.waiting.length} ทีม`),
      tq.waiting.length
        ? h('ol', { class: 'list roster-list', id: 'queue-list' }, tq.waiting.map((t, i) => queueRow(t.id, i, t.id === myTeamId,
            t.players.map((id) => personTag(name(id), members.get(id))), teamGamesText(t, games))))
        : h('p', { class: 'muted', style: 'margin:0' }, 'ไม่มีทีมรอ'),
      tq.unpaired.length ? h('p', { class: 'muted small', style: 'margin:10px 0 0' }, `รอคู่: ${tq.unpaired.map(name).join(', ')}`) : null,
      restingLine);

    // ---- แถบสถานะของฉัน ----
    const bar = myBar({
      myId, q, games, session, teams, tq,
      confirmedIds: new Set(splitRoster(entries, session.capacity).confirmed.map((e) => e.id)),
    });
    const barEl = mebar(bar, {
      disabled: busy,
      onAct: (action) => (action === 'bill' ? (location.hash = `#/s/${sid}/bill`) : action === 'finish'
        ? finish(games.find((g) => g.id === q.people.get(myId).gameId), teamText)
        : changeStatus(action, entries.find((e) => e.id === myId))),
    });

    const pos = motion.before();
    render(el,
      h('h1', { class: 'sr-only' }, 'คิวสด'),
      h('div', { class: 'band' },
        h('div', { class: 'pair' }, courts),
        closed.length ? h('p', { class: 'ct-note' }, `ปิดอยู่: คอร์ท ${closed.join(', ')}`) : null,
        isAdmin && isOpen ? h('a', { class: 'btn secondary block', href: `#/admin/s/${sid}/queue` }, 'จัดคิว') : null),
      h('div', { class: 'sheet' },
        !isOpen ? null : teamsMode ? teamWaiting() : [nextSection(), waiting()],
        h('div', { 'data-flip': 's-shuttle' }, shuttleCard(session)),
        awakeSwitch(),
        gameHistory(games, name, { myId, onAdd: isOpen ? (g) => addLateScore(g, teamText) : null, badgeOf: revengeBadge, open: historyOpen, onToggle: (v) => { historyOpen = v; } })),
      barEl,
    );
    const ready = gotEntries && gotGames;
    motion.after(pos, ready ? new Map(shown.map((c) => [c.id, playingByCourt.get(c.id)?.id ?? null])) : null);
    barMotion(el, bar, ready);
    call(games, myId, name, ready);
  }
  draw();

  return afterSignIn(() => {
    const onError = (err) => toast('โหลดข้อมูลไม่สำเร็จ: ' + errorText(err), 'error');
    const stops = [
      watchSession(sid, (s) => {
        session = s;
        syncWake();
        if (s) {
          if (!askedPast) {
            askedPast = true;
            pastGames(groupIdOf(s)).then((list) => { past = list; if (past) draw(); }, (err) => console.warn('โหลดเกมรอบก่อนไม่สำเร็จ:', err));
          }
          gid = groupIdOf(s); myId = getMyMemberId(gid); setCurrentGroup(gid);
          stopMembers ??= watchMembers(gid, (list) => { members = new Map(list.map((m) => [m.id, m])); draw(); },
            (err) => console.warn('โหลดรูปโปรไฟล์ไม่สำเร็จ:', err));
        }
        draw();
      }, onError),
      watchEntries(sid, (list) => { entries = list; gotEntries = true; draw(); }, onError),
      watchGames(sid, (list) => { games = list; gotGames = true; draw(); }, onError),
    ];
    const timer = setInterval(draw, 30000); // อัปเดตเวลา
    const stopState = subscribe(() => draw()); // สิทธิ์ admin มาทีหลังได้
    const onShow = () => { if (!document.hidden) draw(); };   // กลับมาเปิดจอ → เล่นสิ่งที่เปลี่ยนไประหว่างนั้น
    document.addEventListener('visibilitychange', onShow);
    return () => { document.removeEventListener('visibilitychange', onShow); stops.forEach((s) => s()); stopMembers?.(); wake.stop(); clearInterval(timer); stopState(); };
  });
}
