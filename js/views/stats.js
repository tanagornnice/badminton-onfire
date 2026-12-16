// หน้าสถิติ (phase 2 ข้อ 2) — สมาชิกทุกคนเห็น (Q6)
//   #/g/:gid/stats     = เดือนนี้ของก๊วน (ค่าเริ่มต้น — อ่านน้อย)
//   #/g/:gid/stats/all = ทั้งหมดของก๊วน (อ่าน games ทุกรอบของก๊วน — เปลือง read ตามจำนวนเกม)
//   #/s/:sid/stats     = รอบนี้ (realtime, รวมแขก)
//   (#/stats, #/stats/all เดิม → พาไปก๊วนปัจจุบัน — ดู app.js)
// สถิติรวม (เดือนนี้/ทั้งหมด) ไม่รวมแขก (Q5) และอ่านแบบครั้งเดียว (getDocs) ไม่ฟัง realtime เพื่อประหยัด read
import { errorText } from '../error-text.js';
import { db, collection, getDocs } from '../firebase.js';
import { afterSignIn, setCurrentGroup, subscribe } from '../state.js';
import { groupIdOf, inGroup } from '../groups.js';
import { h, render, toast } from '../dom.js';
import { watchSession, watchEntries, watchGames } from '../data.js';
import { playerStats, statsRows, rankLead, sessionsInRange, shuttleUsageLine, statsFromOf } from '../stats.js';
import { partnerStats, partnersOf, bestPairs, MIN_PAIR_GAMES } from '../partners.js';
import { thaiDateYear } from '../line-text.js';
import { getMyMemberId } from '../me.js';
import { icon } from '../icons.js';

const todayBangkok = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());

/** แท็บแบบปุ่มแบ่งส่วน (segmented) — ลิงก์ธรรมดา, แท็บปัจจุบันมี aria-current */
function tabs(active, { sid = null, gid }) {
  const tab = (key, label, href) => h('a', {
    class: `seg-item${key === active ? ' on' : ''}`, href, 'aria-current': key === active ? 'page' : null,
  }, label);
  return h('nav', { class: 'seg', 'aria-label': 'ช่วงเวลาของสถิติ' },
    sid ? tab('session', 'รอบนี้', `#/s/${sid}/stats`) : null,
    tab('month', 'เดือนนี้', `#/g/${gid}/stats`),
    tab('all', 'ทั้งหมด', `#/g/${gid}/stats/all`));
}

const fmtDiff = (d) => (d > 0 ? `+${d}` : String(d));
const pct = (r) => (r.winRate == null ? '–' : `${r.winRate}%`);
/** รายละเอียดที่เคยอยู่ในตาราง: เกม / แต้ม +/− / เกมไม่มีสกอร์ */
const detail = (r) => [
  `เล่น ${r.games} เกม`,
  r.scored ? `แต้ม ${fmtDiff(r.diff)}` : null,
  r.games > r.scored ? `ไม่มีสกอร์ ${r.games - r.scored}` : null,
].filter(Boolean).join(' · ');

/** คู่หูของคนในแถว (เดือนนี้/ทั้งหมดเท่านั้น) */
function partnerLines({ best, most, rival }) {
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

/** รายชื่อ + แถบ %ชนะ — แตะแถวเพื่อดูรายละเอียด */
function statsList(rows, myId, pairs) {
  return h('section', { class: 'card stat-list' },
    // หัวคอลัมน์ — ให้ "1–1–0" อ่านเป็น ชนะ–เสมอ–แพ้ ไม่ใช่สกอร์
    h('div', { class: 'srow-head small muted', 'aria-hidden': 'true' },
      h('span', {}, ''), h('span', {}, 'ชื่อ'), h('span', {}, 'ชนะ–เสมอ–แพ้'), h('span', {}, '%ชนะ')),
    rows.map((r, i) => h('details', { class: `srow${r.id === myId ? ' me' : ''}`, 'data-id': r.id },
      h('summary', {},
        h('span', { class: 'srank muted' }, String(i + 1)),
        h('span', { class: 'sname' },
          r.id === myId ? h('strong', {}, r.name) : r.name,
          h('span', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: `width:${r.winRate ?? 0}%` }))),
        h('span', { class: 'swl small muted', 'aria-label': `ชนะ ${r.wins} เสมอ ${r.draws} แพ้ ${r.losses}` }, `${r.wins}–${r.draws}–${r.losses}`),
        h('strong', { class: 'spct' }, pct(r))),
      h('div', { class: 'sdetail small muted' }, detail(r),
        pairs ? partnerLines(pairs.of(r.id)) : null))),
    h('p', { class: 'legend' }, `ชนะ–เสมอ–แพ้ นับเกมที่กรอกสกอร์หรือเลือกทีมที่ชนะ · ${pairs ? 'แตะแถวเพื่อดูแต้ม +/− และคู่หู' : 'แตะแถวเพื่อดูจำนวนเกมและแต้ม +/−'}`));
}

/** พื้นเขียวบนสุด: แท็บช่วงเวลา + อันดับของฉัน */
function band(tabsEl, lead) {
  return h('div', { class: 'band' },
    h('h1', { class: 'sr-only' }, 'สถิติ'),
    tabsEl,
    lead ? h('div', { class: 'rank-lead' },
      lead.big ? h('div', { class: 'band-big' }, h('span', { class: 'sr-only' }, 'ชนะ '), lead.big) : null,
      h('div', { class: 'grow' }, h('strong', {}, lead.title), lead.sub ? h('p', {}, lead.sub.replace(/ (\d)/g, '\u00a0$1')) : null)) : null);
}

/** แผ่นขาว: สรุปของช่วงนี้ + อันดับทุกคน */
function statsSheet(rows, myId, meta, shuttles, pairs = null) {
  return h('div', { class: 'sheet' },
    h('p', { class: 'muted stat-meta' }, meta),
    shuttles ? h('p', { class: 'row shuttle-usage' }, [icon('shuttle'), shuttles]) : null,
    rows.length ? [statsList(rows, myId, pairs), pairs?.top.length ? pairsCard(pairs.top) : null, footnote()] : null);
}

const footnote = () => h('p', { class: 'muted small' },
  'เกมละ 1–2 เซ็ต (ชนะคนละเซ็ต = เสมอ) · เกมที่ไม่มีทั้งสกอร์และผู้ชนะ นับใน "เกม" แต่ไม่นับชนะ/เสมอ/แพ้ · แต้ม +/− รวมทุกเซ็ตของเกมที่กรอกสกอร์ · เรียงตาม %ชนะ → ชนะ → จำนวนเกม');

/** สถิติรวม: เดือนนี้ / ทั้งหมด (ไม่รวมแขก) */
export function statsView(outlet, { range = 'month', gid }) {
  const myId = getMyMemberId(gid);
  setCurrentGroup(gid);
  const show = (lead, sheet) => render(outlet, band(tabs(range, { gid }), lead), sheet);
  const note = (cls, text) => h('div', { class: 'sheet' }, h('p', { class: cls }, text));
  show(null, note('muted center', 'กำลังโหลด…'));
  let turn = 0;   // วันเริ่มนับเปลี่ยนระหว่างโหลด / ออกจากหน้า → ทิ้งผลเก่า

  async function load(from) {
    const mine = ++turn;
    const [sessSnap, memSnap] = await Promise.all([
      getDocs(collection(db, 'sessions')),
      getDocs(collection(db, 'members')),
    ]);
    const all = sessSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter(inGroup(gid));
    const sessions = sessionsInRange(all, range, todayBangkok(), from);
    const names = new Map(memSnap.docs.map((d) => [d.id, d.data().name]));
    const gameSnaps = await Promise.all(sessions.map((s) => getDocs(collection(db, 'sessions', s.id, 'games'))));
    const games = gameSnaps.flatMap((snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    if (mine !== turn) return;
    const rows = statsRows(playerStats(games, { excludeGuests: true }), names);
    const done = games.filter((g) => g.status === 'done').length;
    const shuttles = shuttleUsageLine(sessions);
    const st = partnerStats(games);
    const pairs = { of: (id) => partnersOf(st, id, names), top: bestPairs(st, names) };
    // แท็บเดือนนี้: บอกวันเริ่มนับเฉพาะเดือนที่รีเซ็ต (เดือนถัดไปนับครบเดือนอยู่แล้ว)
    const since = from && (range === 'all' || from.slice(0, 7) >= todayBangkok().slice(0, 7)) ? ` · นับตั้งแต่ ${thaiDateYear(from)}` : '';
    show(rankLead(rows, myId), statsSheet(rows, myId, `${sessions.length} รอบ · ${done} เกม · ไม่รวมแขก${since}`, shuttles, pairs));
  }

  return afterSignIn(() => {
    let loadedFrom;   // undefined = ยังไม่โหลด (รอค่าตั้งก๊วน)
    const stop = subscribe((s) => {
      if (!s.groups) return;
      const from = statsFromOf(s.groups.find((g) => g.id === gid));
      if (from === loadedFrom) return;
      loadedFrom = from;
      load(from).catch((err) => {
        console.error(err);
        if (loadedFrom === from && turn) show(null, note('error', 'โหลดสถิติไม่สำเร็จ: ' + errorText(err)));
      });
    });
    return () => { stop(); turn = NaN; loadedFrom = NaN; };
  });
}

/** สถิติรอบนี้ (realtime, รวมแขก) */
export function sessionStatsView(outlet, { sid }) {
  let gid = null;   // ก๊วนของรอบนี้ (รู้หลังโหลด session) — ใช้กับแท็บเดือนนี้/ทั้งหมด
  let myId = null;
  let session;
  let entries = [];
  let games = [];

  function draw() {
    if (session === undefined) return render(outlet, h('p', { class: 'muted center' }, 'กำลังโหลด…'));
    if (session === null) return render(outlet, h('p', { class: 'error' }, 'ไม่พบรอบนี้'));
    const names = new Map(entries.map((e) => [e.id, e.isGuest ? `${e.name} (แขก)` : e.name]));
    const rows = statsRows(playerStats(games), names);
    const done = games.filter((g) => g.status === 'done').length;
    const shuttles = shuttleUsageLine([session]);
    // วาดใหม่ทุกครั้งที่ข้อมูลขยับ → แถวที่แตะเปิดไว้ต้องยังเปิดอยู่
    const opened = new Set([...outlet.querySelectorAll('.srow[open]')].map((d) => d.dataset.id));
    render(outlet, band(tabs('session', { sid, gid }), rankLead(rows, myId)),
      statsSheet(rows, myId, `${session.venue} · ${done} เกม`, shuttles));
    for (const d of outlet.querySelectorAll('.srow')) d.open = opened.has(d.dataset.id);
  }
  draw();

  return afterSignIn(() => {
    const onError = (err) => toast('โหลดข้อมูลไม่สำเร็จ: ' + errorText(err), 'error');
    const stops = [
      watchSession(sid, (s) => {
        session = s;
        if (s) { gid = groupIdOf(s); myId = getMyMemberId(gid); setCurrentGroup(gid); }
        draw();
      }, onError),
      watchEntries(sid, (list) => { entries = list; draw(); }, onError),
      watchGames(sid, (list) => { games = list; draw(); }, onError),
    ];
    return () => stops.forEach((s) => s());
  });
}
