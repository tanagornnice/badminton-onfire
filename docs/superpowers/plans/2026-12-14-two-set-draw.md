# สกอร์ 2 เซ็ต + ผลเสมอ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ลงสกอร์ได้ 1 หรือ 2 เซ็ตต่อเกม; 2 เซ็ตแบ่งกัน 1–1 = เสมอ (โหมดทีมคงที่: ออกทั้งคู่) และสถิติมีช่องเสมอ

**Architecture:** เพิ่ม field `scoreA2`/`scoreB2` (เซ็ต 2) ข้าง `scoreA`/`scoreB` เดิม และค่า `winner: 'draw'`. ตรรกะผลเกมรวมไว้ที่ pure function `gameResult` ใน `js/stats.js`; `resultWinner` คืน null เมื่อเสมอ → `courtHolders` ไม่ตั้งผู้ครองคอร์ท (ออกทั้งคู่) โดยไม่ต้องแก้ `team-queue.js`

**Tech Stack:** vanilla JS ES modules, Firestore rules + emulator, `node --test`

**Spec:** `docs/superpowers/specs/2026-12-14-two-set-draw-design.md`

## Global Constraints

- **ห้าม commit / push / deploy rules จนกว่าผู้ใช้สั่ง** — ขั้น "Commit" ในทุก task = หยุดรายงาน ไม่ commit
- แต้มแต่ละเซ็ต: int 0–99 (`SCORE_MAX`), ห้ามเท่ากัน; เซ็ต 2 มีได้ต่อเมื่อมีเซ็ต 1
- `winner` ∈ ไม่มี/null | `'A'` | `'B'` | `'draw'`; `'draw'` ใช้ได้เฉพาะ 2 เซ็ตที่ชนะกันคนละเซ็ต
- %ชนะ = ชนะ ÷ (ชนะ + เสมอ + แพ้); แต้ม +/− รวมทุกเซ็ต
- เกมเก่า (ไม่มี `scoreA2`) ต้องได้ผล/สถิติเหมือนเดิมทุกประการ
- ข้อความ UI ภาษาไทย; ห้ามใส่ชื่อสมาชิกจริงใน test/mockup (ใช้ ผู้เล่น1…)
- เปลี่ยนไฟล์ shell → bump `CACHE` ใน `sw.js` เป็น `badminton-shell-v19`

## Review Focus

1. admin แก้เกมเดิม 1 เซ็ต → เพิ่มเซ็ต 2 แล้วลบเซ็ต 2 ทิ้ง: field ต้องถูกล้างเป็น null จริง (Task 3 test `setScore clears set 2`)
2. เกมเก่าไม่มี field `scoreA2` → `gameResult`/`playerStats` เหมือนเดิม (Task 1 test `legacy game unchanged`)
3. โหมดทีม เกมล่าสุดเสมอ → คอร์ทนั้นไม่มีผู้ครอง ทั้งสองทีมเข้าคิวรอ (Task 1 test ใน team-queue.test.js)
4. กรอกเซ็ต 2 แต่เซ็ต 1 เป็น 0–0 → error "กรอกเซ็ตที่ 1 ก่อน" ไม่ใช่บันทึกเซ็ต 2 เป็นเซ็ต 1 (Task 1 test `parseSets set2 without set1`)
5. สมาชิก (ไม่ใช่ admin) กดจบเกมพร้อม 2 เซ็ต / winner `'draw'` ในโหมดทีม → rules ยอมรับ (Task 2 tests)

---

### Task 1: ตรรกะผลเกม + สถิติ (pure)

**Files:**
- Modify: `js/stats.js`
- Test: `tests/stats.test.js`, `tests/team-queue.test.js`

**Interfaces:**
- Produces:
  - `parseSets(set1: [any, any], set2: [any, any] | null) -> {ok:true, score: {scoreA, scoreB, scoreA2?, scoreB2?} | null} | {ok:false, error:string}` — เซ็ตละใช้กฎ `parseScore` เดิม; set2 ว่างทั้งคู่/null = ไม่มีเซ็ต 2 (ไม่ใส่ key); set1 ว่างแต่ set2 มีค่า → error `'กรอกเซ็ตที่ 1 ก่อน'`; error ของเซ็ต 2 ขึ้นต้น `'เซ็ตที่ 2: '`
  - `hasSet2(game) -> boolean` (เซ็ต 1 ถูกต้อง และเซ็ต 2 เป็นแต้มถูกต้องไม่เท่ากัน)
  - `gameResult(game) -> 'A' | 'B' | 'draw' | null` — 2 เซ็ต: นับเซ็ต (2–0 / 0–2 / 1–1 draw); 1 เซ็ต: ตามแต้ม; ไม่มีสกอร์: `game.winner` ถ้าเป็น `'A'|'B'` ไม่งั้น null
  - `resultWinner(game)` เดิม → คืน `'A'|'B'|null` จาก `gameResult` (draw → null)
  - `playerStats` เพิ่ม `draws:number` ในแต่ละคน; `scored` นับเกมที่มีผล (รวมเสมอ); แต้มรวมเซ็ต 2 ด้วย
  - `statsRows` → `winRate = round(wins / scored * 100)` (scored รวมเสมอแล้ว)

- [ ] **Step 1: เขียน test ที่ fail** ใน `tests/stats.test.js`
  - `parseSets one set` : `parseSets(['15','12'], null)` → `{ok:true, score:{scoreA:15, scoreB:12}}` (ไม่มี key scoreA2)
  - `parseSets two sets` : `(['15','12'],['10','15'])` → score `{scoreA:15,scoreB:12,scoreA2:10,scoreB2:15}`
  - `parseSets blank set2 ignored` : `(['15','12'],['',''])` → เหมือน one set
  - `parseSets set2 without set1` : `(['',''],['15','10'])` → `{ok:false, error:'กรอกเซ็ตที่ 1 ก่อน'}`
  - `parseSets set2 tie` : `(['15','12'],['14','14'])` → ok false, error ขึ้นต้น `'เซ็ตที่ 2: '`
  - `gameResult`: `{scoreA:15,scoreB:12}`→'A'; `+{scoreA2:10,scoreB2:15}`→'draw'; `{scoreA:15,scoreB:12,scoreA2:15,scoreB2:9}`→'A'; `{scoreA:3,scoreB:15,scoreA2:8,scoreB2:15}`→'B'; `{winner:'B'}`→'B'; `{}`→null
  - `resultWinner draw is null` : เกม 1–1 → null
  - `playerStats draw` : เกม done teamA [p1,p2] vs teamB [p3,p4] 15–12,10–15 → p1 `{games:1, scored:1, wins:0, losses:0, draws:1, pointsFor:25, pointsAgainst:27}`
  - `legacy game unchanged` : เกม `{scoreA:21,scoreB:18}` (ไม่มี field เซ็ต 2) → p1 wins 1, draws 0, pointsFor 21
  - `statsRows winRate counts draws` : ชนะ 1 เสมอ 1 แพ้ 0 → winRate 50
- [ ] เพิ่มใน `tests/team-queue.test.js`: `courtHolders draw → no holder` — เกม done ล่าสุดคอร์ท 1 มี teamAId/teamBId, 15–12, 10–15 → `courtHolders(...)` ไม่มี key 1

- [ ] **Step 2: รัน** `npm run test:unit` — Expected: test ใหม่ FAIL (`parseSets is not a function` ฯลฯ)
- [ ] **Step 3: implement** ตาม Interfaces ใน `js/stats.js` (ไม่แตะ `parseScore`/`gameWinner` เดิม — ยังใช้กับเซ็ตเดียว); อัปเดตคอมเมนต์หัวไฟล์ Q1 ให้บอกกติกา 2 เซ็ต
- [ ] **Step 4: รัน** `npm run test:unit` — Expected: pass ทั้งหมด, fail 0
- [ ] **Step 5:** หยุด — ห้าม commit

### Task 2: Firestore rules

**Files:**
- Modify: `firestore.rules`
- Test: `tests/rules.test.js`

**Interfaces:**
- Consumes: ความหมายของ field จาก Task 1 (ไม่ import โค้ด)

- [ ] **Step 1: เขียน test ที่ fail** (ตามแบบ test เกมที่มีอยู่ใน rules.test.js)
  - admin update เกม: 2 เซ็ต 15–12,10–15 ไม่มี winner → allow
  - admin: เซ็ต 2 เท่ากัน (14–14) → deny; เซ็ต 2 ไม่มีเซ็ต 1 → deny; เซ็ต 2 ค่า 100 → deny
  - admin: winner `'draw'` + 1–1 → allow; `'draw'` + 2–0 → deny; `'draw'` เซ็ตเดียว/ไม่มีสกอร์ → deny
  - admin: winner `'A'` + 2 เซ็ต 1–1 → deny; `'A'` + 2–0 ฝั่ง A → allow; `'B'` + 2–0 ฝั่ง A → deny
  - สมาชิกจบเกม (rotate) พร้อม scoreA2/scoreB2 → allow
  - สมาชิกจบเกมโหมดทีม winner `'draw'` + 1–1 → allow
- [ ] **Step 2: รัน** `npm run test:rules` — Expected: test ใหม่ FAIL
- [ ] **Step 3: แก้ rules**
  - `scoreOk(d)`: เพิ่มเงื่อนไขเซ็ต 2 — ไม่มีทั้งคู่ หรือ (มีเซ็ต 1 และ `scoreVal` ทั้งคู่ และไม่เท่ากัน)
  - `winnerOk(d)`: null | ไม่มีสกอร์ → `'A'|'B'` | เซ็ตเดียว → A/B ตรงแต้ม | 2 เซ็ต → winner ต้องเท่ากับผลนับเซ็ต (`'draw'` เมื่อ 1–1)
  - member update: `changedOnly([... ,'scoreA2','scoreB2'])`; เงื่อนไขโหมดทีม `in ['A','B','draw']`
  - อัปเดตคอมเมนต์บรรทัด 14
- [ ] **Step 4: รัน** `npm run test:rules` — Expected: ผ่านทั้งหมด (เดิม 111 + ใหม่)
- [ ] **Step 5:** หยุด — ห้าม commit / ห้าม deploy rules

### Task 3: เขียนข้อมูล + กล่องกรอกสกอร์ + ประวัติเกม

**Files:**
- Modify: `js/games.js`, `js/views/score.js`, `js/views/queue.js`, `js/views/admin-queue.js`, `css/app.css`

**Interfaces:**
- Consumes: `parseSets`, `gameResult`, `hasSet2` (Task 1)
- Produces:
  - `askScore(...)` resolve `{score: {scoreA,scoreB,scoreA2?,scoreB2?} | null, winner: 'A'|'B'|'draw'|null}`; `initial` รับ `scoreA2/scoreB2` เพิ่ม (มีค่า → เปิดเซ็ต 2 ไว้)
  - `endGame(sid, game, uid, result)`: เขียน `scoreA2/scoreB2` เมื่อ score มี; winner `'draw'` เขียนได้
  - `setScore(sid, gameId, score, winner)`: เขียน `scoreA2/scoreB2` เป็นค่า หรือ **null** เมื่อ score ไม่มีเซ็ต 2 / score null
  - `scoreText(game) -> string|null`: `"15–12"` หรือ `"15–12, 10–15"`

- [ ] **Step 1:** ไม่มี unit test สำหรับ DOM (โปรเจกต์ไม่มี) — `setScore clears set 2` ตรวจผ่าน emulator ใน Step 4
- [ ] **Step 2: games.js** — `endGame`/`setScore` ตาม Interfaces
- [ ] **Step 3: score.js**
  - ปุ่ม `+ เซ็ตที่ 2` ใต้ป้ายคะแนน (class `btn secondary small`) → เพิ่มป้ายคะแนนชุดที่ 2 (หัว "เซ็ตที่ 1"/"เซ็ตที่ 2") + ปุ่ม `ลบเซ็ตที่ 2`
  - hint: เซ็ตเดียว `'เกมละ 1 เซ็ต · แตะตัวเลขเพื่อพิมพ์เองได้'` (เดิม); 2 เซ็ต `'ผล: <ทีม> ชนะ 2–0'` หรือ `'ผล: เสมอ 1–1'`
  - submit ใช้ `parseSets`; 0–0 ของเซ็ต 2 = ไม่มีเซ็ต 2
  - `requireWinner` + 2 เซ็ต: winner = `gameResult` อัตโนมัติ (ปุ่มเลือกทีมปิดใช้ แสดงสถานะ, 1–1 แสดง "เสมอ"); เซ็ตเดียวเหมือนเดิม
  - `gameHistory`: pill = `scoreText` + `' · เสมอ'` เมื่อ `gameResult === 'draw'`; ไม่ไฮไลต์ทีมไหนเมื่อเสมอ
  - CSS: ป้ายคะแนน 2 ชุดบนจอ 375px ไม่ล้น
- [ ] **Step 4: callers** — `queue.js` / `admin-queue.js` ส่ง `initial` เซ็ต 2 ตอนแก้สกอร์; `setScore(sid, id, ans.score, ans.winner ?? undefined)` ส่ง `'draw'` ได้; toast เดิม
- [ ] **Step 5: ตรวจ** `npm run test:unit` ผ่าน; เปิด emulator + `node scripts/serve.js` แล้วในเบราว์เซอร์ (มือถือ 375px):
  - จบเกม 2 เซ็ต 15–12,10–15 → ประวัติ "15–12, 10–15 · เสมอ"
  - admin แก้เกมนั้น ลบเซ็ต 2 → doc ไม่มีค่า scoreA2 (null) และประวัติเหลือ "15–12"
  - โหมดทีม: จบเกมเสมอ → คอร์ทนั้นเสนอ 2 ทีมถัดไป (ไม่มีผู้ครอง)
- [ ] **Step 6:** หยุด — ห้าม commit

### Task 4: หน้าสถิติ + SW

**Files:**
- Modify: `js/views/stats.js`, `sw.js`

**Interfaces:**
- Consumes: `draws` จาก `playerStats` (Task 1)

- [ ] **Step 1:** แสดงเสมอ: โพเดียม `ชนะ N · เสมอ N · แพ้ N` (ซ่อน "เสมอ" เมื่อ 0); แถวรายชื่อ `W–D–L` และ aria-label `ชนะ W เสมอ D แพ้ L`; legend → `'ชนะ–เสมอ–แพ้ นับเกมที่กรอกสกอร์หรือเลือกทีมที่ชนะ · แตะแถวเพื่อดูจำนวนเกมและแต้ม +/−'`
- [ ] **Step 2:** `sw.js` CACHE → `badminton-shell-v19`
- [ ] **Step 3: ตรวจ** `npm run test:unit` (รวม sw.test.js) ผ่าน; เบราว์เซอร์ `#/s/sT/stats` มือถือ: เห็นเสมอ, %ชนะตรงสูตร; detector `impeccable detect --json --changed` ไม่มี finding ใหม่
- [ ] **Step 4:** หยุด — รายงานผู้ใช้ ห้าม commit
