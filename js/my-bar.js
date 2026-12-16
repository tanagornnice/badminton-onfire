// แถบสถานะของฉันเหนือเมนูล่าง (pure — ทดสอบใน Node ได้): ตัวเลขใหญ่ + ข้อความ + ปุ่มหลัก 1 ปุ่ม
// myBar = คิวสด, signBar = ลงชื่อ, payBar = จ่ายเงิน — วาดด้วย js/views/mebar.js
import { buildQueue, canSelfCheckIn, freeCourts } from './queue-state.js';
import { splitRoster } from './roster.js';
import { teamOf, teamQueue, teamState, MAX_STREAK } from './team-queue.js';
import { formatBaht } from './cost.js';

const AWAY_WORD = { resting: 'พัก', left: 'กลับแล้ว', signed: 'ยังไม่มา' };

/**
 * @param {{myId:string|null, q:object, games:Array, session:object, confirmedIds:Set<string>,
 *          teams?:Array, tq?:object|null}} ctx  tq = เฉพาะโหมดทีม
 * @returns {{big:string|null, title:string, sub:string,
 *            action:'finish'|'rest'|'resume'|'checkin'|null} | null}  null = ไม่ต้องมีแถบ
 */
export function myBar({ myId, q, games, session, confirmedIds, teams = [], tq = null }) {
  const me = myId ? q.people.get(myId) : null;
  if (!me) return null;
  const played = `เล่นแล้ว ${me.gamesPlayed} เกม`;
  const bar = (title, sub, action = null, big = null) => ({ big, title, sub, action });

  if (me.busy) {
    const game = games.find((g) => g.id === me.gameId && g.status === 'playing');
    return game ? bar(`กำลังเล่น คอร์ท ${game.court}`, played, 'finish') : bar('กำลังเล่น', played);
  }
  if (session.status !== 'open') return bar('รอบนี้ปิดแล้ว', played);
  if (me.status === 'resting') return bar('พักอยู่', 'ไม่ถูกจัดลงเกม', 'resume');
  if (me.status === 'left') return bar('กลับบ้านแล้ว', played, 'checkin');
  if (me.status !== 'arrived') {
    return canSelfCheckIn(me, confirmedIds)
      ? bar('ยังไม่ได้เข้าคิว', 'ถึงสนามแล้วกดปุ่มนี้', 'checkin')
      : bar('อยู่ในรายชื่อสำรอง', 'ถึงสนามแล้ว แจ้ง admin');
  }
  if (!tq) {
    const pos = q.available.findIndex((p) => p.id === myId);
    return bar('รอคิวอยู่', `จาก ${q.available.length} คน · ${played}`, 'rest', String(pos + 1));
  }

  // ---- โหมดทีมคงที่ ----
  const team = teamOf(teams, myId);
  if (!team) return bar('ยังไม่มีทีม', 'แจ้ง admin ให้จัดทีม', 'rest');
  const title = `ทีม ${team.players.map((id) => q.people.get(id)?.name || '?').join(' + ')}`;
  const st = teamState(team, tq, games);
  if (st.kind === 'waiting') return bar(title, `รอคิว จาก ${tq.waiting.length} ทีม`, 'rest', String(st.pos));
  if (st.kind === 'holder') return bar(title, `ครองคอร์ท ${st.court} · ชนะติด ${st.streak}/${MAX_STREAK}`, 'rest');
  if (st.kind === 'playing') return bar(title, `คู่ของคุณกำลังเล่นคอร์ท ${st.court}`, 'rest');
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
 * @param {{me:{id:string,name:string}|null, entries:Array, games:Array, session:object}} ctx
 */
export function signBar({ me, entries, games, session }) {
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
    return i >= 0 ? bar('ได้ที่แล้ว', `ลำดับที่ ${i + 1}`, 'checkin')
      : bar(`สำรองลำดับที่ ${waitlist.findIndex((e) => e.id === me.id) + 1}`, 'ถ้าถึงสนามแล้ว แจ้ง admin');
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
    ? { big: null, title: 'แจ้งโอนแล้ว', sub: 'รอ admin ยืนยัน', action: 'unclaim' }
    : { big: null, title: 'โอนเสร็จแล้ว?', sub: 'แจ้งให้ admin ยืนยัน', action: 'claim' };
}
