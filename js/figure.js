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
