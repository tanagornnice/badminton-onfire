// หน้าสถิติ (phase 2 ข้อ 2) — สมาชิกทุกคนเห็น (Q6)
//   #/g/:gid/stats     = เดือนนี้ของก๊วน (ค่าเริ่มต้น — อ่านน้อย)
//   #/g/:gid/stats/all = ทั้งหมดของก๊วน (อ่าน games ทุกรอบของก๊วน — เปลือง read ตามจำนวนเกม)
//   #/s/:sid/stats     = รอบนี้ (realtime, รวมแขก)
//   (#/stats, #/stats/all เดิม → พาไปก๊วนปัจจุบัน — ดู app.js)
// สถิติรวม (เดือนนี้/ทั้งหมด) ไม่รวมแขก (Q5) และอ่านแบบครั้งเดียว (getDocs) ไม่ฟัง realtime เพื่อประหยัด read
import { db, collection, getDocs } from '../firebase.js';
import { afterSignIn, setCurrentGroup } from '../state.js';
import { groupIdOf, inGroup } from '../groups.js';
import { h, render, toast } from '../dom.js';
import { watchSession, watchEntries, watchGames } from '../data.js';
import { playerStats, statsRows, sessionsInRange, shuttleUsageLine } from '../stats.js';
import { getMyMemberId } from '../me.js';
import { sessionSummary } from './roster.js';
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

/** แท่นรับรางวัล 3 อันดับแรก (เรียง 2–1–3 ให้อันดับ 1 อยู่กลาง) */
function podium(top, myId) {
  const pod = (r, rank) => h('div', { class: `pod${rank === 1 ? ' first' : ''}${r.id === myId ? ' me' : ''}` },
    h('div', { class: 'pod-rank' }, `อันดับ ${rank}`),
    h('div', { class: 'pod-name', title: r.name }, r.name),
    h('div', { class: 'pod-pct' }, pct(r)),
    h('div', { class: 'pod-wl' }, [`ชนะ ${r.wins}`, r.draws ? `เสมอ ${r.draws}` : null, `แพ้ ${r.losses}`].filter(Boolean).join(' · ')));
  return h('div', { class: 'podium' }, pod(top[1], 2), pod(top[0], 1), pod(top[2], 3));
}

/** รายชื่อ + แถบ %ชนะ — แตะแถวเพื่อดูรายละเอียด */
function statsList(rows, myId, startRank) {
  return h('div', { class: 'card stat-list' },
    // หัวคอลัมน์ — ให้ "1–1–0" อ่านเป็น ชนะ–เสมอ–แพ้ ไม่ใช่สกอร์
    h('div', { class: 'srow-head small muted', 'aria-hidden': 'true' },
      h('span', {}, ''), h('span', {}, 'ชื่อ'), h('span', {}, 'ชนะ–เสมอ–แพ้'), h('span', {}, '%ชนะ')),
    rows.map((r, i) => h('details', { class: `srow${r.id === myId ? ' me' : ''}` },
      h('summary', {},
        h('span', { class: 'srank muted' }, String(startRank + i)),
        h('span', { class: 'sname' },
          r.id === myId ? h('strong', {}, r.name) : r.name,
          h('span', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: `width:${r.winRate ?? 0}%` }))),
        h('span', { class: 'swl small muted', 'aria-label': `ชนะ ${r.wins} เสมอ ${r.draws} แพ้ ${r.losses}` }, `${r.wins}–${r.draws}–${r.losses}`),
        h('strong', { class: 'spct' }, pct(r))),
      h('div', { class: 'sdetail small muted' }, detail(r)))),
    h('p', { class: 'legend' }, 'ชนะ–เสมอ–แพ้ นับเกมที่กรอกสกอร์หรือเลือกทีมที่ชนะ · แตะแถวเพื่อดูจำนวนเกมและแต้ม +/−'));
}

/** สถิติทั้งหน้า: โพเดียม (เมื่อ 3 อันดับแรกชนะอย่างน้อยคนละ 1 เกม) + รายชื่อที่เหลือ */
function statsBody(rows, myId) {
  if (!rows.length) return h('div', { class: 'card center' }, h('p', { class: 'muted' }, 'ยังไม่มีเกมที่จบในช่วงนี้'));
  const withPodium = rows.length >= 3 && rows[2].wins > 0; // ไม่ให้คนที่ยังไม่ชนะขึ้นโพเดียม
  const rest = withPodium ? rows.slice(3) : rows;
  return h('div', {},
    withPodium ? podium(rows.slice(0, 3), myId) : null,
    rest.length ? statsList(rest, myId, withPodium ? 4 : 1) : null);
}

const footnote = () => h('p', { class: 'muted small' },
  'เกมละ 1–2 เซ็ต (ชนะคนละเซ็ต = เสมอ) · เกมที่ไม่มีทั้งสกอร์และผู้ชนะ นับใน "เกม" แต่ไม่นับชนะ/เสมอ/แพ้ · แต้ม +/− รวมทุกเซ็ตของเกมที่กรอกสกอร์ · เรียงตาม %ชนะ → ชนะ → จำนวนเกม');

/** สถิติรวม: เดือนนี้ / ทั้งหมด (ไม่รวมแขก) */
export function statsView(outlet, { range = 'month', gid }) {
  const myId = getMyMemberId(gid);
  setCurrentGroup(gid);
  const el = h('div');
  render(outlet, h('h1', {}, [icon('chart'), 'สถิติ']), tabs(range, { gid }), el);
  render(el, h('p', { class: 'muted center' }, 'กำลังโหลด…'));
  let cancelled = false;

  async function load() {
    const [sessSnap, memSnap] = await Promise.all([
      getDocs(collection(db, 'sessions')),
      getDocs(collection(db, 'members')),
    ]);
    const all = sessSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter(inGroup(gid));
    const sessions = sessionsInRange(all, range, todayBangkok());
    const names = new Map(memSnap.docs.map((d) => [d.id, d.data().name]));
    const gameSnaps = await Promise.all(sessions.map((s) => getDocs(collection(db, 'sessions', s.id, 'games'))));
    const games = gameSnaps.flatMap((snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    if (cancelled) return;
    const rows = statsRows(playerStats(games, { excludeGuests: true }), names);
    const done = games.filter((g) => g.status === 'done').length;
    const shuttles = shuttleUsageLine(sessions);
    render(el,
      h('p', { class: 'muted', style: 'margin-top:-4px' },
        `${range === 'all' ? 'ทั้งหมด' : 'เดือนนี้'} · ${sessions.length} รอบ · ${done} เกม · ไม่รวมแขก`),
      shuttles && h('p', { class: 'row shuttle-usage' }, [icon('shuttle'), shuttles]),
      statsBody(rows, myId),
      footnote());
  }

  return afterSignIn(() => {
    load().catch((err) => {
      console.error(err);
      if (!cancelled) render(el, h('p', { class: 'error' }, 'โหลดสถิติไม่สำเร็จ: ' + err.message));
    });
    return () => { cancelled = true; };
  });
}

/** สถิติรอบนี้ (realtime, รวมแขก) */
export function sessionStatsView(outlet, { sid }) {
  let gid = null;   // ก๊วนของรอบนี้ (รู้หลังโหลด session) — ใช้กับแท็บเดือนนี้/ทั้งหมด
  let myId = null;
  let session;
  let entries = [];
  let games = [];
  const tabsEl = h('div');
  const el = h('div');
  render(outlet, h('h1', {}, [icon('chart'), 'สถิติ']), tabsEl, el);

  function draw() {
    render(tabsEl, gid ? tabs('session', { sid, gid }) : null);
    if (session === undefined) return render(el, h('p', { class: 'muted center' }, 'กำลังโหลด…'));
    if (session === null) return render(el, h('p', { class: 'error' }, 'ไม่พบรอบนี้'));
    const names = new Map(entries.map((e) => [e.id, e.isGuest ? `${e.name} (แขก)` : e.name]));
    const rows = statsRows(playerStats(games), names);
    const done = games.filter((g) => g.status === 'done').length;
    const shuttles = shuttleUsageLine([session]);
    render(el,
      h('p', { class: 'muted', style: 'margin-top:-4px' }, `${sessionSummary(session)} · ${done} เกม`),
      shuttles && h('p', { class: 'row shuttle-usage' }, [icon('shuttle'), shuttles]),
      statsBody(rows, myId),
      footnote());
  }
  draw();

  return afterSignIn(() => {
    const onError = (err) => toast('โหลดข้อมูลไม่สำเร็จ: ' + err.message, 'error');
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
