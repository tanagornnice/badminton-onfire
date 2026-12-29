// ชื่อคอร์ทที่แอดมินตั้งตามป้ายในสนาม (pure — ทดสอบใน Node ได้)
// เก็บที่ session.courts[i].name; id (1, 2) ยังเป็นตัวอ้างอิงของเกมและล็อกคอร์ท — ไม่มีชื่อ = แสดง id
export const COURT_NAME_MAX = 4;
export const COURT_FIELDS = ['คอร์ทแรก', 'คอร์ทที่สอง'];

const clean = (raw) => String(raw ?? '').trim().toUpperCase();
const byId = (a, b) => a.id - b.id;

/** ชื่อที่ใช้แสดง เช่น "5" */
export const courtName = (session, id) => clean(session?.courts?.find((c) => c.id === id)?.name) || String(id);

/** "คอร์ท 5" — ทุกหน้าใช้ตัวนี้ ไม่เขียนเลขคอร์ทตรง ๆ */
export const courtLabel = (session, id) => `คอร์ท ${courtName(session, id)}`;

/** ชื่อที่ตั้งไว้ของทุกคอร์ท เรียงตามเลขคอร์ท ('' = ยังไม่ตั้ง) */
export const courtNames = (session) => [...(session?.courts || [])].sort(byId).map((c) => clean(c.name));

/** ข้อความ error หรือ null; names เรียงตามเลขคอร์ท เว้นว่างได้ */
export function courtNameError(names) {
  const list = names.map(clean);
  for (const name of list) {
    if (name.length > COURT_NAME_MAX) return `ชื่อคอร์ทยาวเกิน ${COURT_NAME_MAX} ตัว`;
    if (!/^[\p{L}\p{M}\p{N}]*$/u.test(name)) return 'ชื่อคอร์ทใช้ได้เฉพาะตัวอักษรกับตัวเลข';
  }
  const shown = list.map((name, i) => name || String(i + 1));
  const twice = shown.find((name, i) => shown.indexOf(name) !== i);
  if (twice === undefined) return null;
  const blank = list.findIndex((name, i) => !name && shown[i] === twice);
  return blank < 0 ? `คอร์ท ${twice} ซ้ำกัน` : `${COURT_FIELDS[blank]}ที่เว้นว่างใช้เลข ${twice} อยู่ ใส่ชื่อคอร์ทนั้นด้วย`;
}

/** courts ชุดใหม่ที่ตั้งชื่อแล้ว (ค่าอื่นของคอร์ทอยู่ครบ, เว้นว่าง = ไม่มี field name) */
export function nameCourts(courts, names) {
  const order = [...courts].sort(byId);
  return courts.map((court) => {
    const { name: _, ...rest } = court;
    const name = clean(names[order.indexOf(court)]);
    return name ? { ...rest, name } : rest;
  });
}

/** คอร์ทของรอบใหม่ (เปิดทุกคอร์ท) */
export const newCourts = (count, names = []) =>
  nameCourts(Array.from({ length: Number(count) }, (_, i) => ({ id: i + 1, active: true })), names);

/** ชื่อคอร์ทครั้งล่าสุดของสนามนี้ (sessions เรียงใหม่ก่อน); ไม่เคยเล่นสนามนี้ = [] */
export function venueNames(sessions, venue) {
  const name = String(venue ?? '').trim();
  return name ? courtNames(sessions.find((s) => s.venue === name)) : [];
}
