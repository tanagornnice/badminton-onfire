// admin: จัดคิวหน้างาน (#/admin/s/:sid/queue)
// คอร์ท (เปิด/ปิด, เกมที่กำลังเล่น, จบ/ยกเลิกเกม) → คู่ที่ระบบเสนอ (ยืนยัน / สลับคน / เสนอใหม่)
// → คนรอคิว → check-in / พัก / กลับ แทนสมาชิก (รวมคนใน waitlist — Q3)
import { db, doc, updateDoc } from '../firebase.js';
import { getState, setCurrentGroup } from '../state.js';
import { groupIdOf } from '../groups.js';
import { h, render, toast, attempt } from '../dom.js';
import { watchSession, watchEntries, watchGames } from '../data.js';
import { buildQueue, freeCourts, pairHistory } from '../queue-state.js';
import { rankGames, scoreSplit } from '../pairing.js';
import { createGame, endGame, cancelGame, setScore, gameErrorMessage } from '../games.js';
import { checkIn, rest, resume, leave } from '../onsite.js';
import { splitRoster, toMillis } from '../roster.js';
import { LEVELS } from '../validate.js';
import { sessionSummary } from './roster.js';
import { askScore, gameHistory } from './score.js';
import { courtDiagram } from './court.js';
import { icon } from '../icons.js';

/** "12 นาที" จากเวลาเริ่ม */
function elapsed(t) {
  const ms = Date.now() - toMillis(t);
  if (!Number.isFinite(ms) || ms < 0) return '0 นาที';
  return `${Math.floor(ms / 60000)} นาที`;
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
  render(outlet, h('p', {}, h('a', { href: `#/admin/s/${sid}` }, '‹ จัดการรอบ')), el);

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

  function nameOf(q, id) {
    const p = q.people.get(id);
    return p ? p.name : '(ไม่พบ)';
  }
  const team = (q, ids) => ids.map((id) => nameOf(q, id)).join(' + ');

  function playingCard(q, game) {
    return h('div', { class: 'card court-card stack' },
      h('div', { class: 'row between' },
        h('strong', {}, `คอร์ท ${game.court}`),
        h('span', { class: 'pill ok' }, [icon('clock'), `กำลังเล่น · ${elapsed(game.startedAt)}`])),
      courtDiagram({ teamA: game.teamA, teamB: game.teamB, nameOf: (id) => nameOf(q, id) }),
      h('div', { class: 'row' },
        btn([icon('check'), 'จบเกม'], async () => {
          const ans = await askScore({
            title: `จบเกมคอร์ท ${game.court}`, teamA: team(q, game.teamA), teamB: team(q, game.teamB), okLabel: [icon('check'), 'จบเกม'],
          });
          if (ans) run(() => endGame(sid, game, getState().user.uid, ans.score), `จบเกมคอร์ท ${game.court}`);
        }, 'btn'),
        btn('ยกเลิกเกม', () => confirm('ยกเลิกเกมนี้? (ไม่นับเป็นเกมที่เล่น — ทั้ง 4 คนกลับเข้าคิวที่เดิม)')
          && run(() => cancelGame(sid, game), 'ยกเลิกเกมแล้ว'), 'btn small danger')),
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
      h('div', { class: 'teams' },
        h('div', { class: 'stack' }, swapSelect(q, sug, 'teamA', 0), swapSelect(q, sug, 'teamA', 1)),
        h('div', { class: 'vs' }, 'vs'),
        h('div', { class: 'stack' }, swapSelect(q, sug, 'teamB', 0), swapSelect(q, sug, 'teamB', 1))),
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

  function courtsSection(q) {
    const free = freeCourts(session, games);
    const playingByCourt = new Map(q.playing.map((g) => [g.court, g]));
    const cards = [];
    let suggested = false;
    for (const c of [...session.courts].sort((a, b) => a.id - b.id)) {
      const game = playingByCourt.get(c.id);
      if (game) cards.push(playingCard(q, game));
      else if (!c.active) {
        cards.push(h('div', { class: 'card row between' },
          h('span', { class: 'muted' }, `คอร์ท ${c.id} — ปิดอยู่`), btn(`เปิดคอร์ท ${c.id}`, () => toggleCourt(c.id, true))));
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
  function peopleSection(q) {
    const { confirmed } = splitRoster(entries, session.capacity);
    const confirmedIds = new Set(confirmed.map((e) => e.id));
    const tag = (p) => `${LEVELS[p.level] || '-'} · ${p.gamesPlayed} เกม${p.gameOffset ? ` (+${p.gameOffset} มาสาย)` : ''}`;
    const row = (p, ...actions) => h('li', { class: 'roster-row' },
      h('span', { class: 'grow' }, h('span', { class: 'name' }, p.name), ' ', h('span', { class: 'muted small' }, tag(p))),
      ...actions);

    const waiting = q.available.map((p, i) => row(p,
      h('span', { class: 'pill small ok' }, `#${i + 1}`),
      btn('พัก', () => run(() => rest(sid, p), `${p.name} พัก`)),
      btn('กลับ', () => confirm(`${p.name} กลับบ้านแล้ว?`) && run(() => leave(sid, p), `${p.name} กลับแล้ว`))));
    const resting = q.resting.map((p) => row(p,
      btn('▶ เข้าคิว', () => run(() => resume(sid, p), `${p.name} เข้าคิว`)),
      btn('กลับ', () => confirm(`${p.name} กลับบ้านแล้ว?`) && run(() => leave(sid, p), `${p.name} กลับแล้ว`))));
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
    });
    if (ans) run(() => setScore(sid, game.id, ans.score), ans.score ? 'บันทึกสกอร์แล้ว' : 'ลบสกอร์แล้ว');
  }

  // ---------- วาด ----------
  function draw() {
    if (session === undefined) return render(el, h('p', { class: 'muted' }, 'กำลังโหลด…'));
    if (session === null) return render(el, h('p', { class: 'error' }, 'ไม่พบรอบนี้'));
    const q = buildQueue(entries.filter((e) => e.status !== 'cancelled'), games);
    const done = games.filter((g) => g.status === 'done').length;
    render(el,
      h('h1', {}, 'จัดคิว'),
      h('p', { class: 'muted', style: 'margin-top:-6px' }, `${sessionSummary(session)} · จบไปแล้ว ${done} เกม`),
      session.status !== 'open' ? h('p', { class: 'error' }, 'รอบนี้ปิดแล้ว — จัดเกมไม่ได้') : null,
      h('div', { class: 'row', style: 'margin-bottom:4px' },
        h('a', { class: 'btn small secondary', href: `#/s/${sid}/queue` }, 'หน้าคิวสด (สมาชิก)')),
      courtsSection(q),
      gameHistory(games, (id) => nameOf(q, id), { onEdit: (g) => editScore(q, g), open: historyOpen, onToggle: (v) => { historyOpen = v; } }),
      peopleSection(q),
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
