// เรียงชื่อแบบไทย และเข้าใจตัวเลขในชื่อ (คน2 มาก่อน คน10)
const thai = new Intl.Collator('th', { numeric: true });

/** ใช้กับ sort ของรายการที่มี name */
export const byThaiName = (a, b) => thai.compare(a.name, b.name);

/** ยาวจนป้ายชื่อต้องใช้ตัวเล็ก — สระบน–ล่างและวรรณยุกต์ไม่กินที่ */
export const isLongName = (name) => name.replace(/[\u0e31\u0e34-\u0e3a\u0e47-\u0e4e]/g, '').length > 8;
