// จอข้างสนาม (#/s/:sid/board) — iPad แนวนอนข้างคอร์ท อ่านได้จากไกล ๆ, ดูอย่างเดียว
// พอดีจอเดียวเสมอ: ขนาดตัวหนังสืออิงขนาดช่องของคอร์ท (container units ใน app.css)
import { errorText } from '../error-text.js';
import { afterSignIn, setCurrentGroup } from '../state.js';
import { groupIdOf } from '../groups.js';
import { h, render, toast } from '../dom.js';
import { watchSession, watchEntries, watchGames, watchGuesses } from '../data.js';
import { buildQueue, freeCourts } from '../queue-state.js';
import { suggestNextGame } from '../pairing.js';
import { teamQueue } from '../team-queue.js';
import { toMillis, formatElapsed } from '../roster.js';
import { isValidScore, hasSet2 } from '../stats.js';
import { boardCourts, boardCols, resultOf } from '../board.js';
import { createQueueMotion } from '../motion.js';
import { createWake } from '../wake.js';
import { icon } from '../icons.js';
import { courtField } from './court.js';
import { storyTeller, storyLine, revengeText } from './story.js';
import { splitLine } from './guess.js';

const REDRAW_MS = 30_000;   // อัปเดตเวลาที่เล่น

export function boardView(outlet, { sid }) {
  let session;
  let entries = [];
  let games = [];
  let guesses = null;
  let gotEntries = false;
  let gotGames = false;
  let timer = null;
  const el = h('div', { class: 'board' });
  const motion = createQueueMotion(el);
  const wake = createWake();
  const teller = storyTeller(() => draw());
  const queueHref = `#/s/${encodeURIComponent(sid)}/queue`;
  const closeBtn = () => h('a', { class: 'btn small secondary board-close', href: queueHref, 'aria-label': 'ปิดจอข้างสนาม' }, 'ปิด');
  const message = (text) => render(el, h('p', { class: 'board-msg' }, text), h('div', { class: 'board-foot' }, h('div', { class: 'grow' }), closeBtn()));
  render(outlet, el);

  function courtBox({ id, kind, game }, name, stories, holder) {
    const box = (right, ...body) => h('section', { class: `bct ${kind}`, 'data-court': id },
      h('div', { class: 'ct-head' }, h('h2', {}, `คอร์ท ${id}`), h('span', {}, right)), ...body);
    if (kind === 'free') return box('ว่าง', courtField({ message: holder ? `${holder.players.map(name).join(' + ')} รอทีมคู่แข่ง` : 'รอคู่ถัดไป' }));
    if (kind === 'result') {
      const r = resultOf(game);
      const revenge = revengeText(stories, game, name);
      return box('จบเกม', h('div', { class: 'court-field result' },
        h('p', { class: 'res-who' }, r.ids.flatMap((team, i) => [i ? h('span', { class: 'res-vs' }, 'กับ') : null, h('span', {}, team.map(name).join(' + '))])),
        h('p', { class: 'res-title' }, r.title),
        r.score ? h('p', { class: 'res-score' }, r.score.split(', ').flatMap((s) => [h('span', {}, s), ' '])) : null,
        revenge ? h('p', { class: 'res-revenge' }, [icon('flame'), revenge]) : null));
    }
    const field = courtField({ teamA: game.teamA, teamB: game.teamB, nameOf: name });
    if (isValidScore(game)) {
      const sets = [[game.scoreA, game.scoreB], ...(hasSet2(game) ? [[game.scoreA2, game.scoreB2]] : [])];
      const side = (i) => h('div', { class: 'bscore-row' }, sets.map((s) => h('span', { class: s[i] > s[1 - i] ? 'win' : '' }, String(s[i]))));
      field.append(h('div', { class: 'bscore' }, side(0), side(1)));
      field.setAttribute('aria-label', `${field.getAttribute('aria-label')} สกอร์ ${sets.map((s) => s.join('–')).join(', ')}`);
    }
    return box(formatElapsed(Date.now() - toMillis(game.startedAt)), field, storyLine(stories, game.teamA, game.teamB, name), splitLine(guesses, game, 'board-guess'));
  }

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
    const q = buildQueue(entries.filter((e) => e.status !== 'cancelled'), games);
    const name = (id) => q.people.get(id)?.name || '(?)';
    const stories = teller.now(session, games);
    const { courts, next: expire } = boardCourts(session, games, Date.now());

    let label = 'คู่ถัดไป', first, rest, unit = 'คน', holders = null;   // holders = ทีมที่ชนะและครองคอร์ทอยู่
    if (session.queueMode === 'teams') {
      const tq = teamQueue(session.teams || [], q.people, games, freeCourts(session, games));
      holders = tq.holders;
      const teams = tq.waiting.map((t) => t.players.map(name).join(' + '));
      [label, first, rest, unit] = ['ทีมถัดไป', teams[0] ?? 'ไม่มีทีมรอ', teams.slice(1), 'ทีม'];
    } else {
      const next = suggestNextGame(q.available, games);
      const ids = new Set(next ? [...next.teamA, ...next.teamB].map((p) => p.id) : []);
      const team = (list) => h('span', {}, list.map((p) => p.name).join(' + '));
      first = next ? [team(next.teamA), h('span', { class: 'next-vs' }, 'พบ'), team(next.teamB)] : `รอคนเพิ่ม (ว่าง ${q.available.length} คน ต้องมี 4)`;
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
          h('p', { class: 'board-next' }, h('span', { class: 'board-label' }, label), first),
          restLine ? h('div', { class: 'board-wait' }, h('span', { class: 'board-label' }, 'รอต่อ'), restLine) : null),
        closeBtn()));
    if (restLine) fitLine(restLine, rest, unit);
    motion.after(pos, gotEntries && gotGames ? new Map(courts.map((c) => [c.id, c.kind === 'play' ? c.game.id : null])) : null);
    timer = setTimeout(draw, Math.min(expire ?? REDRAW_MS, REDRAW_MS));
  }
  draw();

  const stop = afterSignIn(() => {
    const onError = (err) => toast('โหลดข้อมูลไม่สำเร็จ: ' + errorText(err), 'error');
    const stops = [
      watchSession(sid, (s) => {
        session = s;
        wake.want(s?.status === 'open');
        if (s) { setCurrentGroup(groupIdOf(s)); teller.load(groupIdOf(s)); }
        draw();
      }, onError),
      watchEntries(sid, (list) => { entries = list; gotEntries = true; draw(); }, onError),
      watchGames(sid, (list) => { games = list; gotGames = true; draw(); }, onError),
      watchGuesses(sid, (list) => { guesses = list; draw(); }),
    ];
    return () => stops.forEach((s) => s());
  });
  const redraw = () => { if (!document.hidden) draw(); };
  window.addEventListener('resize', redraw);
  document.addEventListener('visibilitychange', redraw);
  document.fonts?.ready.then(() => { if (el.isConnected) draw(); });   // ฟอนต์มาทีหลัง → วัดความกว้างใหม่
  return () => {
    stop?.();
    clearTimeout(timer);
    window.removeEventListener('resize', redraw);
    document.removeEventListener('visibilitychange', redraw);
    wake.stop();
  };
}
