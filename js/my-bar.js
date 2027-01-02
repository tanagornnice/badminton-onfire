// แถบสถานะของฉันเหนือเมนูล่าง (pure — ทดสอบใน Node ได้): ตัวเลขใหญ่ + ข้อความ + ปุ่มหลัก 1 ปุ่ม
// myBar = คิวสด, signBar = ลงชื่อ, payBar = จ่ายเงิน — วาดด้วย js/views/mebar.js
import { buildQueue, canSelfCheckIn, freeCourts } from './queue-state.js';
import { splitRoster, toMillis } from './roster.js';
import { suggestNextGame, pairingOf } from './pairing.js';
import { teamOf, teamQueue, teamState, MAX_STREAK } from './team-queue.js';
import { formatBaht } from './cost.js';
import { courtLabel } from './courts.js';

const CALL_MS = 2 * 60000;   // เพิ่งถูกเรียก: บอกให้ลงคอร์ทก่อน แล้วค่อยเปลี่ยนเป็น "กำลังเล่น"
const AWAY_WORD = { resting: 'พัก', left: 'กลับแล้ว', signed: 'ยังไม่มา' };

/** ชื่อคู่ของฉันในเกม */
export function partnerIn(game, myId, nameOf) {
  const side = [game.teamA, game.teamB].find((t) => t.includes(myId)) ?? [];
  return side.filter((id) => id !== myId).map((id) => nameOf(id) || '?').join(' + ') || '?';
}

/**
 * @param {{myId:string|null, q:object, games:Array, session:object, confirmedIds:Set<string>,
 *          teams?:Array, tq?:object|null}} ctx  tq = เฉพาะโหมดทีม
 * @returns {{big:string|null, title:string, sub:string,
 *            action:'finish'|'rest'|'resume'|'checkin'|'bill'|null} | null}  null = ไม่ต้องมีแถบ
 */
export function myBar({ myId, q, games, session, confirmedIds, teams = [], tq = null }) {
  const me = myId ? q.people.get(myId) : null;
  if (!me) return null;
  const played = `เล่นแล้ว ${me.gamesPlayed} เกม`;
  const bar = (title, sub, action = null, big = null) => ({ big, title, sub, action });

  if (me.busy) {
    const game = games.find((g) => g.id === me.gameId && g.status === 'playing');
    if (!game) return bar('กำลังเล่น', played);
    const called = Date.now() - toMillis(game.startedAt) < CALL_MS && game.startedAt != null;
    return bar(called ? `ลง${courtLabel(session, game.court)} ได้เลย` : `กำลังเล่น ${courtLabel(session, game.court)}`, `คู่กับ ${partnerIn(game, myId, (id) => q.people.get(id)?.name)}`, 'finish');
  }
  if (session.status !== 'open') return bar('รอบนี้ปิดแล้ว', played, session.perHead != null ? 'bill' : null);
  if (me.status === 'resting') return bar('พักอยู่', 'ไม่ถูกจัดลงเกม', 'resume');
  if (me.status === 'left') return bar('กลับบ้านแล้ว', played, 'checkin');
  if (me.status !== 'arrived') {
    return canSelfCheckIn(me, confirmedIds)
      ? bar('ยังไม่ได้เข้าคิว', 'ถึงสนามแล้วกดปุ่มนี้', 'checkin')
      : bar('อยู่ในรายชื่อสำรอง', 'ถึงสนามแล้ว แจ้งแอดมิน');
  }
  if (!tq) {
    const pos = q.available.findIndex((p) => p.id === myId);
    // ลำดับในคิวไม่ใช่ลำดับลงเล่น (จับคู่ตามระดับมือด้วย) → บอกตรง ๆ ว่าอยู่คู่ถัดไปหรือยัง
    const next = suggestNextGame(q.available, games, pairingOf(session));
    const mine = next && [next.teamA, next.teamB].find((t) => t.some((p) => p.id === myId));
    if (mine) return bar('คุณอยู่คู่ถัดไป', `คาดว่าคู่กับ ${mine.find((p) => p.id !== myId).name}`, 'rest');
    return bar('รอคิวอยู่', next ? `ยังไม่ใช่คู่ถัดไป · รอ ${q.available.length} คน` : `รอให้ครบ 4 คน ตอนนี้มี ${q.available.length}`, 'rest', String(pos + 1));
  }

  // ---- โหมดทีมคงที่ ----
  const team = teamOf(teams, myId);
  if (!team) return bar('ยังไม่มีทีม', 'แจ้งแอดมินให้จัดทีม', 'rest');
  const title = `ทีม ${team.players.map((id) => q.people.get(id)?.name || '?').join(' + ')}`;
  const st = teamState(team, tq, games);
  if (st.kind === 'waiting') return bar(title, `รอคิว จาก ${tq.waiting.length} ทีม`, 'rest', String(st.pos));
  if (st.kind === 'holder') return bar(title, `ครอง${courtLabel(session, st.court)} · ชนะติด ${st.streak}/${MAX_STREAK}`, 'rest');
  if (st.kind === 'playing') return bar(title, `คู่ของคุณกำลังเล่น${courtLabel(session, st.court)}`, 'rest');
  // ไม่อยู่ใน q.people = ยกเลิกลงชื่อแล้ว (ถูกกรองออกก่อน buildQueue)
  const who = team.players.filter((id) => id !== myId).map((id) => {
    const p = q.people.get(id);
    if (!p) return 'คู่ของคุณยกเลิกแล้ว';
    return AWAY_WORD[p.status] ? `${p.name} ${AWAY_WORD[p.status]}` : null;
  }).filter(Boolean).join(', ');
  return bar(title, who ? `ยังไม่พร้อม: ${who}` : 'ยังไม่พร้อม', 'rest');
}

/**
 * หน้าลงชื่อ: ลงชื่อ → มาถึงแล้ว → (มาถึงแล้ว = แถบเดียวกับคิวสด) → ดูยอด
 * @param {{me:{id:string,name:string}|null, entries:Array, games:Array, session:object, waited?:boolean}} ctx
 *   waited = เคยเป็นสำรองของรอบนี้ (js/waited.js)
 */
export function signBar({ me, entries, games, session, waited = false }) {
  if (!me) return null;
  const bar = (title, sub, action = null) => ({ big: null, title, sub, action });
  if (session.status !== 'open') {
    return session.perHead != null
      ? bar('รอบนี้ปิดแล้ว', `คนละ ${formatBaht(session.perHead)} บาท`, 'bill')
      : bar('รอบนี้ปิดแล้ว', 'ยังไม่มียอด');
  }
  const { confirmed, waitlist, full } = splitRoster(entries, session.capacity);
  const entry = entries.find((e) => e.id === me.id);
  if (!entry || entry.status === 'cancelled') {
    return bar(`${me.name} ${entry ? 'ยกเลิกไปแล้ว' : 'ยังไม่ได้ลงชื่อ'}`,
      full ? `เต็มแล้ว จะเป็นสำรองลำดับที่ ${waitlist.length + 1}` : `จะได้ลำดับที่ ${confirmed.length + 1}`, 'signup');
  }
  if (entry.status === 'signed') {
    const i = confirmed.findIndex((e) => e.id === me.id);
    if (i >= 0 && waited) return bar('คุณได้ที่แล้ว', `เลื่อนจากสำรอง · ลำดับที่ ${i + 1}`, 'checkin');
    return i >= 0 ? bar('ได้ที่แล้ว', `ลำดับที่ ${i + 1}`, 'checkin')
      : bar(`สำรองลำดับที่ ${waitlist.findIndex((e) => e.id === me.id) + 1}`, 'ถ้าถึงสนามแล้ว แจ้งแอดมิน');
  }
  const q = buildQueue(entries.filter((e) => e.status !== 'cancelled'), games);
  const teams = session.queueMode === 'teams' ? (session.teams || []) : null;
  const b = myBar({
    myId: me.id, q, games, session, confirmedIds: new Set(confirmed.map((e) => e.id)),
    teams: teams || [], tq: teams ? teamQueue(teams, q.people, games, freeCourts(session, games)) : null,
  });
  return b.action === 'finish' ? { ...b, action: 'queue' } : b;
}

/** หน้าจ่ายเงิน: me = entry ของฉันในกลุ่มคนที่ต้องจ่าย (ไม่มี / จ่ายแล้ว = ไม่มีแถบ) */
export function payBar(me) {
  if (!me || me.paid) return null;
  return me.paidClaimedAt != null
    ? { big: null, title: 'แจ้งโอนแล้ว', sub: 'รอแอดมินยืนยัน', action: 'unclaim' }
    : { big: null, title: 'โอนเสร็จแล้ว?', sub: 'แจ้งให้แอดมินยืนยัน', action: 'claim' };
}
