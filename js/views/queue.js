// หน้าคิวสด (#/s/:sid/queue) — สมาชิกดูได้ทุกคน, realtime
// บน: สนามจริง (js/court-scene.js) — มือถือเห็นใหญ่ 1 คอร์ท คอร์ทอื่นเป็นแถวให้แตะสลับ, จอกว้างเห็นทุกคอร์ท · แผ่นขาว: คู่ถัดไป + คิว · ล่าง (แถบส้ม): สถานะของฉัน + ปุ่มหลัก 1 ปุ่ม (js/my-bar.js)
// โหมดทีมคงที่: คิวทีม + ผู้ครองคอร์ท แทนคู่ถัดไป/คนรอรายคน
import { errorText } from '../error-text.js';
import { afterSignIn, getState, subscribe, setCurrentGroup } from '../state.js';
import { groupIdOf, canAdminGroup } from '../groups.js';
import { h, render, toast, attempt, needNet } from '../dom.js';
import { outbox } from '../outbox.js';
import { stamp } from '../offline.js';
import { watchSession, watchEntries, watchGames, watchMembers, watchGuesses } from '../data.js';
import { buildQueue, freeCourts } from '../queue-state.js';
import { suggestNextGame, isLocked, liveLocks, pairingOf } from '../pairing.js';
import { queueRules, skipText } from '../pairing-text.js';
import { courtLabel } from '../courts.js';
import { endGame, setScore, gameErrorMessage } from '../games.js';
import { toMillis, formatElapsed, isStaleGame, splitRoster } from '../roster.js';
import { checkIn, rest, resume } from '../onsite.js';
import { myBar } from '../my-bar.js';
import { createQueueMotion, createBarMotion, calm } from '../motion.js';
import { art, artUrl } from '../art.js';
import { figureOf } from '../figure.js';
import { courtMove, focusCourt, sides, topFirst } from '../court-math.js';
import { createScene, THUMBS, WIDE } from '../court-scene.js';
import { loadEndPic } from './end-pic.js';
import { mebar, askRest, createCall } from './mebar.js';
import { LEVELS } from '../validate.js';
import { getMyMemberId } from '../me.js';
import { createWake, keepAwake } from '../wake.js';
import { createShuttleCard } from './shuttle.js';
import { shuttleBy } from '../shuttle.js';
import { wrongDevice, WRONG_DEVICE } from '../device.js';
import { levelLegend } from './roster.js';
import { askScore, askMidScore, endedText, liveScoreText, midScoreLabel, gameHistory, canAddScore } from './score.js';
import { courtField } from './court.js';
import { personTag } from './avatar.js';
import { icon } from '../icons.js';
import { storyTeller, storyLine, revengeText } from './story.js';
import { guessBox, guessBoard, saveGuess } from './guess.js';
import { teamQueue, teamOf, MAX_STREAK } from '../team-queue.js';
import { teamGamesText, playingHolder } from './teams.js';

const since = (t) => Date.now() - toMillis(t);

export function queueView(outlet, { sid }) {
  let session;
  let entries = [];
  let games = [];
  let guesses = null;       // คำทาย (null = ยังโหลดไม่ได้ → ไม่มีช่องทาย)
  let gotEntries = false;   // ข้อมูลมาครบหรือยัง (ก่อนครบ = ไม่ขยับ)
  let gotGames = false;
  let busy = false;
  let historyOpen = false;
  let helpOpen = false;
  const call = createCall();
  let gid = null;   // ก๊วนของรอบนี้ (รู้หลังโหลด session)
  let myId = null;  // "ฉันคือใคร" ของก๊วนนี้
  let members = new Map();   // รูปโปรไฟล์และตัวในสนาม — โหลดไม่สำเร็จ คิวยังใช้ได้ (ตัวอักษรแทนรูป, ตัวมาตรฐาน)
  let gotMembers = false;    // รู้แล้วว่าใครใช้ตัวไหน (ก่อนรู้ = ยังไม่โหลดภาพคน จะได้ไม่โหลดผิดชุด)
  const wide = matchMedia(WIDE);
  const scenes = new Map();  // คอร์ท → { scene, game } ฉากเดิมข้ามการวาดใหม่
  const seen = new Map();    // คอร์ท → id เกมที่เห็นครั้งก่อน (รวมคอร์ทที่ไม่ได้โชว์ใหญ่)
  let seenAt = null;         // ข้อมูลครบครั้งแรกเมื่อไร
  let focus = null;          // คอร์ทที่โชว์ใหญ่บนมือถือ
  let picked = null;         // คอร์ทที่แตะเลือกดูเองบนมือถือ
  let myGame = null;         // เกมที่ฉันกำลังเล่น ณ การวาดครั้งก่อน
  const asked = new Set();   // ภาพย่อที่กำลังโหลด
  let stopMembers = null;
  const teller = storyTeller(() => draw());
  const wake = createWake();
  const syncWake = () => wake.want(session?.status === 'open' && keepAwake.get());
  const awakeSwitch = () => (wake.supported && session.status === 'open' ? h('label', { class: 'awake', 'data-flip': 's-awake' },
    h('input', { type: 'checkbox', checked: keepAwake.get(), onchange: (e) => { keepAwake.set(e.target.checked); syncWake(); } }),
    'เปิดจอค้างไว้ในหน้านี้') : null);
  // ตัวนับลูก: คนกด = ชื่อที่ผูกเครื่องนี้ไว้
  const shuttleCard = createShuttleCard(sid, () => {
    const admin = canAdminGroup(getState(), gid);
    if (!admin && !(gotEntries && gotMembers)) return undefined;
    return shuttleBy({ uid: getState().user.uid, admin, myId, member: members.get(myId), entryName: entries.find((e) => e.id === myId)?.name });
  }, () => draw());
  /** ฐานข้อมูลรับจบเกม/สกอร์จากเครื่องของคนในเกมเท่านั้น → รู้อยู่แล้วว่าไม่ได้ ก็บอกก่อนให้กรอก */
  const notMine = () => wrongDevice(members.get(myId), getState().user.uid) && (toast(WRONG_DEVICE, 'error'), true);

  const courtOf = (id) => courtLabel(session, id);

  const el = h('div', { class: 'live' });   // iPad แนวนอน: คอร์ทเรียงแถวเดียว (ไม่เกิน 4), คู่ถัดไป | คิว
  const motion = createQueueMotion(el);
  const barMotion = createBarMotion();
  render(outlet, el);

  async function finish(game, teamText) {
    const asAdmin = canAdminGroup(getState(), gid);
    if (busy || (!asAdmin && (needNet() || notMine()))) return;   // จบเกมตอนออฟไลน์ได้เฉพาะ admin
    // ถามฝั่งที่ชนะก่อน สกอร์ไม่บังคับ — กดยกเลิก = ยังไม่จบเกม
    const ans = await askScore({
      title: `จบเกม${courtOf(game.court)}`,
      teamA: teamText(game.teamA), teamB: teamText(game.teamB), okLabel: [icon('check'), 'จบเกม'], initial: game, nextSet: true, ending: true,
      requireWinner: session?.queueMode === 'teams' && Boolean(game.teamAId),
    });
    if (!ans) return;
    busy = true;
    draw();
    try {
      const result = { score: ans.score, winner: ans.winner };
      await (asAdmin ? outbox.send(endGame(sid, game, getState().user.uid, result, stamp()))
        : endGame(sid, game, getState().user.uid, result));
      toast(endedText(game, result, teamText, courtOf(game.court)));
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
    if (busy || (!asAdmin && (needNet() || notMine()))) return;
    const ans = await askMidScore(game, courtOf(game.court), teamText(game.teamA), teamText(game.teamB));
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
    if (busy || needNet() || (!canAdminGroup(getState(), gid) && notMine())) return;
    const ans = await askScore({
      title: `สกอร์${courtOf(game.court)}`, teamA: teamText(game.teamA), teamB: teamText(game.teamB),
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

  /** ฉากของคอร์ท (สร้างครั้งแรกที่ใช้) */
  function sceneOf(id) {
    if (!scenes.has(id)) scenes.set(id, { scene: createScene(() => draw()), game: undefined });
    return scenes.get(id);
  }

  /** เกมที่เพิ่งจบ/เพิ่งลงคอร์ทตั้งแต่การวาดครั้งก่อน: คอร์ท → ท่าที่ฉากควรเล่น */
  function newMoves(courts) {
    seenAt ??= performance.now();
    // ช่วงแรกหลังเปิดหน้าข้อมูลมาจากเครื่องก่อนแล้วตามด้วย server → ยังไม่ใช่เรื่องที่เพิ่งเกิด
    const live = performance.now() - seenAt > 1000 && !document.hidden;
    return new Map(courts.map(({ id, game }) => {
      const now = game?.id ?? null;
      const move = live ? courtMove(seen.get(id), now, games, myId, Date.now()) : null;
      seen.set(id, now);
      return [id, move];
    }));
  }

  /** ตีโต้ 1 แต้มเมื่อ: เปิดมาเจอเกมที่คอร์ทหลัก หรือเกมใหม่ลงคอร์ท (แตะสนามก็เล่น — อยู่ในฉากเอง) */
  function playNew(courts) {
    for (const [id, s] of scenes) if (!courts.some((c) => c.id === id)) { s.scene.stop(); s.game = undefined; }
    for (const { id, game } of courts) {
      const s = sceneOf(id);
      const now = game?.id ?? null;
      if (s.game === now) continue;
      const opened = s.game === undefined;
      s.game = now;
      if (now && (!opened || id === focus)) setTimeout(() => { if (s.game === now && !document.hidden) s.scene.rally(); }, 450);
    }
  }

  /** แตะแถวคอร์ท → สลับขึ้นไปดูใหญ่ */
  function pick(id) {
    picked = id;
    draw();
    el.querySelector('.mini')?.focus({ preventScroll: true });
    scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });
  }

  /** ภาพย่อหน้าแถวคอร์ท — ภาพยังไม่มา = พื้นเขียว */
  function thumb(name) {
    if (art.ready([name])) return h('span', { class: 'mini-pic', style: `background-image:url("${artUrl(name)}")` });
    if (!asked.has(name)) {
      asked.add(name);
      art.load([name]).then((ok) => { asked.delete(name); if (ok && el.isConnected) draw(); });
    }
    return h('span', { class: 'mini-pic' });
  }

  function draw() {
    if (session === undefined) return render(el, h('p', { class: 'muted center' }, 'กำลังโหลด…'));
    if (session === null) {
      return render(el, h('div', { class: 'card center' }, h('p', {}, 'ไม่พบรอบนี้'), h('a', { href: '#/', class: 'btn secondary' }, 'กลับหน้าแรก')));
    }
    const ready = gotEntries && gotGames;
    const q = buildQueue(entries.filter((e) => e.status !== 'cancelled'), games);
    const name = (id) => q.people.get(id)?.name || '(?)';
    const teamText = (ids) => ids.map(name).join(' + ');
    const stories = teller.now(session, games);
    const revengeBadge = (g) => {
      const text = revengeText(stories, g, name);
      return text ? h('p', { class: 'history-story' }, h('span', { class: 'pill small ok' }, [icon('flame'), text])) : null;
    };
    const isAdmin = canAdminGroup(getState(), gid);
    const isOpen = session.status === 'open';
    const me = entries.find((e) => e.id === myId);
    const teamsMode = session.queueMode === 'teams';
    const teams = teamsMode ? (session.teams || []) : [];
    const tq = teamsMode ? teamQueue(teams, q.people, games, freeCourts(session, games)) : null;

    // ---- สนาม ----
    const holdLine = (team, streak) => h('p', { class: 'ct-note' }, h('b', {}, teamText(team.players)), ` ชนะติด ${streak}/${MAX_STREAK}`);
    const playingByCourt = new Map(q.playing.map((g) => [g.court, g]));
    const sorted = [...(session.courts || [])].sort((a, b) => a.id - b.id);
    const shown = sorted.filter((c) => c.active || playingByCourt.has(c.id));
    const closed = sorted.filter((c) => !shown.includes(c)).map((c) => c.id);
    const focused = document.activeElement;   // ฉากเดิมถูกย้ายเข้าหน้าใหม่ โฟกัสในฉากจะหลุด → คืนให้หลังวาด
    const list = shown.map((c) => {
      const game = playingByCourt.get(c.id) ?? null;
      const hold = game ? null : tq?.holders.get(c.id) ?? null;
      return { id: c.id, game, hold, players: game ? [...game.teamA, ...game.teamB] : null, holder: hold?.team.players ?? null };
    });
    const { style, locks } = pairingOf(session);
    const pairing = { style, locks: liveLocks(locks, q.people) };
    const next = teamsMode ? null : suggestNextGame(q.available, games, pairing);
    const myTeamId = teamOf(teams, myId)?.id;
    const iAmNext = teamsMode ? Boolean(myTeamId) && tq.waiting[0]?.id === myTeamId
      : Boolean(next) && [...next.teamA, ...next.teamB].some((p) => p.id === myId);
    // ถึงคิวฉันลงคอร์ท = กลับมาที่คอร์ทของฉัน แม้กำลังดูคอร์ทอื่นอยู่
    const mineNow = q.playing.find((g) => myId && [...g.teamA, ...g.teamB].includes(myId))?.id ?? null;
    const called = Boolean(mineNow) && mineNow !== myGame;
    if (called || !list.some((c) => c.id === picked)) picked = null;
    myGame = mineNow;
    const moves = ready ? newMoves(list) : new Map();
    // เกมที่ดูอยู่เพิ่งจบ = ดูจนเดินออกหมดก่อนค่อยสลับคอร์ท
    const watched = scenes.get(focus)?.scene;
    const stay = !called && list.some((c) => c.id === focus && !c.game) && (watched?.leaving() || (moves.get(focus)?.act === 'leave' && watched?.canLeave()));
    focus = picked ?? (stay ? focus : focusCourt(list, myId, iAmNext));
    const big = wide.matches ? list : list.filter((c) => c.id === focus);
    const small = list.filter((c) => !big.includes(c) && (isOpen || c.game));

    const head = (id, right) => h('div', { class: 'ct-head' }, h('h2', {}, courtOf(id)), h('span', {}, right));
    const emptyText = (c) => (!isOpen ? 'รอบนี้ปิดแล้ว' : c.hold ? 'รอทีมคู่แข่ง' : 'รอแอดมินจัดคู่ถัดไป');
    const staleTag = (ms) => (isStaleGame(ms) ? h('span', { class: 'pill warn' }, [icon('clock'), 'ลืมจบเกม?']) : null);
    const courts = big.map((c) => {
      const { scene } = sceneOf(c.id);
      const g = c.game;
      if (!g) {
        scene.set({ court: courtOf(c.id), known: ready, game: null, move: moves.get(c.id), message: emptyText(c), flat: () => courtField({ message: emptyText(c) }) });
        return h('section', { class: 'ct', 'data-court': c.id }, head(c.id, scene.leaving() ? 'จบเกมแล้ว' : 'ว่าง'), scene.el,
          c.hold && isOpen ? holdLine(c.hold.team, c.hold.streak) : null);
      }
      const { near, far, flip } = sides(g, myId);
      scene.set({
        court: courtOf(c.id), known: ready, game: g.id, move: moves.get(c.id),
        people: [...near, ...far].map((id) => ({ name: name(id), me: id === myId, figure: gotMembers ? figureOf(members.get(id)) : null })),
        flat: () => courtField({ teamA: far, teamB: near, nameOf: name, myId }),
      });
      const ms = since(g.startedAt);
      const inGame = [...g.teamA, ...g.teamB].includes(myId);
      const hd = teamsMode ? playingHolder(g, teams, games) : null;
      return h('section', { class: `ct${inGame ? ' mine' : ''}`, 'data-court': c.id },
        head(c.id, formatElapsed(ms)), scene.el,
        storyLine(stories, g.teamA, g.teamB, name),
        isOpen ? guessBox({ guesses, game: g, me, court: courtOf(c.id), nameOf: name, onPick: (side) => saveGuess(sid, myId, g, side), flip }) : null,
        hd ? holdLine(hd.team, hd.streak) : null,
        liveScoreText(g) ? h('p', { class: 'ct-note' }, h('b', {}, liveScoreText(topFirst(g, flip)))) : null,
        isStaleGame(ms) ? h('p', { class: 'ct-note' }, staleTag(ms)) : null,
        isOpen && (isAdmin || inGame)
          ? h('button', { class: 'btn small line block', type: 'button', disabled: busy, 'aria-label': `${midScoreLabel(g)}${courtOf(c.id)}`, onclick: () => saveMidScore(g, teamText) }, midScoreLabel(g))
          : null,
        // คนในเกมจบเกมจากแถบส้มด้านล่าง — ตรงนี้ให้ admin จบแทนคอร์ทอื่น
        isAdmin && !inGame
          ? h('button', { class: 'btn small block', type: 'button', disabled: busy, 'aria-label': `จบเกม${courtOf(c.id)}`, onclick: () => finish(g, teamText) }, [icon('check'), 'จบเกม'])
          : null);
    });

    // ---- คอร์ทอื่นบนมือถือ: แตะเพื่อสลับขึ้นไปดูใหญ่ ----
    const mini = ({ id, game: g, hold }) => {
      const { near, far } = g ? sides(g, myId) : {};
      const ms = g ? since(g.startedAt) : 0;
      return h('button', { class: 'mini', type: 'button', onclick: () => pick(id) },
        thumb(g ? THUMBS.full : THUMBS.free),
        h('span', { class: 'grow' },
          h('span', { class: 'mini-head' }, h('b', {}, h('span', { class: 'sr-only' }, 'ดู'), courtOf(id)), h('span', {}, g ? formatElapsed(ms) : 'ว่าง')),
          g ? [h('b', {}, teamText(far)), h('small', {}, `พบ ${teamText(near)}`), staleTag(ms)] : h('b', {}, emptyText({ hold }))),
        icon('chevron'));
    };
    const minis = small.length ? h('div', { class: 'minis', 'data-flip': 's-minis' }, small.map(mini)) : null;

    // ---- คู่ถัดไป (คาดการณ์ — admin อาจสลับคน) ----
    function nextSection() {
      // คู่ที่เสนอไม่ใช่ 4 คนแรกของคิว → บอกเหตุผล (กันคนในคิวสงสัยว่าทำไมถูกข้าม)
      const first4 = new Set(q.available.slice(0, 4).map((p) => p.id));
      const skips = next && [...next.teamA, ...next.teamB].some((p) => !first4.has(p.id));
      const pair = (list) => h('div', {}, list.map((p) => h('div', {}, h('span', { class: p.id === myId ? 'me-name' : '' }, p.name))),
        isLocked(pairing.locks, list.map((p) => p.id)) ? h('div', { class: 'pill small ok lock-pill' }, [icon('lock'), 'ล็อกคู่']) : null);
      return h('section', { class: 'card', 'data-flip': 's-next' },
        h('div', { class: 'row between' }, h('h2', {}, 'คู่ถัดไป'), next ? h('span', { class: 'muted small' }, 'คาดการณ์ แอดมินอาจสลับคน') : null),
        next
          ? [h('div', { class: 'next-pair' }, pair(next.teamA), h('span', { class: 'muted small' }, 'พบ'), pair(next.teamB)),
              storyLine(stories, next.teamA.map((p) => p.id), next.teamB.map((p) => p.id), name),
              skips ? h('p', { class: 'muted small center', style: 'margin:4px 0 0' }, skipText(pairing)) : null]
          : h('p', { class: 'muted', style: 'margin:0' }, `รอคนเพิ่ม (ว่าง ${q.available.length} คน ต้องมี 4)`));
    }

    // ---- คิว ----
    const restingLine = q.resting.length
      ? h('p', { class: 'muted small', style: 'margin:10px 0 0' }, [icon('coffee'), `พัก: ${q.resting.map((p) => p.name).join(', ')}`]) : null;
    const queueRow = (id, i, mine, people, meta) => h('li', { class: `roster-row${mine ? ' me' : ''}`, 'data-flip': `q-${id}` },
      h('span', { class: 'idx' }, String(i + 1)), h('span', { class: 'grow team-people' }, people), h('span', { class: 'muted small q-meta' }, meta));
    const queueHelp = () => h('details', { class: 'queue-help', open: helpOpen, ontoggle: (e) => { helpOpen = e.target.open; } },
      h('summary', {}, 'ระบบจัดคู่ถัดไปยังไง'),
      h('ul', {}, queueRules(pairing, name).map((text) => h('li', {}, text))));
    const waiting = () => h('section', { class: 'card', 'data-flip': 's-queue' },
      h('h2', {}, `รอคิว ${q.available.length} คน`),
      q.available.length
        ? [h('ol', { class: 'list roster-list', id: 'queue-list' }, q.available.map((p, i) => queueRow(p.id, i, p.id === myId, personTag(p.name, members.get(p.id)),
            `${LEVELS[p.level] || '-'} · ${p.gamesPlayed} เกม · รอ ${formatElapsed(since(p.waitSince))}`))), levelLegend(), queueHelp()]
        : h('p', { class: 'muted', style: 'margin:0' }, 'ไม่มีคนรอ'),
      restingLine);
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
      h('div', { class: `band${courts.length ? ' hero courts' : ''}${big.some((c) => sceneOf(c.id).scene.real()) ? ' hero-on' : ''}` },
        h('div', { class: 'pair', style: `--cols:${Math.min(2, big.length)};--cols-land:${Math.min(4, big.length)}` }, courts),
        closed.length ? h('p', { class: 'ct-note' }, `ปิดอยู่: ${closed.map(courtOf).join(', ')}`) : null,
        isAdmin && isOpen ? h('a', { class: 'btn secondary block', href: `#/admin/s/${sid}/queue` }, 'จัดคิว') : null),
      h('div', { class: 'sheet' },
        // รอคิวอยู่ = อยากรู้คู่ถัดไปก่อนคอร์ทอื่น
        isOpen && !teamsMode && !mineNow ? [nextSection(), minis] : [minis, isOpen && !teamsMode ? nextSection() : null],
        !isOpen ? null : teamsMode ? teamWaiting() : waiting(),
        guessBoard(guesses, games, new Map(entries.map((e) => [e.id, e.name])), myId),
        h('div', { 'data-flip': 's-shuttle' }, shuttleCard(session)),
        awakeSwitch(),
        isOpen ? h('a', { class: 'btn secondary board-open', href: `#/s/${encodeURIComponent(sid)}/board` }, 'เปิดจอข้างสนาม') : null,
        gameHistory(games, name, courtOf, { myId, onAdd: isOpen ? (g) => addLateScore(g, teamText) : null, badgeOf: revengeBadge, open: historyOpen, onToggle: (v) => { historyOpen = v; } })),
      barEl,
    );
    if (focused?.classList.contains('scene-hit') && el.contains(focused)) focused.focus({ preventScroll: true });
    big.forEach((c) => sceneOf(c.id).scene.fit());
    if (isOpen && (mineNow || isAdmin)) loadEndPic();
    if (ready) playNew(big);
    motion.after(pos, ready ? new Map(shown.map((c) => [c.id, playingByCourt.get(c.id)?.id ?? null])) : null);
    barMotion(el, bar, ready);
    call(games, myId, name, courtOf, ready);
  }
  draw();

  return afterSignIn(() => {
    const onError = (err) => toast('โหลดข้อมูลไม่สำเร็จ: ' + errorText(err), 'error');
    const stops = [
      watchSession(sid, (s) => {
        session = s;
        syncWake();
        if (s) {
          teller.load(groupIdOf(s));
          gid = groupIdOf(s); myId = getMyMemberId(gid); setCurrentGroup(gid);
          stopMembers ??= watchMembers(gid, (list) => { members = new Map(list.map((m) => [m.id, m])); gotMembers = true; draw(); },
            (err) => { console.warn('โหลดรูปโปรไฟล์ไม่สำเร็จ:', err); gotMembers = true; draw(); });
        }
        draw();
      }, onError),
      watchEntries(sid, (list) => { entries = list; gotEntries = true; draw(); }, onError),
      watchGames(sid, (list) => { games = list; gotGames = true; draw(); }, onError),
      watchGuesses(sid, (list) => { guesses = list; draw(); }),
    ];
    const timer = setInterval(draw, 30000); // อัปเดตเวลา
    const stopState = subscribe(() => draw()); // สิทธิ์ admin มาทีหลังได้
    // จอปิด → หยุดตีโต้; กลับมาเปิดจอ → เล่นสิ่งที่เปลี่ยนไประหว่างนั้น
    const onShow = () => { if (document.hidden) scenes.forEach((s) => s.scene.stop()); else draw(); };
    document.addEventListener('visibilitychange', onShow);
    const onWide = () => draw();   // หมุนจอ
    wide.addEventListener('change', onWide);
    return () => { document.removeEventListener('visibilitychange', onShow); wide.removeEventListener('change', onWide); scenes.forEach((s) => s.scene.end()); stops.forEach((s) => s()); stopMembers?.(); wake.stop(); clearInterval(timer); stopState(); };
  });
}
