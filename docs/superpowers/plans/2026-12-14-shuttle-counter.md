# ตัวนับลูกขนไก่ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ใครในสนามก็กด +1/−1 ลูกได้ (นับรวมทั้งรอบ) เห็นยอดสดทุกเครื่อง และยอดไปเติมช่อง "จำนวนลูก" ตอนปิดรอบ

**Architecture:** เก็บ `shuttlesUsed` + `shuttleLast` ในเอกสาร `sessions/{sid}` (ทุกหน้าฟังอยู่แล้ว) เขียนด้วย `increment(±1)`. ตรรกะแสดงผลเป็น pure function ใน `js/shuttle.js`; การเขียนอยู่ใน `js/shuttle-data.js`; การ์ด UI ใน `js/views/shuttle.js` ใช้ทั้งหน้าคิวสดและหน้าจัดคิว

**Tech Stack:** vanilla JS ES modules, Firestore (modular SDK `increment`, `serverTimestamp`), Firestore rules + emulator, `node --test`

**Spec:** `docs/superpowers/specs/2026-12-14-shuttle-counter-design.md`

## Global Constraints

- **ห้าม commit / push / deploy rules จนกว่าผู้ใช้สั่ง**; ตอน push จริง: deploy rules ก่อน push
- `shuttlesUsed`: int, 0 ≤ ค่า ≤ 1000 (ไม่มี field = 0); `shuttleLast`: `{ by: uid, name: string ≤ 30, delta: 1 | -1, at: เวลา server }`
- สมาชิก (ไม่ใช่ admin) แก้ได้เฉพาะ 2 field นี้ เมื่อ `status == 'open'`, ทีละ ±1 เท่านั้น
- ปุ่ม ≥ 44px; ข้อความไทย; ห้ามใช้ชื่อสมาชิกจริงใน test (ใช้ ผู้เล่น1…)
- ไฟล์ใหม่ใน `js/` ต้องเพิ่มใน `SHELL` ของ `sw.js`; bump `CACHE` → `badminton-shell-v21`
- rules test อย่ารันกับ dev emulator ที่มีข้อมูลทดสอบ (จะถูกล้าง) — ถ้าจำเป็นต้องรัน ให้ seed ใหม่หลังรัน

## Review Focus

1. สองคนกด +1 พร้อมกัน → ยอดต้องเพิ่ม 2 (ไม่ทับกัน) — ใช้ `increment` (Task 2 rules test `two increments`)
2. รอบเก่าที่ไม่มี field `shuttlesUsed` → แสดง 0, กด +1 ได้ (ค่าเดิมนับเป็น 0) (Task 1 `shuttleCount missing` + Task 2 `first increment`)
3. กด −1 ตอนยอด 0 → ปุ่มปิด และ rules ปฏิเสธถ้าส่งมา (Task 1 `canDecrement` + Task 2 `no negative`)
4. รอบปิดแล้ว → สมาชิกเขียนไม่ได้, การ์ดซ่อนปุ่ม (Task 2 `closed session`)
5. ฟอร์มปิดรอบที่ admin กรอกจำนวนลูกเองแล้ว → ไม่เขียนทับด้วยตัวนับ (Task 1 `prefill keeps typed value`)

---

### Task 1: ตรรกะแสดงผล (pure)

**Files:**
- Create: `js/shuttle.js`, `tests/shuttle.test.js`
- Modify: `package.json` (เพิ่ม `tests/shuttle.test.js` ใน `test:unit`)

**Interfaces — Produces:**
- `SHUTTLE_MAX = 1000`
- `shuttleCount(session) -> number` — `session?.shuttlesUsed` ถ้าเป็น int ≥ 0 ไม่งั้น 0
- `canDecrement(session) -> boolean` — `shuttleCount > 0`
- `canIncrement(session) -> boolean` — `shuttleCount < SHUTTLE_MAX`
- `shuttleLastText(last, nowMs) -> string | null` — `"ล่าสุด: <name> +1 · <ago>"` / `"−1"`; ago: < 1 นาที `"เมื่อสักครู่"`, < 60 นาที `"N นาทีก่อน"`, ไม่งั้น `"HH:MM"` (th-TH, Asia/Bangkok); `at` อ่านด้วย `toMillis` จาก `js/roster.js`; `last` ไม่มี/at ยังเป็น null → ใช้ "เมื่อสักครู่"; `last` null → null
- `prefillShuttleCount(currentValue, session) -> string` — currentValue ไม่ว่าง → คืนค่าเดิม; ว่างและ `shuttleCount > 0` → `String(count)`; ไม่งั้น `''`

- [ ] **Step 1: test ที่ fail** (`tests/shuttle.test.js`)
  - `shuttleCount missing` : `shuttleCount({})`→0, `({shuttlesUsed: 3})`→3, `({shuttlesUsed: -1})`→0, `({shuttlesUsed: '3'})`→0, `(null)`→0
  - `canDecrement/canIncrement` : 0 → dec false; 1 → dec true; 1000 → inc false
  - `shuttleLastText` : `({name:'ผู้เล่น3', delta:1, at: now-30_000}, now)` → `'ล่าสุด: ผู้เล่น3 +1 · เมื่อสักครู่'`; delta −1, at now−5 นาที → `'ล่าสุด: ผู้เล่น3 −1 · 5 นาทีก่อน'`; `(null, now)` → null
  - `prefill keeps typed value` : `('8', {shuttlesUsed: 12})`→'8'; `('', {shuttlesUsed: 12})`→'12'; `('', {})`→''; `('  ', {shuttlesUsed: 2})`→'2'
- [ ] **Step 2:** `npm run test:unit` — Expected: FAIL (module not found)
- [ ] **Step 3:** implement `js/shuttle.js` (pure, import แค่ `toMillis`)
- [ ] **Step 4:** `npm run test:unit` — Expected: pass ทั้งหมด
- [ ] **Step 5:** หยุด — ห้าม commit

### Task 2: Firestore rules

**Files:** Modify `firestore.rules`, `tests/rules.test.js`

- [ ] **Step 1: test ที่ fail** — describe `'ตัวนับลูก'` (ใช้ `increment` จาก `firebase/firestore`; anon = สมาชิก):
  - `first increment`: anon `updateDoc(s1, {shuttlesUsed: increment(1), shuttleLast: {by:'anon1', name:'ผู้เล่น1', delta:1, at: serverTimestamp()}})` → allow (รอบที่ไม่มี field)
  - `two increments`: +1 สองครั้งติดกัน → allow และอ่านได้ `shuttlesUsed == 2`
  - −1 จาก 2 → allow; `no negative`: −1 จาก 0 → deny
  - +2 ทีเดียว → deny; `delta` ไม่ตรงทิศ (+1 แต่ delta −1) → deny; `by` เป็น uid คนอื่น → deny; `at` ไม่ใช่ serverTimestamp → deny; name ยาว 31 → deny
  - anon แก้ `shuttlesUsed` พร้อม field อื่น (เช่น `capacity`) → deny
  - `closed session`: anon +1 บนรอบ `status: 'closed'` → deny
  - เกิน 1000 → deny
  - admin ตั้ง `shuttlesUsed: 5` ตรง ๆ → allow (เหมือนเดิม)
- [ ] **Step 2:** รัน rules test — Expected: test ใหม่ FAIL
- [ ] **Step 3:** ใน `match /sessions/{sid}` เพิ่มทางที่สอง: `|| (signedIn() && resource.data.status == 'open' && changedOnly(['shuttlesUsed','shuttleLast']) && shuttleBumpOk())` โดย `shuttleBumpOk()` ตรวจ: ค่าใหม่เป็น int 0..1000, ค่าใหม่ − ค่าเดิม (`resource.data.get('shuttlesUsed', 0)`) == `shuttleLast.delta` ∈ {1, −1}, `shuttleLast.by == request.auth.uid`, `name is string && size() <= 30`, `at == request.time`, `shuttleLast.keys().hasOnly(['by','name','delta','at'])`
- [ ] **Step 4:** รัน rules test — Expected: ผ่านทั้งหมด
- [ ] **Step 5:** หยุด — ห้าม commit / deploy

### Task 3: เขียนข้อมูล + การ์ด UI + ฟอร์มปิดรอบ

**Files:**
- Create: `js/shuttle-data.js`, `js/views/shuttle.js`
- Modify: `js/views/queue.js`, `js/views/admin-queue.js`, `js/views/admin-close.js`, `css/app.css`, `sw.js`

**Interfaces:**
- Consumes: Task 1 ทั้งหมด
- Produces:
  - `bumpShuttle(sid, delta: 1 | -1, { uid, name }) -> Promise` (`js/shuttle-data.js`) — `updateDoc(sessions/sid, { shuttlesUsed: increment(delta), shuttleLast: { by: uid, name: name.slice(0, 30), delta, at: serverTimestamp() } })`
  - `shuttleCard({ sid, session, who: () => {uid, name} }) -> HTMLElement` (`js/views/shuttle.js`) — หัว "ลูกขนไก่", ตัวเลข "<n> ลูก", ปุ่ม `−1` (`btn secondary`, disabled ถ้า !canDecrement) / `+1 ลูก` (`btn`), บรรทัด `shuttleLastText`; `session.status !== 'open'` → ไม่มีปุ่ม; ระหว่างเขียนปิดปุ่ม (กันกดรัว) แล้ว toast error ถ้าไม่สำเร็จ

- [ ] **Step 1:** `js/shuttle-data.js` + `js/views/shuttle.js` ตาม Interfaces
- [ ] **Step 2:** วางการ์ดใต้ส่วนคอร์ท: `queue.js` (ชื่อ = ชื่อสมาชิกที่ผูกเครื่องนี้ ไม่รู้ = "ใครสักคน") และ `admin-queue.js` (ชื่อ = ชื่อสมาชิกที่ผูกเครื่อง ไม่งั้น "admin")
- [ ] **Step 3:** `admin-close.js`: ตอนโหลดค่าเริ่ม `shuttleCount.value = prefillShuttleCount(shuttleCount.value, session)` (หลังเติมค่าจาก session.shuttleCount เดิม); ใต้ช่อง "จำนวนลูก" แสดง `จากตัวนับ: <n> ลูก` เมื่อ > 0
- [ ] **Step 4:** CSS การ์ด (ตัวเลขใหญ่ tabular-nums, ปุ่ม ≥44px) — ไม่ใช้แถบข้าง; `sw.js`: เพิ่ม 3 ไฟล์ใหม่ใน SHELL + CACHE `badminton-shell-v21`
- [ ] **Step 5: ตรวจ** `npm run test:unit` (รวม sw.test) ผ่าน; เบราว์เซอร์มือถือ 375px (`#/s/sT/queue`, `#/admin/s/sT/queue`, `#/admin/s/sT` พับ "จบคืนนี้"):
  - กด +1 สองครั้ง → 2 ลูก ทั้งสองหน้า + บรรทัดล่าสุด
  - −1 → 1; ที่ 0 ปุ่ม −1 ปิด
  - ฟอร์มปิดรอบเติม 1 ให้, แก้เป็น 8 แล้วตัวนับเปลี่ยน → ไม่ทับ 8
  - detector `--changed` ไม่มี finding ใหม่
- [ ] **Step 6:** หยุด — รายงาน ห้าม commit
