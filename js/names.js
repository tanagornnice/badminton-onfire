// เรียงชื่อแบบไทย และเข้าใจตัวเลขในชื่อ (คน2 มาก่อน คน10)
const thai = new Intl.Collator('th', { numeric: true });

/** ใช้กับ sort ของรายการที่มี name */
export const byThaiName = (a, b) => thai.compare(a.name, b.name);
