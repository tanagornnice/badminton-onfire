// หน้าคิวสด (#/s/:sid/queue) — สมาชิกดูได้ทุกคน, realtime
// คอร์ทที่กำลังเล่น + เวลา, คู่ถัดไป (คาดการณ์), คนรอพร้อมจำนวนเกม, สถานะของฉัน, ปุ่มจบเกม (คนในเกม/admin)
// โหมดทีมคงที่: ทีมของฉัน + คิวทีม + ผู้ครองคอร์ท แทนคู่ถัดไป/คนรอรายคน
import { afterSignIn, getState, subscribe, setCurrentGroup } from '../state.js';
import { groupIdOf, canAdminGroup } from '../groups.js';
import { h, render, toast } from '../dom.js';
import { watchSession, watchEntries, watchGames, watchMembers } from '../data.js';
import { buildQueue, freeCourts } from '../queue-state.js';
import { suggestNextGame } from '../pairing.js';
import { endGame, gameErrorMessage } from '../games.js';
import { toMillis, formatElapsed, isStaleGame } from '../roster.js';
import { LEVELS } from '../validate.js';
import { getMyMemberId } from '../me.js';
import { createShuttleCard } from './shuttle.js';
import { sessionSummary, levelLegend } from './roster.js';
import { askScore, gameHistory } from './score.js';
import { courtDiagram } from './court.js';
import { personTag } from './avatar.js';
import { icon } from '../icons.js';
import { teamQueue, teamOf, teamState } from '../team-queue.js';
import { holderText, teamStatePill, teamGamesText, playingHolderNote } from './teams.js';

// สถานะส่วนตัวตอนไม่ได้อยู่ในคิว (ใช้ทั้งโหมดเดิมและโหมดทีม)
const AWAY_TEXT = { resting: 'พักอยู่ — ไม่ถูกจัดลงเกม', left: 'กลับบ้านแล้ว', signed: 'ยังไม่ได้ check-in' };
// คำสั้นบอกว่าใครในทีมไม่พร้อม
const AWAY_WORD = { resting: 'พัก', left: 'กลับแล้ว', signed: 'ยังไม่มา' };

const since = (t) => Date.now() - toMillis(t);

/** pill เวลาเกม — นานผิดปกติ (≥ 3 ชม.) เปลี่ยนเป็นเตือน "ลืมจบเกม?" */
function gameClock(t) {
  const ms = since(t);
  return isStaleGame(ms)
    ? h('span', { class: 'pill warn' }, [icon('clock'), `${formatElapsed(ms)} · ลืมจบเกม?`])
    : h('span', { class: 'pill ok' }, [icon('clock'), formatElapsed(ms)]);
}

export function queueView(outlet, { sid }) {
  let session;
  let entries = [];
  let games = [];
  let busy = false;
  let historyOpen = false;
  let gid = null;   // ก๊วนของรอบนี้ (รู้หลังโหลด session)
  let myId = null;  // "ฉันคือใคร" ของก๊วนนี้
  let members = new Map();   // รูปโปรไฟล์ — โหลดไม่สำเร็จ คิวยังใช้ได้ (เห็นตัวอักษรแทนรูป)
  let stopMembers = null;
  // ตัวนับลูก: ชื่อคนกด = ชื่อที่ผูกเครื่องนี้ไว้ (ไม่รู้ = "ใครสักคน")
  const shuttleCard = createShuttleCard(sid, () => ({
    uid: getState().user.uid,
    name: entries.find((e) => e.id === myId)?.name || 'ใครสักคน',
  }), () => draw());

  const el = h('div');
  render(outlet, el);

  async function finish(game, teamText) {
    if (busy) return;
    // phase 2: กรอกสกอร์ตอนจบเกม (ไม่บังคับ) — กดยกเลิก = ยังไม่จบเกม
    const ans = await askScore({
      title: `จบเกมคอร์ท ${game.court}`,
      teamA: teamText(game.teamA), teamB: teamText(game.teamB), okLabel: [icon('check'), 'จบเกม'],
      requireWinner: session?.queueMode === 'teams' && Boolean(game.teamAId),
    });
    if (!ans) return;
    busy = true;
    draw();
    try {
      await endGame(sid, game, getState().user.uid, { score: ans.score, winner: ans.winner });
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

  function draw() {
    if (session === undefined) return render(el, h('p', { class: 'muted center' }, 'กำลังโหลด…'));
    if (session === null) {
      return render(el, h('div', { class: 'card center' }, h('p', {}, 'ไม่พบรอบนี้'), h('a', { href: '#/', class: 'btn secondary' }, 'กลับหน้าแรก')));
    }
    const q = buildQueue(entries.filter((e) => e.status !== 'cancelled'), games);
    const name = (id) => q.people.get(id)?.name || '(?)';
    const team = (ids) => ids.map((id) => h('span', { class: id === myId ? 'me-name' : '' }, name(id)))
      .flatMap((x, i) => (i ? [' + ', x] : [x]));
    // แถวทีม (คู่ถัดไป): ป้าย ทีม A/B + ชื่อ 2 คน — สีตรงกับป้ายในคอร์ท
    const teamRow = (side, ids) => h('div', { class: `match-team ${side}` },
      h('span', { class: 'team-label' }, side === 'a' ? 'ทีม A' : 'ทีม B'),
      h('span', {}, ids.map((id) => h('span', { class: id === myId ? 'me-name' : '' }, name(id)))
        .flatMap((x, i) => (i ? [h('span', { class: 'plus', 'aria-hidden': 'true' }, ' + '), x] : [x]))));
    const isAdmin = canAdminGroup(getState(), gid);
    const teamText = (ids) => ids.map(name).join(' + ');
    const teamsMode = session.queueMode === 'teams';
    const teams = teamsMode ? (session.teams || []) : [];
    const tq = teamsMode ? teamQueue(teams, q.people, games, freeCourts(session, games)) : null;

    // ---- สถานะของฉัน ----
    const me = myId ? q.people.get(myId) : null;
    let mine = null;
    if (me) {
      const pos = q.available.findIndex((p) => p.id === myId);
      const court = games.find((g) => g.id === me.gameId)?.court ?? '?';
      // [ตัวใหญ่ด้านซ้าย, ป้ายใต้ตัวใหญ่, ข้อความสถานะ]
      const [big, label, text] = me.busy ? [icon('shuttle'), `คอร์ท ${court}`, `กำลังเล่น คอร์ท ${court}`]
        : me.status === 'arrived' ? [`#${pos + 1}`, 'ในคิว', `รอคิว — ลำดับ ${pos + 1} จาก ${q.available.length}`]
        : me.status === 'resting' ? [icon('coffee'), 'พัก', AWAY_TEXT.resting]
        : me.status === 'left' ? [icon('home'), 'กลับแล้ว', AWAY_TEXT.left]
        : ['–', 'ยังไม่มา', AWAY_TEXT.signed];
      mine = h('div', { class: 'card me-card' },
        h('div', {}, h('div', { class: 'me-big' }, big), h('span', { class: 'me-label' }, label)),
        h('div', { class: 'grow' },
          h('strong', {}, me.name), ' · ', text,
          h('div', { class: 'small muted' }, `เล่นแล้ว ${me.gamesPlayed} เกม`)));
    }

    // ---- โหมดทีม: ผู้ครองคอร์ทว่าง (รอคู่แข่งจากคิว) ----
    function freeHolderNote(court) {
      const hd = tq.holders.get(court);
      if (!hd) return null;
      return h('div', { class: 'row' },
        h('span', { class: 'pill small ok' }, holderText(court, hd.streak)),
        h('span', { class: 'small' }, team(hd.team.players)));
    }

    // ---- โหมดทีม: ทีมของฉัน ----
    function myTeamCard() {
      const myTeam = teamOf(teams, myId);
      const away = me.status !== 'arrived' ? AWAY_TEXT[me.status] || AWAY_TEXT.signed : null;
      const st = myTeam ? teamState(myTeam, tq, games) : null;
      // ทีมไม่พร้อม → บอกว่าใคร (ฉัน/คู่) พัก/กลับ/ยังไม่มา
      const who = st?.kind === 'unready'
        ? myTeam.players
          .map((id) => {
            const p = q.people.get(id);
            const who = id === myId ? 'ฉัน' : (p?.name || entries.find((e) => e.id === id)?.name || '?');
            // ไม่อยู่ใน q.people = ยกเลิกลงชื่อแล้ว (ถูกกรองออกตอน buildQueue)
            if (!p) return `${who} ยกเลิกแล้ว`;
            if (p.status === 'arrived') return null;
            return `${who}${AWAY_WORD[p.status] ? ` ${AWAY_WORD[p.status]}` : ''}`;
          })
          .filter(Boolean)
          .join(', ')
        : '';
      return h('div', { class: 'card stack' },
        h('strong', {}, 'ทีมของฉัน'),
        away ? h('p', { style: 'margin:0' }, h('strong', {}, me.name), ' · ', away) : null,
        myTeam
          ? h('div', { class: 'row between' },
              h('span', {}, team(myTeam.players)),
              h('span', { class: 'row' }, teamStatePill(st),
                h('span', { class: 'muted small' }, teamGamesText(myTeam, games))))
          : h('p', { class: 'muted', style: 'margin:0' }, away ? 'ยังไม่มีทีม' : 'ยังไม่มีทีม — แจ้ง admin'),
        who ? h('p', { class: 'muted small', style: 'margin:0' }, `ไม่พร้อม: ${who}`) : null);
    }

    // ---- โหมดทีม: คิวทีม ----
    function teamQueueCard() {
      const myTeamId = teamOf(teams, myId)?.id;
      return h('div', { class: 'card' },
        h('strong', {}, `คิวทีม (${tq.waiting.length})`),
        tq.waiting.length
          ? h('ol', { class: 'list roster-list' }, tq.waiting.map((t, i) => h('li', { class: `roster-row${t.id === myTeamId ? ' me' : ''}` },
              h('span', { class: 'idx' }, `${i + 1}.`),
              h('span', { class: 'grow team-people' }, t.players.map((id) => personTag(name(id), members.get(id), { me: id === myId }))),
              h('span', { class: 'muted small' }, teamGamesText(t, games)))))
          : h('p', { class: 'muted small', style: 'margin:4px 0 0' }, 'ไม่มีทีมรอ'),
        tq.unpaired.length
          ? h('p', { class: 'muted small', style: 'margin:8px 0 0' }, `รอคู่: ${tq.unpaired.map(name).join(', ')}`)
          : null,
        q.resting.length
          ? h('p', { class: 'muted small', style: 'margin:8px 0 0' }, [icon('coffee'), `พัก: ${q.resting.map((p) => p.name).join(', ')}`])
          : null,
      );
    }

    // ---- คอร์ท ----
    const playingByCourt = new Map(q.playing.map((g) => [g.court, g]));
    const courts = [...(session.courts || [])].sort((a, b) => a.id - b.id).map((c) => {
      const g = playingByCourt.get(c.id);
      if (!g) {
        return h('div', { class: 'card court-card' },
          h('div', { class: 'row between' },
            h('strong', {}, `คอร์ท ${c.id}`),
            h('span', { class: `pill ${c.active ? 'warn' : ''}` }, c.active ? 'ว่าง' : 'ปิด')),
          courtDiagram({ message: c.active ? 'รอ admin จัดคู่ถัดไป' : 'ปิดคอร์ทนี้อยู่', closed: !c.active }),
          teamsMode && c.active ? freeHolderNote(c.id) : null);
      }
      const inGame = [...g.teamA, ...g.teamB].includes(myId);
      return h('div', { class: `card court-card${inGame ? ' my-game' : ''}` },
        h('div', { class: 'row between' },
          h('strong', {}, `คอร์ท ${c.id}`),
          gameClock(g.startedAt)),
        courtDiagram({ teamA: g.teamA, teamB: g.teamB, nameOf: name, myId }),
        teamsMode ? playingHolderNote(g, teams, games, name) : null,
        inGame || isAdmin
          ? h('button', { class: 'btn block', type: 'button', disabled: busy, onclick: () => finish(g, teamText) }, [icon('check'), 'จบเกม'])
          : null,
      );
    });

    // ---- คู่ถัดไป (คาดการณ์ — admin อาจสลับคน) ----
    const next = suggestNextGame(q.available, games);
    // คู่ที่เสนอไม่ใช่ 4 คนแรกของคิว → บอกเหตุผล (กันคนในคิวสงสัยว่าทำไมถูกข้าม)
    const skipsQueue = (g) => {
      const first4 = new Set(q.available.slice(0, 4).map((p) => p.id));
      return [...g.teamA, ...g.teamB].some((p) => !first4.has(p.id));
    };
    const nextCard = h('div', { class: 'card stack' },
      h('div', { class: 'row between' },
        h('strong', {}, 'คู่ถัดไป'),
        h('span', { class: 'muted small' }, freeCourts(session, games).length ? '(คาดการณ์ · รอ admin ยืนยัน)' : '(คาดการณ์)')),
      next
        ? h('div', { class: 'matchup' },
            teamRow('a', next.teamA.map((p) => p.id)), h('div', { class: 'vs', 'aria-hidden': 'true' }, 'VS'),
            teamRow('b', next.teamB.map((p) => p.id)),
            skipsQueue(next) ? h('p', { class: 'muted small matchup-note' }, 'จับคู่ตามระดับมือให้สูสี — อาจไม่ตรงลำดับคิว') : null)
        : h('p', { class: 'muted', style: 'margin:0' }, `รอคนเพิ่ม (ว่าง ${q.available.length} คน ต้องมี 4)`));

    // ---- คนรอ ----
    const waiting = h('div', { class: 'card' },
      h('strong', {}, `รอคิว (${q.available.length})`),
      q.available.length
        ? h('ol', { class: 'list roster-list' }, q.available.map((p, i) => h('li', { class: `roster-row${p.id === myId ? ' me' : ''}` },
            h('span', { class: 'idx' }, `${i + 1}.`),
            h('span', { class: 'grow' }, personTag(p.name, members.get(p.id)), ' ', h('span', { class: 'pill small' }, LEVELS[p.level] || '-')),
            h('span', { class: 'muted small' }, `${p.gamesPlayed} เกม · รอ ${formatElapsed(since(p.waitSince))}`))))
        : h('p', { class: 'muted small', style: 'margin:4px 0 0' }, 'ไม่มีคนรอ'),
      q.available.length
        ? levelLegend()
        : null,
      q.resting.length
        ? h('p', { class: 'muted small', style: 'margin:8px 0 0' }, [icon('coffee'), `พัก: ${q.resting.map((p) => p.name).join(', ')}`])
        : null,
    );

    const done = games.filter((g) => g.status === 'done').length;
    render(el,
      h('h1', {}, [icon('shuttle'), 'คิวสด']),
      h('p', { class: 'muted', style: 'margin-top:-6px' }, `${sessionSummary(session)} · จบไปแล้ว ${done} เกม`),
      // หน้าลงชื่อ / สถิติ อยู่ในแถบเมนูล่างแล้ว (ขั้น 6)
      isAdmin ? h('div', { class: 'row', style: 'margin-bottom:12px' },
        h('a', { class: 'btn small secondary', href: `#/admin/s/${sid}/queue` }, 'จัดคิว (admin)')) : null,
      teamsMode ? (me ? myTeamCard() : null) : mine,
      courts,
      shuttleCard(session),
      teamsMode ? teamQueueCard() : nextCard,
      teamsMode ? null : waiting,
      gameHistory(games, name, { myId, open: historyOpen, onToggle: (v) => { historyOpen = v; } }),
    );
  }
  draw();

  return afterSignIn(() => {
    const onError = (err) => toast('โหลดข้อมูลไม่สำเร็จ: ' + err.message, 'error');
    const stops = [
      watchSession(sid, (s) => {
        session = s;
        if (s) {
          gid = groupIdOf(s); myId = getMyMemberId(gid); setCurrentGroup(gid);
          stopMembers ??= watchMembers(gid, (list) => { members = new Map(list.map((m) => [m.id, m])); draw(); },
            (err) => console.warn('โหลดรูปโปรไฟล์ไม่สำเร็จ:', err));
        }
        draw();
      }, onError),
      watchEntries(sid, (list) => { entries = list; draw(); }, onError),
      watchGames(sid, (list) => { games = list; draw(); }, onError),
    ];
    const timer = setInterval(draw, 30000); // อัปเดตเวลา
    const stopState = subscribe(() => draw()); // สิทธิ์ admin มาทีหลังได้
    return () => { stops.forEach((s) => s()); stopMembers?.(); clearInterval(timer); stopState(); };
  });
}
