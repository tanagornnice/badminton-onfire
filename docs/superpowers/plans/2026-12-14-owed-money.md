# ค้างจ่ายข้ามรอบ Implementation Plan

**Spec:** `docs/superpowers/specs/2026-12-14-owed-money-design.md` · ห้าม commit/push จนกว่าผู้ใช้สั่ง · SW → v22 · ไฟล์ใหม่ใส่ SHELL

### Task 1: `js/owed.js` (pure) + `tests/owed.test.js`
- `recentClosed(sessions, gid, n = 10)` → รอบปิดแล้ว + มี perHead ของก๊วนนั้น เรียงวันที่ใหม่ → เก่า, ตัด n
- `owedItem(session, entry)` → `null` | `{ sid, date, amount, claimed }` ตามนิยามใน spec
- `owedByPerson(list: {session, entries}[])` → `[{ id, name, total, items }]` เรียง total มาก → น้อย, ชื่อ
- `formatOwedSummary(groupName, rows)` → ข้อความ LINE (ไม่มีคนค้าง → "ไม่มียอดค้างจ่าย ✅")
- tests: ค้าง/ไม่ค้างทุกเงื่อนไข (paid, cancelled, ไม่มา, perHead null, รอบเปิด), claimed, รวมหลายรอบ, ทศนิยมสตางค์ (0.5+0.25), กรองก๊วน, ตัด 10

### Task 2: อ่านข้อมูล `js/owed-data.js`
- `loadRecentClosed(gid)` → sessions (orderBy createdAt desc limit 30 → recentClosed)
- `loadMyOwed(gid, memberId, exceptSid)` → owedItem[]
- `loadOwedByPerson(gid)` → owedByPerson rows

### Task 3: UI
- `js/views/bill.js`: การ์ด "ค้างจ่ายจากรอบก่อน" (ลิงก์ `#/s/:sid/bill`), โหลดครั้งเดียวต่อการเปิดหน้า
- `js/views/admin.js` (หน้าก๊วน): ส่วน "ยอดค้างจ่าย" (พับได้, โหลดเมื่อกดเปิด) + `shareLineButton(formatOwedSummary)`
- ตรวจ: unit test ผ่าน + เบราว์เซอร์มือถือ (seed รอบปิดที่มีคนค้าง)
