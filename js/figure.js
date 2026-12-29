// ตัวในสนามของสมาชิก (members/{id}.figure) — เจ้าของชื่อหรือแอดมินเลือกเอง แอปไม่เดาจากชื่อ (pure — ทดสอบใน Node ได้)
// ค่าที่ยอมรับต้องตรงกับ firestore.rules

export const FIGURES = { f: 'หญิง', m: 'ชาย' };
const DEFAULT = 'm';   // ยังไม่เลือก และแขก

export const hasFigure = (member) => Object.hasOwn(FIGURES, member?.figure ?? '');
export const figureOf = (member) => (hasFigure(member) ? member.figure : DEFAULT);

/**
 * 3 อันดับแรกที่ยืนบนหัวหน้าสถิติ — เฉพาะคนที่มีแต้ม
 * @param {Array<{id:string, points:number|null}>} rows เรียงแล้วจาก statsRows
 * @param {Map<string, object>} members
 */
export const podium = (rows, myId, members) => rows.slice(0, 3).filter((r) => r.points > 0)
  .map((r, i) => ({ place: i + 1, id: r.id, figure: figureOf(members.get(r.id)), me: r.id === myId }));

/** ชื่อภาพ: o = ส้ม (ฉันเท่านั้น), w = ขาว, n = น้ำเงิน */
export const podiumArt = ({ place, figure, me }) => `pod-${place}-${figure}-${me ? 'o' : place === 3 ? 'n' : 'w'}`;
export const meArt = (figure, me) => `me-${figure}-${me ? 'o' : 'w'}`;

// การ์ดแชร์: ทุกคนเห็นรูปเดียวกัน จึงไม่มีเสื้อส้ม

/** ตัวเด็ดของคืน (ได้ร่วมกันหลายคน = 2 คนแรก) */
export const starArt = (ids, members) => ids.slice(0, 2).map((id) => meArt(figureOf(members.get(id)), false));

/**
 * สรุปเดือน: คนชนะเยอะสุดดีใจ, คนมาบ่อยสุดที่ยังไม่ได้ขึ้นยืนข้าง ๆ
 * @param {{wins:{ids,names}|null, visits:{ids,names}|null}} facts จาก monthFacts
 */
export function monthCast({ wins, visits }, members) {
  const one = (top, i, place) => (top?.ids[i] == null ? null
    : { name: top.names[i], art: podiumArt({ place, figure: figureOf(members.get(top.ids[i])), me: false }) });
  const other = visits ? visits.ids.findIndex((id) => !wins?.ids.includes(id)) : -1;
  return [one(wins, 0, 1), one(visits, other, 3)].filter(Boolean);
}
