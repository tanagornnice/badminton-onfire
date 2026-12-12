// หน้าสถิติ (phase 2 ข้อ 2) — สมาชิกทุกคนเห็น (Q6)
//   #/stats       = เดือนนี้ (ค่าเริ่มต้น — อ่านน้อย)
//   #/stats/all   = ทั้งหมด (อ่าน games ทุกรอบ — เปลือง read ตามจำนวนเกม)
//   #/s/:sid/stats = รอบนี้ (realtime, รวมแขก)
// สถิติรวม (เดือนนี้/ทั้งหมด) ไม่รวมแขก (Q5) และอ่านแบบครั้งเดียว (getDocs) ไม่ฟัง realtime เพื่อประหยัด read
import { db, collection, getDocs } from '../firebase.js';
import { afterSignIn } from '../state.js';
import { h, render, toast } from '../dom.js';
import { watchSession, watchEntries, watchGames } from '../data.js';
import { playerStats, statsRows, sessionsInRange } from '../stats.js';
import { getMyMemberId } from '../me.js';
import { sessionSummary } from './roster.js';

const todayBangkok = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());

function tabs(active, sid) {
  const tab = (key, label, href) => h('a', { class: `btn small${key === active ? '' : ' secondary'}`, href }, label);
  return h('div', { class: 'row', style: 'margin-bottom:12px' },
    sid ? tab('session', 'รอบนี้', `#/s/${sid}/stats`) : null,
    tab('month', 'เดือนนี้', '#/stats'),
    tab('all', 'ทั้งหมด', '#/stats/all'));
}

/** ตารางสถิติ */
function statsTable(rows, myId) {
  if (!rows.length) return h('div', { class: 'card center' }, h('p', { class: 'muted' }, 'ยังไม่มีเกมที่จบในช่วงนี้'));
  const fmtDiff = (d) => (d > 0 ? `+${d}` : String(d));
  return h('div', { class: 'card table-wrap' },
    h('table', { class: 'stats-table' },
      h('thead', {}, h('tr', {},
        h('th', {}, '#'), h('th', { class: 'left' }, 'ชื่อ'), h('th', {}, 'เกม'),
        h('th', {}, 'ชนะ'), h('th', {}, 'แพ้'), h('th', {}, '%ชนะ'), h('th', {}, 'แต้ม +/−'))),
      h('tbody', {}, rows.map((r, i) => h('tr', { class: r.id === myId ? 'me' : '' },
        h('td', {}, String(i + 1)),
        h('td', { class: 'left' }, r.name),
        h('td', {}, String(r.games)),
        h('td', {}, String(r.wins)),
        h('td', {}, String(r.losses)),
        h('td', {}, r.winRate == null ? '–' : `${r.winRate}%`),
        h('td', {}, r.scored ? fmtDiff(r.diff) : '–'))))));
}

const footnote = () => h('p', { class: 'muted small' },
  'เกมละ 1 เซ็ต · เกมที่ไม่ได้กรอกสกอร์ นับใน "เกม" แต่ไม่นับชนะ/แพ้ · เรียงตาม ชนะ → %ชนะ → จำนวนเกม');

/** สถิติรวม: เดือนนี้ / ทั้งหมด (ไม่รวมแขก) */
export function statsView(outlet, { range = 'month' } = {}) {
  const myId = getMyMemberId();
  const el = h('div');
  render(outlet, h('h1', {}, '📊 สถิติ'), tabs(range), el);
  render(el, h('p', { class: 'muted center' }, 'กำลังโหลด…'));
  let cancelled = false;

  async function load() {
    const [sessSnap, memSnap] = await Promise.all([
      getDocs(collection(db, 'sessions')),
      getDocs(collection(db, 'members')),
    ]);
    const sessions = sessionsInRange(sessSnap.docs.map((d) => ({ id: d.id, ...d.data() })), range, todayBangkok());
    const names = new Map(memSnap.docs.map((d) => [d.id, d.data().name]));
    const gameSnaps = await Promise.all(sessions.map((s) => getDocs(collection(db, 'sessions', s.id, 'games'))));
    const games = gameSnaps.flatMap((snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    if (cancelled) return;
    const rows = statsRows(playerStats(games, { excludeGuests: true }), names);
    const done = games.filter((g) => g.status === 'done').length;
    render(el,
      h('p', { class: 'muted', style: 'margin-top:-4px' },
        `${range === 'all' ? 'ทั้งหมด' : 'เดือนนี้'} · ${sessions.length} รอบ · ${done} เกม · ไม่รวมแขก`),
      statsTable(rows, myId),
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
  const myId = getMyMemberId();
  let session;
  let entries = [];
  let games = [];
  const el = h('div');
  render(outlet,
    h('p', {}, h('a', { href: `#/s/${sid}/queue` }, '‹ คิวสด')),
    h('h1', {}, '📊 สถิติ'), tabs('session', sid), el);

  function draw() {
    if (session === undefined) return render(el, h('p', { class: 'muted center' }, 'กำลังโหลด…'));
    if (session === null) return render(el, h('p', { class: 'error' }, 'ไม่พบรอบนี้'));
    const names = new Map(entries.map((e) => [e.id, e.isGuest ? `${e.name} (แขก)` : e.name]));
    const rows = statsRows(playerStats(games), names);
    const done = games.filter((g) => g.status === 'done').length;
    render(el,
      h('p', { class: 'muted', style: 'margin-top:-4px' }, `${sessionSummary(session)} · ${done} เกม`),
      statsTable(rows, myId),
      footnote());
  }
  draw();

  return afterSignIn(() => {
    const onError = (err) => toast('โหลดข้อมูลไม่สำเร็จ: ' + err.message, 'error');
    const stops = [
      watchSession(sid, (s) => { session = s; draw(); }, onError),
      watchEntries(sid, (list) => { entries = list; draw(); }, onError),
      watchGames(sid, (list) => { games = list; draw(); }, onError),
    ];
    return () => stops.forEach((s) => s());
  });
}
