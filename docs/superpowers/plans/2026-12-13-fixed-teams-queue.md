# โหมดจัดคิว "ทีมคงที่ — ผู้ชนะอยู่ต่อ" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เพิ่มโหมดจัดคิวต่อรอบ "ทีมคงที่ ผู้ชนะอยู่ต่อ สูงสุด 2 เกม" คู่กับแบบเดิม

**Architecture:** รอบเก็บ `queueMode` + `teams`; เกมเก็บ `teamAId/teamBId/winner`; สถานะคอร์ท/คิวทีมคำนวณจากประวัติเกมใน `js/team-queue.js` (pure) แบบเดียวกับ `buildQueue` เดิม

**Tech Stack:** vanilla JS ES modules, Firebase JS SDK 13.4.0 (Firestore), node:test, @firebase/rules-unit-testing

**Spec:** `docs/superpowers/specs/2026-12-13-fixed-teams-queue-design.md`

## Global Constraints

- ไม่มี `queueMode` = `'rotate'` — รอบเก่า/โหมดเดิมต้องทำงานเหมือนเดิมทุกอย่าง (ห้ามย้ายข้อมูล)
- ทีมเล่นติดกันในคอร์ทได้สูงสุด `MAX_STREAK = 2` เกม; แพ้ = ออกทันที
- ผู้ชนะของเกม = `winner` ถ้ามี ไม่งั้นคิดจากสกอร์; ถ้ามีทั้งคู่ต้องตรงกัน
- ระบบเสนอ → admin ยืนยันก่อนสร้างเกม (ห้ามสร้างเกมอัตโนมัติ)
- ข้อความ UI ภาษาไทย ตามธีมเดิม; ห้าม commit/push/deploy จนกว่าผู้ใช้สั่ง (แทนขั้น commit ทุก task)
- เปลี่ยนไฟล์ JS ที่อยู่ใน SHELL → bump `CACHE` ใน `sw.js` เป็น `badminton-shell-v8`, ไฟล์ใหม่ต้องเพิ่มใน SHELL

## Review Focus

1. คนในทีมกด "พัก"/"กลับบ้าน" ระหว่างทีมครองคอร์ท → ทีมหมดสิทธิ์ครอง, คอร์ทเริ่มใหม่ด้วย 2 ทีมจากคิว (test ใน Task 2)
2. admin ยกเลิกเกมล่าสุดของคอร์ท → สถานะผู้ครองย้อนกลับเป็นเกมก่อนหน้า (test ใน Task 2)
3. เกมเก่าที่ไม่มี `teamAId` (สร้างก่อนเปลี่ยนโหมด) → จบได้โดยไม่ต้องมี winner และไม่ทำให้ใครครองคอร์ท (tests ใน Task 2, Task 3)
4. แยกทีม/แก้ทีมหลังเล่นไปแล้ว → ทีมที่ไม่อยู่ใน `teams` แล้วไม่ครองคอร์ทและไม่อยู่ในคิว (test ใน Task 2)
5. คอร์ทว่าง 2 คอร์ทพร้อมกัน → ข้อเสนอไม่ใช้ทีมซ้ำ (test ใน Task 2)

---

### Task 1: ผู้ชนะจาก `winner` หรือสกอร์ + สถิติ

**Files:**
- Modify: `js/stats.js`
- Test: `tests/stats.test.js`

**Interfaces:**
- Produces: `resultWinner(game) -> 'A'|'B'|null` (สกอร์ถูกต้อง → จากสกอร์, ไม่งั้น `game.winner` ถ้าเป็น 'A'|'B', ไม่งั้น null); `gameWinner` เดิมไม่เปลี่ยน (ยังใช้กับ `scoreText`)

- [ ] **Step 1: test** `resultWinner`: `{scoreA:21,scoreB:15}`→'A'; `{winner:'B'}`→'B'; `{}`→null; `{winner:'X'}`→null. `playerStats` กับเกม `{status:'done', teamA:['a','b'], teamB:['c','d'], winner:'A'}` → a: wins 1, scored 1, pointsFor 0; c: losses 1
- [ ] **Step 2:** `npm run test:unit` → FAIL
- [ ] **Step 3:** เพิ่ม `resultWinner`; ใน `playerStats` ใช้ `resultWinner` แทน `gameWinner` สำหรับชนะ/แพ้/scored และบวกแต้มเฉพาะเมื่อ `isValidScore(g)`
- [ ] **Step 4:** `npm run test:unit` → PASS ทั้งหมด

### Task 2: คำนวณทีม / ผู้ครองคอร์ท / คิวทีม (pure)

**Files:**
- Create: `js/team-queue.js`
- Test: `tests/team-queue.test.js` (เพิ่มใน `test:unit` ของ `package.json`)

**Interfaces:**
- Consumes: `resultWinner` (Task 1), `buildQueue(...).people` (Map entryId → `{available?, busy, status, waitMs, level}`) — "พร้อม" = `status==='arrived' && !busy`
- Produces:
  - `MAX_STREAK = 2`
  - `pairTeams(people: {id, level}[], existingTeams: {id, players}[] = []) -> { teams: {id, players:[id,id]}[], leftover: string[] }` — เฉพาะคนที่ยังไม่มีทีม; เรียงระดับมือ ↓ แล้วจับ หัว+ท้าย ไล่เข้ามา; id ใหม่ `t<n>` ไม่ซ้ำของเดิม; คี่ → leftover 1 คน (ระดับกลาง)
  - `teamOf(teams, entryId) -> team|null`
  - `courtHolders(games, teams) -> Map<court, {teamId, streak}>` — เฉพาะเกม done ที่มี `teamAId`, เรียง `endedAt` (toMillis); ผู้ชนะเกมล่าสุดของคอร์ท ถ้ายังอยู่ใน `teams` และ streak (จำนวนเกม done ติดกันล่าสุดในคอร์ทนั้นที่ทีมนี้เล่น) < MAX_STREAK
  - `teamQueue(teams, people, games) -> { holders: Map<court,{team, streak}>, waiting: team[], unpaired: string[] }` — holders กรองเฉพาะทีมที่พร้อมทั้ง 2 คน; waiting = ทีมพร้อมที่ไม่ได้ครอง เรียง จำนวนเกม done ของทีม ↑ → รอนาน (max waitMs ของ 2 คน) ↑ → id; unpaired = คน arrived ที่ไม่มีทีม
  - `suggestTeamGames(courts: number[], tq) -> {court, teamA, teamB, holder: boolean}[]` — คอร์ทมีผู้ครอง → ผู้ครอง vs waiting ถัดไป; ไม่มี → 2 ทีมถัดไป; ไม่ใช้ทีมซ้ำข้ามคอร์ท; ทีมไม่พอ → ไม่มีรายการของคอร์ทนั้น

- [ ] **Step 1: tests**
  - `pairTeams` 5 คนระดับ [3,3,2,1,1] → 2 ทีม ผลรวมระดับต่างกัน ≤ 1, leftover 1 คน; คนที่มีทีมแล้วไม่ถูกจับซ้ำ; id ไม่ชนของเดิม
  - คอร์ท 1: A ชนะ B → holder A streak 1; ต่อด้วย A แพ้ C → holder C streak 1; A ชนะ C (เกมที่ 2 ของ A) → ไม่มี holder
  - ยกเลิกเกมล่าสุด (ลบออกจาก games) → holder กลับเป็นของเกมก่อนหน้า
  - holder มีคนพัก (`status:'resting'`) → ไม่อยู่ใน holders, ไม่อยู่ใน waiting
  - เกมไม่มี `teamAId` → ไม่สร้าง holder
  - ทีมที่ถูกแยกแล้ว (ไม่อยู่ใน teams) ชนะเกมล่าสุด → ไม่มี holder
  - waiting เรียง เล่นน้อยก่อน แล้วรอนานก่อน
  - 2 คอร์ทว่าง + 4 ทีมรอ → 2 ข้อเสนอ ทีมไม่ซ้ำ; 3 ทีมรอ + คอร์ท 1 มี holder → คอร์ท 1: holder vs ทีมแรก, คอร์ท 2: 2 ทีมถัดไป
- [ ] **Step 2:** `npm run test:unit` → FAIL
- [ ] **Step 3:** เขียน `js/team-queue.js` ตาม Interfaces
- [ ] **Step 4:** `npm run test:unit` → PASS

### Task 3: Rules — ผู้ชนะตอนจบเกม

**Files:**
- Modify: `firestore.rules` (match `games/{gid}`; ฟังก์ชันใหม่ `winnerOk(d)`)
- Test: `tests/rules.test.js` (describe ใหม่ "โหมดทีม")

**Interfaces:**
- Produces: game fields ที่ rules ยอมรับ: `teamAId`, `teamBId` (string|null, admin create), `winner` ('A'|'B'|null)

- [ ] **Step 1: tests** (seed รอบ `queueMode:'teams'` + เกม playing มี `teamAId:'t1', teamBId:'t2'` + เกม playing ไม่มี teamAId)
  - anon จบเกม (batch เดิม) พร้อม `winner:'A'` → succeed
  - anon จบเกมโหมดทีมโดยไม่มี winner → fail
  - `winner:'A'` แต่ `scoreA:15, scoreB:21` → fail; `winner:'B'` + สกอร์เดียวกัน → succeed
  - `winner:'X'` → fail
  - เกมไม่มี teamAId ในรอบโหมดทีม จบโดยไม่มี winner → succeed
  - รอบโหมดเดิม จบเกมโดยไม่มี winner → succeed (เหมือนเดิม)
  - admin create เกมพร้อม `teamAId/teamBId` → succeed; พร้อม `winner:'A'` → fail
- [ ] **Step 2:** รัน rules tests (คำสั่ง cmd ในโปรเจกต์) → FAIL
- [ ] **Step 3:** `winnerOk(d)`: winner ไม่มี/null หรือ ∈ ['A','B']; ถ้ามีสกอร์+winner ต้องตรง (`scoreA > scoreB` ⇔ 'A'); create: winner ต้องไม่มี/null; update ของสมาชิก: เพิ่ม `'winner'` ใน `changedOnly`, ถ้า `get(session).data.get('queueMode','rotate') == 'teams' && resource.data.get('teamAId', null) != null` → `request.resource.data.winner in ['A','B']`; ใส่ `winnerOk` ทั้ง create/update ของ admin ด้วย
- [ ] **Step 4:** rules tests → PASS ทั้งหมด (ของเดิม 101 + ใหม่)

### Task 4: สร้าง/จบเกมพร้อมทีมและผู้ชนะ + กล่องจบเกม

**Files:**
- Modify: `js/games.js`, `js/views/score.js`, `js/views/queue.js`, `js/views/admin-queue.js` (เฉพาะจุดเรียก `endGame`/`askScore`)

**Interfaces:**
- Produces:
  - `createGame(sid, court, teamA, teamB, { teamAId = null, teamBId = null } = {})` — ใส่ `teamAId/teamBId` ลงเกมเมื่อไม่เป็น null
  - `endGame(sid, game, uid, result = null)` — `result: { score: {scoreA,scoreB}|null, winner: 'A'|'B'|null } | null`; เขียน `winner` เมื่อไม่เป็น null (ผู้เรียกเดิมส่ง `{score}`)
  - `askScore({ ..., requireWinner = false })` → resolve `{ score, winner }`; `requireWinner` = แสดงปุ่มเลือกทีมชนะ 2 ปุ่ม (ชื่อทีม) ต้องเลือกก่อนยืนยัน; กรอกสกอร์แล้ว → เลือกให้อัตโนมัติตามสกอร์ และถ้าเลือกขัดสกอร์ → error "ผู้ชนะไม่ตรงกับสกอร์"
- [ ] **Step 1:** แก้ `createGame`/`endGame`/`askScore` ตาม Interfaces; จุดเรียกเดิมส่ง `requireWinner: Boolean(game.teamAId) && session.queueMode === 'teams'` และส่ง `{ score: ans.score, winner: ans.winner }`
- [ ] **Step 2:** `npm run test:unit` → PASS (ไม่มี test ใหม่ — ทดสอบใน emulator ที่ Task 7)

### Task 5: เลือกโหมดในหน้าจัดการรอบ

**Files:**
- Modify: `js/views/admin-session.js`

**Interfaces:**
- Produces: `sessions/{sid}.queueMode` = 'rotate'|'teams' (เขียนด้วย `updateDoc`)
- [ ] **Step 1:** การ์ดใต้หัวรอบ: "รูปแบบจัดคิว" ตัวเลือก 2 แบบ (radio/segmented): "แบบเดิม (หมุนรายคน)" / "ทีมคงที่ — ผู้ชนะอยู่ต่อ (สูงสุด 2 เกม)"; เปลี่ยนได้ตอนรอบเปิด → toast "เปลี่ยนรูปแบบจัดคิวแล้ว"
- [ ] **Step 2:** ทดสอบใน emulator (Task 7)

### Task 6: หน้าจัดคิว (admin) + คิวสด (สมาชิก) โหมดทีม

**Files:**
- Create: `js/views/teams.js` (UI ส่วนทีม ใช้ร่วม: `teamsCard`, `teamLabel`)
- Modify: `js/views/admin-queue.js`, `js/views/queue.js`, `css/app.css`, `sw.js` (SHELL + `js/team-queue.js`, `js/views/teams.js`, CACHE v8), `package.json`

**Interfaces:**
- Consumes: Task 2 ทั้งหมด, `createGame` (Task 4)
- Produces: `teamLabel(team, nameOf) -> string` ("ผู้เล่น1 + ผู้เล่น2")
- [ ] **Step 1:** admin-queue เมื่อ `session.queueMode === 'teams'`:
  - การ์ด "ทีม": รายชื่อทีม (ทีมที่ครองคอร์ทมีป้าย "ครองคอร์ท X · ชนะติด n/2"), ปุ่ม "แยกทีม" ต่อทีม (confirm), ช่อง "รอคู่" (unpaired) + ปุ่ม "แบ่งทีม" (`pairTeams` → preview → ยืนยันเขียน `teams`), สลับคน 2 คนระหว่างทีม (เลือกคน → เลือกคนที่จะสลับ)
  - การ์ดคอร์ทว่าง: ข้อเสนอจาก `suggestTeamGames(freeCourts(...), teamQueue(...))` → ยืนยัน = `createGame(..., { teamAId, teamBId })`; "เลือกทีมอื่น" = dropdown ทีมใน waiting แทนฝั่งที่ไม่ใช่ผู้ครอง; ไม่มีข้อเสนอ → "รอทีมเพิ่ม"
  - ซ่อนส่วนเสนอรายคน/สลับคนแบบเดิมในโหมดทีม
- [ ] **Step 2:** queue.js โหมดทีม: การ์ด "ทีมของฉัน" (คู่ + ลำดับในคิว หรือ "ครองคอร์ท X ชนะติด n/2" หรือ "ยังไม่มีทีม — แจ้ง admin"), รายการคิวทีมแทนรายการคนรอ; คอร์ทที่เล่นอยู่แสดงป้ายผู้ครองเดิม
- [ ] **Step 3:** `npm run test:unit` → PASS (รวม `tests/sw.test.js` ที่เช็ค SHELL)

### Task 7: ทดสอบรวมใน emulator

- [ ] **Step 1:** emulator + `scripts/serve.js`, seed ข้อมูลทดสอบ, จอมือถือ
- [ ] **Step 2:** สลับเป็นโหมดทีม → แบ่งทีม 9 คน (เช็ค 4 ทีม + รอคู่ 1) → 2 คอร์ท ยืนยันข้อเสนอ
- [ ] **Step 3:** จบเกมจากหน้าคิวสด (สมาชิก) ต้องเลือกผู้ชนะ → ผู้ชนะครองคอร์ท 1/2 → ชนะอีกเกม → ออก, ข้อเสนอถัดไปถูกต้อง; แพ้ → ออก
- [ ] **Step 4:** ยกเลิกเกม / พักคนในทีมผู้ครอง / แยกทีม → ข้อเสนอเปลี่ยนตาม Review Focus 1–4
- [ ] **Step 5:** สลับกลับโหมดเดิม → จัดคิวรายคนทำงานเหมือนเดิม, สถิตินับผู้ชนะที่ไม่ได้กรอกสกอร์
- [ ] **Step 6:** unit + rules tests ผ่านทั้งหมด → รายงานผู้ใช้ (ไม่ commit/deploy จนกว่าสั่ง)
