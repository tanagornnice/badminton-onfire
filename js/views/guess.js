// ทายผลข้างสนาม: ช่องใต้สนาม + การ์ด "นักทายคืนนี้" (คิวสด), จำนวนคนทาย (จอข้างสนาม)
import { db, doc, setDoc, serverTimestamp } from '../firebase.js';
import { errorText } from '../error-text.js';
import { h, toast, needNet } from '../dom.js';
import { guessLeft, canGuess, splitOf, splitText, guessRows } from '../guesses.js';

const TOP = 3;

/** บันทึกคำทาย (rules ตรวจซ้ำ: เวลา, คนในเกม, รอบเปิด) */
export async function saveGuess(sid, memberId, game, side) {
  if (needNet()) return;
  const closed = () => toast('ปิดทายเกมนี้แล้ว', 'error');
  if (!guessLeft(game, Date.now())) return closed();
  try {
    await setDoc(doc(db, 'sessions', sid, 'guesses', memberId), { picks: { [game.id]: side }, last: game.id, at: serverTimestamp() }, { merge: true });
  } catch (err) {
    console.error(err);
    if (err?.code === 'permission-denied') closed(); else toast('ไม่สำเร็จ: ' + errorText(err), 'error');
  }
}

/** "คนทาย บน 5 · ล่าง 3" (ฝั่งในรูปสนาม; flip = ทีม A อยู่ล่าง) หลังปิดทาย — ไม่มีคนทาย/ยังไม่ปิด = null */
export function splitLine(guesses, game, cls = 'guess-line', flip = false) {
  if (!guesses || guessLeft(game, Date.now())) return null;
  const text = splitText(splitOf(guesses, game.id), flip);
  return text ? h('p', { class: cls }, h('span', {}, 'คนทาย'), ' ', h('span', {}, text)) : null;
}

/**
 * ช่องใต้สนามของเกมที่กำลังเล่น
 * @param {{guesses:Array|null, game, me:object|undefined, court:string, nameOf:(id)=>string, onPick:(side:'A'|'B')=>void, flip?:boolean}} o guesses null = ยังโหลดไม่ได้
 */
export function guessBox({ guesses, game, me, court, nameOf, onPick, flip = false }) {
  if (!guesses) return null;
  const left = guessLeft(game, Date.now());
  const mine = me && guesses.find((g) => g.id === me.id)?.picks?.[game.id];
  const team = { A: game.teamA, B: game.teamB };
  // ตัดบรรทัดระหว่างชื่อ ไม่ตัดกลางชื่อ
  const teamText = (ids) => ids.flatMap((id, i) => [i ? ' ' : null, h('span', {}, `${i ? '+ ' : ''}${nameOf(id)}`)]);
  const n = splitOf(guesses, game.id);
  const myLine = mine ? h('p', { class: 'guess-line' }, h('span', {}, 'คุณทาย'), ' ', teamText(team[mine]), ' ', h('span', {}, `ฝั่งนี้ ${n[mine]} จาก ${n.A + n.B} คน`)) : null;
  if (!left) return myLine ?? splitLine(guesses, game, undefined, flip);
  if (!canGuess(me, game)) return null;
  const btn = (side) => h('button', {
    class: `guess-btn${mine === side ? ' on' : ''}`, type: 'button', 'aria-pressed': String(mine === side),
    onclick: () => { if (mine !== side) onPick(side); },
  }, teamText(team[side]));
  return h('div', { class: 'guess', role: 'group', 'aria-label': `ทายผล${court}` },
    h('p', { class: 'guess-head' }, h('b', {}, 'ใครจะชนะ?'), ' ', h('span', {}, `ทายได้อีก ${Math.ceil(left / 60_000)} นาที`)),
    btn('A'), btn('B'), mine ? h('p', { class: 'guess-line' }, `ฝั่งที่คุณทาย ${n[mine]} จาก ${n.A + n.B} คน`) : null);
}

/** การ์ดอันดับนักทายของรอบ: 3 อันดับแรก + แถวของฉัน */
export function guessBoard(guesses, games, names, myId) {
  const rows = guessRows(guesses || [], games, names).map((r, i) => ({ ...r, i }));
  const shown = rows.filter((r) => r.i < TOP || r.id === myId);
  if (!shown.length) return null;
  return h('section', { class: 'card', 'data-flip': 's-guess' },
    h('h2', {}, 'นักทายคืนนี้'),
    h('ol', { class: 'list roster-list' }, shown.map((r) => h('li', { class: `roster-row${r.id === myId ? ' me' : ''}` },
      h('span', { class: 'idx' }, String(r.i + 1)), h('span', { class: 'grow' }, h('span', { class: 'name' }, r.name)),
      h('span', { class: 'muted small' }, `ถูก ${r.right} จาก ${r.total}`)))));
}
