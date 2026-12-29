// หน้าสถิติ (phase 2 ข้อ 2) — สมาชิกทุกคนเห็น (Q6)
//   #/g/:gid/stats     = เดือนนี้ของก๊วน (ค่าเริ่มต้น — อ่านน้อย)
//   #/g/:gid/stats/all = ซีซัน (เลือกซีซันเก่า/ทุกซีซันได้) — ก๊วนที่ไม่ตั้งซีซัน = ทั้งหมดของก๊วน
//   รอบที่ปิดแล้วใช้รายการเกมย่อที่ตัวรอบ (tallyGames); ไม่มี = อ่าน games ของรอบนั้น
//   #/s/:sid/stats     = รอบนี้ (realtime, รวมแขก)
//   (#/stats, #/stats/all เดิม → พาไปก๊วนปัจจุบัน — ดู app.js)
// สถิติรวม (เดือนนี้/ทั้งหมด) ไม่รวมแขก (Q5) และอ่านแบบครั้งเดียว (getDocs) ไม่ฟัง realtime เพื่อประหยัด read
import { errorText } from '../error-text.js';
import { db, collection, getDocs } from '../firebase.js';
import { afterSignIn, getState, setCurrentGroup, subscribe } from '../state.js';
import { groupIdOf, inGroup } from '../groups.js';
import { h, render, toast } from '../dom.js';
import { watchSession, watchEntries, watchGames, watchMembers } from '../data.js';
import { playerStats, statsRows, rankLead, sessionsInRange, shuttleUsageLine, fmtDiff, WIN_POINTS, DRAW_POINTS } from '../stats.js';
import { partnerStats, partnersOf, bestPairs, MIN_PAIR_GAMES } from '../partners.js';
import { seasonsOf, seasonPeriods, currentSeason, periodText } from '../seasons.js';
import { thaiDateYear } from '../line-text.js';
import { getMyMemberId } from '../me.js';
import { closedRounds } from '../my-stats.js';
import { tallyGames } from '../tally.js';
import { achievementsOf, featuredBadge } from '../achievements.js';
import { badgeImg } from './badges.js';
import { profileHref } from './avatar.js';
import { icon } from '../icons.js';
import { createNightCard } from './night-card.js';
import { hero, podiumPeople } from './hero.js';
import { podium } from '../figure.js';

const todayBangkok = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());

const groupSeasons = (gid) => seasonsOf(getState().groups?.find((g) => g.id === gid));

/** แท็บแบบปุ่มแบ่งส่วน (segmented) — ลิงก์ธรรมดา, แท็บปัจจุบันมี aria-current */
function tabs(active, { sid = null, gid }) {
  const tab = (key, label, href) => h('a', {
    class: `seg-item${key === active ? ' on' : ''}`, href, 'aria-current': key === active ? 'page' : null,
  }, label);
  return h('nav', { class: 'seg', 'aria-label': 'ช่วงเวลาของสถิติ' },
    sid ? tab('session', 'รอบนี้', `#/s/${sid}/stats`) : null,
    tab('month', 'เดือนนี้', `#/g/${gid}/stats`),
    tab('all', currentSeason(groupSeasons(gid), todayBangkok()) ? 'ซีซัน' : 'ทั้งหมด', `#/g/${gid}/stats/all`));
}

/** รายละเอียดที่ไม่อยู่ในตาราง: เกม / %ชนะ / เกมไม่มีผล */
const detail = (r) => [
  `เล่น ${r.games} เกม`,
  r.scored ? `ชนะ ${r.winRate}%` : null,
  r.games > r.scored ? `ไม่รู้ผล ${r.games - r.scored}` : null,
].filter(Boolean).join(' · ');

/** คู่หูของคนในแถว (เดือนนี้/ทั้งหมดเท่านั้น) */
export function partnerLines({ best, most, rival }) {
  const line = (label, name, text) => [h('dt', {}, label), h('dd', {}, h('strong', {}, name), ` · ${text}`)];
  if (!best && !most && !rival) return null;
  return h('dl', { class: 'partners' },
    best ? line('คู่ที่เข้าขา', best.name, `ชนะ ${best.wins} จาก ${best.scored} เกม`) : null,
    most ? line('คู่บ่อยสุด', most.name, `${most.games} เกม`) : null,
    rival ? line('คู่ปรับ', rival.name, `แพ้ ${rival.losses} จาก ${rival.scored} เกม`) : null);
}

/** การ์ดคู่เข้าขาของก๊วน 3 อันดับ */
const pairsCard = (pairs) => h('section', { class: 'best-pairs' },
  h('h2', {}, 'คู่เข้าขาของก๊วน'),
  h('ol', { class: 'list' }, pairs.map((p, i) => h('li', { class: 'row' },
    h('span', { class: 'srank muted' }, String(i + 1)),
    h('span', { class: 'grow' }, h('strong', {}, p.names.join(' + ')), h('span', { class: 'muted small pair-sub' }, `ชนะ ${p.wins} จาก ${p.scored} เกม`)),
    h('strong', {}, `${Math.round((p.wins / p.scored) * 100)}%`)))),
  h('p', { class: 'legend' }, `นับคู่ที่เล่นด้วยกันอย่างน้อย ${MIN_PAIR_GAMES} เกม และชนะอย่างน้อยครึ่งหนึ่ง`));

/** รายชื่อ + แถบแต้ม (เทียบกับคนแต้มสูงสุด) — แตะแถวเพื่อดูรายละเอียด */
function statsList(rows, myId, pairs) {
  const top = Math.max(1, ...rows.map((r) => r.points ?? 0));
  return h('section', { class: 'card stat-list' },
    // หัวคอลัมน์ — ให้ "1–1–0" อ่านเป็น ชนะ–เสมอ–แพ้ ไม่ใช่สกอร์
    h('div', { class: 'srow-head small muted', 'aria-hidden': 'true' },
      h('span', {}, ''), h('span', {}, 'ชื่อ'), h('span', {}, 'ชนะ–เสมอ–แพ้'), h('span', {}, '+/−'), h('span', {}, 'แต้ม')),
    rows.map((r, i) => h('details', { class: `srow${r.id === myId ? ' me' : ''}`, 'data-id': r.id },
      h('summary', {},
        h('span', { class: 'srank muted' }, String(i + 1)),
        h('span', { class: 'sname' },
          h('span', { class: 'snm' }, h('span', {}, r.id === myId ? h('strong', {}, r.name) : r.name)),
          h('span', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: `width:${((r.points ?? 0) / top) * 100}%` }))),
        h('span', { class: 'swl small muted', 'aria-label': `ชนะ ${r.wins} เสมอ ${r.draws} แพ้ ${r.losses}` }, `${r.wins}–${r.draws}–${r.losses}`),
        h('span', { class: 'sdiff small muted', 'aria-label': r.scored ? `ผลต่างสกอร์ ${fmtDiff(r.diff)}` : null }, r.scored ? fmtDiff(r.diff) : '–'),
        h('strong', { class: 'spts', 'aria-label': r.points == null ? null : `${r.points} แต้ม` }, r.points ?? '–')),
      h('div', { class: 'sdetail small muted' }, detail(r),
        pairs ? [partnerLines(pairs.of(r.id)), h('a', { class: 'sprofile', href: profileHref(r.id) }, 'ดูโปรไฟล์')] : null))),
    h('p', { class: 'legend' }, `ชนะ ${WIN_POINTS} แต้ม · เสมอ ${DRAW_POINTS} แต้ม · แพ้ 0 แต้ม · แต้มเท่ากันดูผลต่างสกอร์ (+/−) · ${pairs ? 'แตะแถวเพื่อดูจำนวนเกมและคู่หู' : 'แตะแถวเพื่อดูจำนวนเกม'}`));
}

/** เติมเหรียญลงตารางที่วาดแล้ว: เหรียญเด่นหน้าชื่อ + ทุกเหรียญที่ได้ในรายละเอียด (แถวที่เปิดอยู่ไม่ปิด) */
function addBadges(outlet, rounds, opts) {
  for (const row of outlet.querySelectorAll('.srow')) {
    const got = achievementsOf(row.dataset.id, rounds, opts).filter((b) => b.level);
    if (!got.length) continue;
    row.querySelector('.snm').prepend(badgeImg(featuredBadge(got), 'badge-mini'));
    row.querySelector('.sprofile').before(h('div', { class: 'badge-strip' }, got.map((b) => badgeImg(b))));
  }
}

/** หัวหน้า: แท็บช่วงเวลา + อันดับของฉัน + 3 อันดับแรกยืนในสนาม (top = ผลจาก podium) */
function band(tabsEl, lead, top = []) {
  return hero('stats', h('div', { class: 'band' },
    h('h1', { class: 'sr-only' }, 'สถิติ'),
    tabsEl,
    lead ? h('div', { class: 'rank-lead' },
      lead.big != null ? h('div', { class: 'band-big' }, String(lead.big), h('span', { class: 'band-unit' }, ' แต้ม')) : null,
      h('div', { class: 'grow' }, h('strong', {}, lead.title), lead.sub ? h('p', {}, lead.sub.replace(/ (\d)/g, '\u00a0$1')) : null)) : null), podiumPeople(top));
}

/** แผ่นขาว: สรุปของช่วงนี้ + อันดับทุกคน */
function statsSheet(rows, myId, meta, shuttles, pairs = null, picker = null) {
  return h('div', { class: 'sheet' },
    picker,
    h('p', { class: 'muted stat-meta' }, meta),
    shuttles ? h('p', { class: 'row shuttle-usage' }, [icon('shuttle'), shuttles]) : null,
    rows.length ? [statsList(rows, myId, pairs), pairs?.top.length ? pairsCard(pairs.top) : null, footnote()] : null);
}

const footnote = () => h('p', { class: 'muted small' },
  'เกมละ 1–2 เซ็ต (ชนะคนละเซ็ต = เสมอ) · เกมที่ไม่มีทั้งสกอร์และผู้ชนะ นับใน "เกม" แต่ไม่ได้แต้ม · +/− = ผลต่างสกอร์รวมทุกเซ็ตของเกมที่กรอกสกอร์ · เรียงตาม แต้ม → +/− → ชนะ → จำนวนเกม');

/** สถิติรวม: เดือนนี้ / ซีซัน หรือทั้งหมด (ไม่รวมแขก) */
export function statsView(outlet, { range = 'month', gid }) {
  const myId = getMyMemberId(gid);
  setCurrentGroup(gid);
  const show = (lead, sheet, top) => render(outlet, band(tabs(range, { gid }), lead, top), sheet);
  const note = (cls, text) => h('div', { class: 'sheet' }, h('p', { class: cls }, text));
  show(null, note('muted center', 'กำลังโหลด…'));
  let turn = 0;        // ซีซันเปลี่ยนระหว่างโหลด / ออกจากหน้า → ทิ้งผลเก่า
  let picked = null;   // key ของซีซันที่เลือกดู; null = ซีซันปัจจุบัน
  // สลับซีซันไปมา → ใช้ข้อมูลที่อ่านมาแล้ว ไม่อ่านซ้ำ
  const once = new Map();
  const read = (key, ...path) => {
    if (!once.has(key)) once.set(key, getDocs(collection(db, ...path)).catch((err) => { once.delete(key); throw err; }));
    return once.get(key);
  };

  /** ช่องเลือกซีซัน (แท็บซีซันเท่านั้น) */
  function seasonPicker(periods, period) {
    const select = h('select', { onchange: () => { picked = select.value; start(); } },
      periods.map((p) => h('option', { value: p.key, selected: p.key === period.key }, p.name)));
    return h('label', { class: 'field season-pick' }, h('span', { class: 'sr-only' }, 'เลือกซีซัน'), select,
      h('span', { class: 'muted small' }, periodText(period)));
  }

  async function load() {
    const mine = ++turn;
    const periods = seasonPeriods(groupSeasons(gid), todayBangkok());
    const period = (range === 'all' && periods.find((p) => p.key === picked)) || periods[0] || { from: null, to: null };
    const [sessSnap, memSnap] = await Promise.all([read('sessions', 'sessions'), read('members', 'members')]);
    const all = sessSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter(inGroup(gid));
    const sessions = sessionsInRange(all, range, todayBangkok(), period.from, period.to);
    // ใช้รายการรอบที่เพิ่งอ่าน — คิดระหว่างรออ่านเกม ตารางขึ้นแล้วเหรียญตามทันที; โหลดไม่ได้ไม่กระทบตาราง
    const badgeRounds = closedRounds(gid, async () => all).then((r) => r.rounds, (err) => { console.warn('โหลดเหรียญไม่สำเร็จ:', err); return []; });
    const members = new Map(memSnap.docs.map((d) => [d.id, d.data()]));
    const names = new Map([...members].map(([id, m]) => [id, m.name]));
    const games = (await Promise.all(sessions.map(async (s) => tallyGames(s)
      ?? (await read(s.id, 'sessions', s.id, 'games')).docs.map((d) => ({ id: d.id, ...d.data() }))))).flat();
    if (mine !== turn) return;
    const rows = statsRows(playerStats(games, { excludeGuests: true }), names);
    const done = games.filter((g) => g.status === 'done').length;
    const shuttles = shuttleUsageLine(sessions);
    const st = partnerStats(games);
    const pairs = { of: (id) => partnersOf(st, id, names), top: bestPairs(st, names) };
    // แท็บเดือนนี้: บอกวันเริ่มนับเฉพาะเดือนที่เริ่มซีซันใหม่ (เดือนถัดไปนับครบเดือนอยู่แล้ว)
    const since = range === 'month' && period.from?.slice(0, 7) === todayBangkok().slice(0, 7) ? ` · นับตั้งแต่ ${thaiDateYear(period.from)}` : '';
    const picker = range === 'all' && periods.length ? seasonPicker(periods, period) : null;
    show(rankLead(rows, myId), statsSheet(rows, myId, `${sessions.length} รอบ · ${done} เกม · ไม่รวมแขก${since}`, shuttles, pairs, picker), podium(rows, myId, members));
    badgeRounds.then((rounds) => { if (mine === turn) addBadges(outlet, rounds, { seasons: groupSeasons(gid), today: todayBangkok() }); });
    if (picker && picked) outlet.querySelector('.season-pick select')?.focus({ preventScroll: true });
  }
  function start() {
    const mine = turn + 1;
    load().catch((err) => {
      console.error(err);
      if (mine === turn) show(null, note('error', 'โหลดสถิติไม่สำเร็จ: ' + errorText(err)));
    });
  }

  return afterSignIn(() => {
    let loaded = null;   // ซีซันชุดที่โหลดไปแล้ว; null = รอค่าตั้งก๊วน
    const stop = subscribe((s) => {
      if (!s.groups) return;
      const key = JSON.stringify(groupSeasons(gid));
      if (key === loaded) return;
      loaded = key;
      start();
    });
    return () => { stop(); turn = NaN; };
  });
}

/** สถิติรอบนี้ (realtime, รวมแขก) */
export function sessionStatsView(outlet, { sid }) {
  let gid = null;   // ก๊วนของรอบนี้ (รู้หลังโหลด session) — ใช้กับแท็บเดือนนี้/ทั้งหมด
  let myId = null;
  let session;
  let entries = [];
  let games = [];
  let members = null;   // ใช้แค่เลือกตัวหญิง/ชาย (null = ยังไม่รู้) — โหลดไม่ได้ หัวหน้าใช้ตัวมาตรฐาน รูปไฮไลต์ไม่มีคน
  let stopMembers = null;
  const night = createNightCard(() => ({ session, entries, games, members }));

  function draw() {
    if (session === undefined) return render(outlet, h('p', { class: 'muted center' }, 'กำลังโหลด…'));
    if (session === null) return render(outlet, h('p', { class: 'error' }, 'ไม่พบรอบนี้'));
    const names = new Map(entries.map((e) => [e.id, e.isGuest ? `${e.name} (แขก)` : e.name]));
    const rows = statsRows(playerStats(games), names);
    const done = games.filter((g) => g.status === 'done').length;
    const shuttles = shuttleUsageLine([session]);
    // วาดใหม่ทุกครั้งที่ข้อมูลขยับ → แถวที่แตะเปิดไว้ต้องยังเปิดอยู่
    const opened = new Set([...outlet.querySelectorAll('.srow[open]')].map((d) => d.dataset.id));
    const sheet = statsSheet(rows, myId, `${session.venue} · ${done} เกม`, shuttles);
    const card = night.view();
    if (card) sheet.append(card);
    render(outlet, band(tabs('session', { sid, gid }), rankLead(rows, myId), podium(rows, myId, members ?? new Map())), sheet);
    for (const d of outlet.querySelectorAll('.srow')) d.open = opened.has(d.dataset.id);
  }
  draw();

  return afterSignIn(() => {
    const onError = (err) => toast('โหลดข้อมูลไม่สำเร็จ: ' + errorText(err), 'error');
    const stops = [
      watchSession(sid, (s) => {
        session = s;
        if (s) {
          gid = groupIdOf(s); myId = getMyMemberId(gid); setCurrentGroup(gid);
          stopMembers ??= watchMembers(gid, (list) => { members = new Map(list.map((m) => [m.id, m])); draw(); },
            (err) => console.warn('โหลดตัวในสนามไม่สำเร็จ:', err));
        }
        draw();
      }, onError),
      watchEntries(sid, (list) => { entries = list; draw(); }, onError),
      watchGames(sid, (list) => { games = list; night.reset(); draw(); }, onError),
    ];
    return () => { stops.forEach((s) => s()); stopMembers?.(); };
  });
}
