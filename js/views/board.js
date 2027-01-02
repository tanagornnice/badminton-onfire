// จอข้างสนาม (#/s/:sid/board) — iPad แนวนอนข้างคอร์ท อ่านได้จากไกล ๆ, ดูอย่างเดียว
// ทุกคอร์ทเป็นสนามจริง (js/court-scene.js); ภาพมาไม่ครบ = สนามเส้น ข้อมูลเท่ากัน
// พอดีจอเดียวเสมอ: ขนาดตัวหนังสืออิงขนาดช่องของคอร์ท (container units ใน app.css)
import { errorText } from '../error-text.js';
import { afterSignIn, setCurrentGroup } from '../state.js';
import { groupIdOf } from '../groups.js';
import { h, render, toast } from '../dom.js';
import { watchSession, watchEntries, watchGames, watchGuesses, watchMembers } from '../data.js';
import { buildQueue, freeCourts } from '../queue-state.js';
import { suggestNextGame, pairingOf } from '../pairing.js';
import { teamQueue } from '../team-queue.js';
import { toMillis, formatElapsed } from '../roster.js';
import { courtLabel } from '../courts.js';
import { boardCourts, boardCols, resultOf, setsOf, nextRally } from '../board.js';
import { createScene } from '../court-scene.js';
import { courtMove } from '../court-math.js';
import { figureOf } from '../figure.js';
import { art, artUrl } from '../art.js';
import { calm, createQueueMotion } from '../motion.js';
import { createWake } from '../wake.js';
import { icon } from '../icons.js';
import { courtField } from './court.js';
import { storyTeller, storyLine, revengeText } from './story.js';
import { splitLine } from './guess.js';

const REDRAW_MS = 30_000;   // อัปเดตเวลาที่เล่น
const RALLY_EVERY = 20_000;   // ระหว่างเกม: ตีโต้ให้ดู 1 แต้มทุกเท่านี้ สลับทีละคอร์ท
const SETTLE_MS = 1000;      // ช่วงแรกหลังเปิดหน้าข้อมูลมาจากเครื่องก่อนแล้วตามด้วย server → ยังไม่ใช่เรื่องที่เพิ่งเกิด

export function boardView(outlet, { sid }) {
  let session;
  let entries = [];
  let games = [];
  let guesses = null;
  let gotEntries = false;
  let gotGames = false;
  let timer = null;
  let members = null;          // null = ยังไม่รู้ว่าใครเลือกตัวไหน; โหลดไม่สำเร็จ = ตัวมาตรฐาน
  let stopMembers = null;
  let readyAt = null;          // ข้อมูลครบครั้งแรกเมื่อไร
  let lastRally = null;        // คอร์ทที่เพิ่งตีโต้ให้ดู
  let call = null;             // เสียงเรียก (js/views/call-ui.js) — โหลดเมื่อเปิดจอนี้เท่านั้น
  let gone = false;
  const scenes = new Map();    // คอร์ท → ฉากเดิมข้ามการวาดใหม่
  const seen = new Map();      // คอร์ท → id เกมที่เห็นครั้งก่อน
  const rallied = new Map();   // คอร์ท → id เกมที่ตีโต้เปิดเกมไปแล้ว
  const under = new Map();     // คอร์ท → ที่ใต้สนามตอนเล่น (px) จองไว้ตอนจบเกม สนามจะได้ไม่ขยับ
  const el = h('div', { class: 'board' });
  const motion = createQueueMotion(el);
  const wake = createWake();
  const teller = storyTeller(() => draw());
  const queueHref = `#/s/${encodeURIComponent(sid)}/queue`;
  const closeBtn = () => h('a', { class: 'btn small secondary board-close', href: queueHref, 'aria-label': 'ออกจากจอข้างสนาม' }, 'ออก');
  const message = (text) => {
    if (session !== undefined) call?.look(null);
    render(el, h('p', { class: 'board-msg' }, text), h('div', { class: 'board-foot' }, h('div', { class: 'grow' }), closeBtn()));
  };
  render(outlet, el);
  import('./call-ui.js').then(({ createCallUi }) => {
    if (gone) return;
    call = createCallUi({ root: el, gid: () => groupIdOf(session), redraw: () => draw() });
    draw();
  }).catch((err) => console.warn('โหลดเสียงเรียกไม่สำเร็จ:', err));

  function sceneOf(id) {
    if (!scenes.has(id)) scenes.set(id, createScene(() => draw(), { cover: true }));
    return scenes.get(id);
  }

  /** สกอร์บนหัวคอร์ท: น้ำเงิน = ฝั่งไกล (ทีม A), ขาว = ฝั่งใกล้ (ทีม B) */
  function scorePill(game) {
    const sets = setsOf(game);
    if (!sets.length) return null;
    const num = (mine, other) => h('span', { class: mine > other ? 'win' : '' }, String(mine));
    return h('div', { class: 'bsc', role: 'img', 'aria-label': `สกอร์ ${sets.map((s) => s.join('–')).join(', ')}` },
      h('i', { class: 'far' }), sets.map(([a, b]) => h('b', {}, num(a, b), '–', num(b, a))), h('i', { class: 'near' }));
  }

  function resultPanel(game, name, stories) {
    const r = resultOf(game);
    const revenge = revengeText(stories, game, name);
    return h('div', { class: 'bres', style: art.ready(['low']) ? `background-image:url("${artUrl('low')}")` : null },
      h('p', { class: 'res-title' }, r.title),
      h('p', { class: 'res-who' }, r.ids.flatMap((team, i) => [i ? h('span', { class: 'res-vs' }, 'กับ') : null, h('span', {}, team.map(name).join(' + '))])),
      r.score ? h('p', { class: 'res-score' }, r.score.split(', ').flatMap((s) => [h('span', {}, s), ' '])) : null,
      revenge ? h('p', { class: 'res-revenge' }, [icon('flame'), revenge]) : null);
  }

  function courtBox({ id, kind, game }, name, stories, holder) {
    const court = courtLabel(session, id);
    const box = (right, score, ...body) => h('section', { class: `bct ${kind}`, 'data-court': id }, ...body,
      h('div', { class: 'ct-head' }, h('h2', {}, kind === 'play' && call ? call.courtName(game, court) : court), score, h('span', {}, right)));
    const known = gotEntries && gotGames;
    const now = kind === 'play' ? game.id : null;
    let move = null;
    if (known) {
      readyAt ??= performance.now();
      if (performance.now() - readyAt > SETTLE_MS && !document.hidden) move = courtMove(seen.get(id), now, games, null, Date.now());
      seen.set(id, now);
    }
    const scene = sceneOf(id);

    if (kind !== 'play') {
      const text = holder ? `${holder.players.map(name).join(' + ')} รอทีมคู่แข่ง` : 'รอคู่ถัดไป';
      scene.set({ court, known, game: null, move, message: text, flat: () => courtField({ message: text }) });
      const spare = h('div', { style: `flex:none; height:${under.get(id) ?? 0}px` });
      if (scene.leaving()) return box('จบเกม', null, scene.el, spare);
      if (kind === 'free') { under.delete(id); return box('ว่าง', null, scene.el); }
      return box('จบเกม', null, resultPanel(game, name, stories), spare);
    }
    const { teamA, teamB } = game;
    scene.set({
      court, known, game: game.id, move,
      people: [...teamB, ...teamA].map((pid) => ({ id: pid, name: name(pid), me: false, figure: members ? figureOf(members.get(pid)) : null })),
      flat: () => courtField({ teamA, teamB, nameOf: name }),
    });
    return box(formatElapsed(Date.now() - toMillis(game.startedAt)), scorePill(game), scene.el,
      storyLine(stories, teamA, teamB, name), splitLine(guesses, game, 'board-guess'));
  }

  /** ตีโต้ 1 แต้มเมื่อเกมใหม่ลงคอร์ท (ฉากกำลังเดินเข้า = ตีเองเมื่อถึงที่) */
  function playNew(courts) {
    for (const [id, scene] of scenes) if (!courts.some((c) => c.id === id)) { scene.stop(); rallied.delete(id); }
    for (const { id, kind, game } of courts) {
      const now = kind === 'play' ? game.id : null;
      if (rallied.get(id) === now || (now && !members)) continue;
      rallied.set(id, now);
      if (now) sceneOf(id).rally();
    }
  }

  const beat = setInterval(() => {
    if (document.hidden || calm()) return;
    lastRally = nextRally([...rallied].filter(([, game]) => game).map(([id]) => id).sort((a, b) => a - b), lastRally);
    if (lastRally !== null) sceneOf(lastRally).rally();
  }, RALLY_EVERY);

  /** รายชื่อคนรอเท่าที่พอในบรรทัด แล้วต่อด้วย "และอีก n คน" (เรียกหลังวางบนหน้าแล้ว) */
  function fitLine(line, items, unit) {
    for (let n = items.length; n >= 0; n--) {
      const more = items.length - n;
      line.textContent = [items.slice(0, n).join(' · '), more ? `${n ? 'และอีก' : 'รอ'} ${more} ${unit}` : ''].filter(Boolean).join(' ');
      if (line.scrollWidth <= line.clientWidth) return;
    }
  }

  function draw() {
    clearTimeout(timer);
    if (session === undefined) return message('กำลังโหลด…');
    if (session === null) return message('ไม่พบรอบนี้');
    if (session.status !== 'open') return message('รอบนี้ปิดแล้ว ขอบคุณทุกคนที่มาตี');
    if (gotEntries && gotGames) call?.look({ session, entries, games, members: members && [...members.values()] });
    const q = buildQueue(entries.filter((e) => e.status !== 'cancelled'), games);
    const name = (id) => q.people.get(id)?.name || '(?)';
    const stories = teller.now(session, games);
    const { courts, next: expire } = boardCourts(session, games, Date.now());

    const team = (ids) => h('span', {}, ids.map((id, i) => [i ? ' + ' : '', h('span', { 'data-who': id }, name(id))]));
    let label = 'คู่ถัดไป', first, rest, unit = 'คน', holders = null;   // holders = ทีมที่ชนะและครองคอร์ทอยู่
    if (session.queueMode === 'teams') {
      const tq = teamQueue(session.teams || [], q.people, games, freeCourts(session, games));
      holders = tq.holders;
      const teams = tq.waiting.map((t) => t.players.map(name).join(' + '));
      [label, first, rest, unit] = ['ทีมถัดไป', teams.length ? team(tq.waiting[0].players) : 'ไม่มีทีมรอ', teams.slice(1), 'ทีม'];
    } else {
      const next = suggestNextGame(q.available, games, pairingOf(session));
      const ids = new Set(next ? [...next.teamA, ...next.teamB].map((p) => p.id) : []);
      const side = (list) => team(list.map((p) => p.id));
      first = next ? [side(next.teamA), h('span', { class: 'next-vs' }, 'พบ'), side(next.teamB)] : `รอคนเพิ่ม (ว่าง ${q.available.length} คน ต้องมี 4)`;
      rest = q.available.filter((p) => !ids.has(p.id)).map((p) => p.name);
    }
    const restLine = rest.length ? h('p', { class: 'board-rest' }) : null;

    const cols = boardCols(courts.length);
    const pos = motion.before();
    render(el,
      h('h1', { class: 'sr-only' }, 'จอข้างสนาม'),
      courts.length
        ? h('div', { class: 'board-courts', style: `--cols:${cols}; --rows:${Math.ceil(courts.length / cols)}` }, courts.map((c) => courtBox(c, name, stories, holders?.get(c.id)?.team)))
        : h('p', { class: 'board-msg' }, 'ยังไม่เปิดคอร์ท'),
      h('div', { class: 'board-foot' },
        h('div', { class: 'grow' },
          h('p', { class: 'board-next', 'data-next': true }, h('span', { class: 'board-label', 'data-next-label': label }, label), first),
          restLine ? h('div', { class: 'board-wait' }, h('span', { class: 'board-label' }, 'รอต่อ'), restLine) : null),
        call?.button('line'), closeBtn()));
    call?.paint();
    if (restLine) fitLine(restLine, rest, unit);
    for (const { id, kind } of courts) {
      const scene = sceneOf(id);
      scene.fit();
      if (kind === 'play') under.set(id, scene.el.parentElement.clientHeight - scene.el.offsetHeight);
    }
    playNew(courts);
    motion.after(pos, gotEntries && gotGames ? new Map(courts.map((c) => [c.id, c.kind === 'play' ? c.game.id : null])) : null);
    timer = setTimeout(draw, Math.min(expire ?? REDRAW_MS, REDRAW_MS));
  }
  draw();
  art.load(['low']).then((ok) => { if (ok && el.isConnected) draw(); });   // ฉากหลังของผล — ไม่มาก็พื้นเข้ม

  const stop = afterSignIn(() => {
    const onError = (err) => toast('โหลดข้อมูลไม่สำเร็จ: ' + errorText(err), 'error');
    const stops = [
      watchSession(sid, (s) => {
        session = s;
        wake.want(s?.status === 'open');
        if (s) {
          const gid = groupIdOf(s);
          setCurrentGroup(gid);
          teller.load(gid);
          stopMembers ??= watchMembers(gid, (list) => { members = new Map(list.map((m) => [m.id, m])); draw(); },
            (err) => { console.warn('โหลดตัวในสนามไม่สำเร็จ:', err); members ??= new Map(); draw(); });
        }
        draw();
      }, onError),
      watchEntries(sid, (list) => { entries = list; gotEntries = true; draw(); }, onError),
      watchGames(sid, (list) => { games = list; gotGames = true; draw(); }, onError),
      watchGuesses(sid, (list) => { guesses = list; draw(); }),
    ];
    return () => { stops.forEach((s) => s()); stopMembers?.(); };
  });
  const redraw = () => { if (!document.hidden) draw(); };
  window.addEventListener('resize', redraw);
  document.addEventListener('visibilitychange', redraw);
  document.fonts?.ready.then(() => { if (el.isConnected) draw(); });   // ฟอนต์มาทีหลัง → วัดความกว้างใหม่
  return () => {
    gone = true;
    stop?.();
    call?.close();
    clearTimeout(timer);
    clearInterval(beat);
    scenes.forEach((s) => s.end());
    window.removeEventListener('resize', redraw);
    document.removeEventListener('visibilitychange', redraw);
    wake.stop();
  };
}
