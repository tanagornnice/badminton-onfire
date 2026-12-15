# หน้าต้อนรับสมาชิกก่อนลงชื่อ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** คนที่เปิดลิงก์รอบครั้งแรกเห็นการ์ดต้อนรับก่อน และไปหน้าเข้าสู่ระบบ LINE เมื่อกดปุ่มเท่านั้น

**Architecture:** แยก "เช็คว่าเข้าสู่ระบบหรือยัง" (`checkLine`) ออกจาก "สั่งเข้าสู่ระบบ" (`initLiff` เดิม) ฟังก์ชันล้วน `lineStep` ตัดสินว่าจะไปต่อหรือแสดงการ์ด หน้ารอบเพิ่มสถานะ `welcome` และวาดด้วย `welcomeView`

**Tech Stack:** Vanilla JS ES modules, LINE LIFF SDK เดิม, `node --test`, Firebase Emulator

**Spec:** `docs/superpowers/specs/2026-12-15-member-welcome-design.md`

## Global Constraints

- **ห้าม commit / push / deploy จนกว่าผู้ใช้สั่ง** (แทนขั้น commit ของทุก task)
- ไม่แก้ `firestore.rules` ไม่เพิ่มการอ่าน Firestore ไม่เพิ่มไลบรารี
- ไม่ใส่ชื่อหรือช่องทางติดต่อของแอดมิน และไม่เขียนว่าข้อมูลเป็นส่วนตัว
- สมาชิกที่เครื่องจำชื่อไว้ต้องไม่ต้องกดเพิ่มแม้แต่ครั้งเดียว
- ข้อมูลทดสอบใช้ชื่อสมมติจาก `scripts/seed.js` เท่านั้น
- สร้าง DOM ด้วย `h()` ห้าม `innerHTML`

## Review Focus

1. กดปุ่มไปหน้า LINE แล้วกดย้อนกลับ → ต้องกลับมาเห็นการ์ดและกดใหม่ได้ ไม่ค้างที่ "กำลังไปหน้าเข้าสู่ระบบ LINE…" (Task 1 + 3)
2. รายชื่อยังโหลดไม่เสร็จ → ไม่แสดงจำนวนที่ว่าง ดีกว่าแสดง "ลงแล้ว 0" ที่ผิด (Task 2)
3. รอบถูกปิดหรือเต็มระหว่างเปิดการ์ดค้างไว้ → ข้อความเปลี่ยนตาม (Task 2 + 3)
4. ข้อมูลรอบอัปเดตระหว่างกำลังเข้าสู่ระบบ → ไม่เด้งกลับไปการ์ดต้อนรับ (Task 3)
5. เครื่องจำชื่อของก๊วนอื่นไว้ แต่ไม่ใช่ก๊วนนี้ → เห็นการ์ดต้อนรับ (Task 3)

## ไฟล์

| ไฟล์ | หน้าที่ |
|---|---|
| `js/line-key.js` | เพิ่ม `lineStep`, `parseMock` และให้ `mockUserIdFrom` รับ `guest:` |
| `js/liff.js` | เพิ่ม `checkLine`; `initLiff` ไม่จำผลที่เป็น redirect |
| `js/roster.js` | เพิ่ม `welcomeHeadline` |
| `js/views/welcome.js` (ใหม่) | วาดการ์ดต้อนรับ |
| `js/views/session.js` | สถานะ `welcome` / `login` |
| `css/app.css` | `.welcome-steps` |
| `sw.js` | เพิ่ม `js/views/welcome.js` ใน SHELL, cache v25 → v26 |

---

### Task 1: แยกการเช็คออกจากการเข้าสู่ระบบ LINE

**Files:** Modify `js/line-key.js`, `js/liff.js` · Test `tests/line-key.test.js`

**Interfaces (Produces):**
- `lineStep({ loggedIn: boolean, storedId: string|null }): 'login' | 'welcome'` — `'login'` = เรียก `initLiff()` ได้เลย
- `parseMock(value: string|null): { userId: string, loggedIn: boolean } | null`
- `checkLine(): Promise<{ loggedIn: boolean } | null>` — ไม่สั่งเข้าสู่ระบบ, `null` = ไม่ใช้ LIFF
- `initLiff()` — signature เดิม

- [ ] **Step 1: เขียน test**

```js
it('lineStep: เฉพาะคนที่ไม่ได้เข้าสู่ระบบและเครื่องไม่รู้จัก → การ์ดต้อนรับ', () => {
  assert.equal(lineStep({ loggedIn: true, storedId: null }), 'login');
  assert.equal(lineStep({ loggedIn: true, storedId: 'm01' }), 'login');
  assert.equal(lineStep({ loggedIn: false, storedId: 'm01' }), 'login');
  assert.equal(lineStep({ loggedIn: false, storedId: null }), 'welcome');
});
it('ตัวจำลองคนที่ยังไม่ได้เข้าสู่ระบบ ?liffmock=guest:U…', () => {
  assert.equal(mockUserIdFrom(`?liffmock=guest:${U1}`), `guest:${U1}`);
  assert.equal(mockUserIdFrom('?liffmock=guest:bad'), undefined);
  assert.deepEqual(parseMock(`guest:${U1}`), { userId: U1, loggedIn: false });
  assert.deepEqual(parseMock(U1), { userId: U1, loggedIn: true });
  assert.equal(parseMock(null), null);
});
```

- [ ] **Step 2:** รัน `node --test tests/line-key.test.js` → FAIL เพราะไม่มี export `lineStep`
- [ ] **Step 3:** เพิ่ม `lineStep`, `parseMock` และแก้ `mockUserIdFrom` ใน `js/line-key.js`
- [ ] **Step 4:** แก้ `js/liff.js`
  - `checkLine()`: ตัวจำลอง → `{ loggedIn }` จาก `parseMock`; ของจริง → `readyLiff()` แล้วอ่าน `liff.isLoggedIn()`
  - `start()`: ใช้ `parseMock(mockUserId())?.userId` ตัวจำลอง guest ที่เรียก `initLiff()` ถือว่าเข้าสู่ระบบสำเร็จ
  - `initLiff()`: ถ้าผลเป็น `{ redirecting: true }` ให้ล้าง `pending` เพื่อให้กดใหม่ได้หลังย้อนกลับ
- [ ] **Step 5:** รัน `node --test tests/line-key.test.js` → PASS

### Task 2: การ์ดต้อนรับ

**Files:** Create `js/views/welcome.js` · Modify `js/roster.js`, `css/app.css`, `sw.js` · Test `tests/roster.test.js`, `tests/sw.test.js` (เดิม)

**Interfaces (Produces):**
- `welcomeHeadline(session: {status, capacity}, entries: Array|null): string|null` — `null` = รายชื่อยังไม่โหลด
- `welcomeView({ session, entries: Array|null, onLogin: () => void }): Node`

- [ ] **Step 1: เขียน test**

```js
describe('welcomeHeadline', () => {
  const signed = (n) => Array.from({ length: n }, (_, i) => ({ id: `e${i}`, status: 'signed', signedAt: i }));
  const open = { status: 'open', capacity: 16 };
  it('ว่าง / เต็ม / ปิด / ยังไม่โหลด', () => {
    assert.equal(welcomeHeadline(open, signed(12)), 'ว่าง 4 ที่ · ลงแล้ว 12/16');
    assert.equal(welcomeHeadline(open, signed(16)), 'เต็มแล้ว · ลงชื่อเข้ารายชื่อสำรองได้');
    assert.equal(welcomeHeadline({ ...open, status: 'closed' }, signed(12)), 'รอบนี้ปิดแล้ว');
    assert.equal(welcomeHeadline({ ...open, status: 'closed' }, null), 'รอบนี้ปิดแล้ว');
    assert.equal(welcomeHeadline(open, null), null);
  });
  it('คนที่ยกเลิกไม่นับ', () => {
    assert.equal(welcomeHeadline(open, [...signed(3), { id: 'x', status: 'cancelled', signedAt: 9 }]), 'ว่าง 13 ที่ · ลงแล้ว 3/16');
  });
});
```

- [ ] **Step 2:** รัน `node --test tests/roster.test.js` → FAIL เพราะไม่มี export `welcomeHeadline`
- [ ] **Step 3:** เพิ่ม `welcomeHeadline` ใน `js/roster.js` โดยใช้ `splitRoster`
- [ ] **Step 4:** สร้าง `js/views/welcome.js` เป็น `.card.stack` เรียงตามนี้
  - บรรทัดแรก `<strong>` จาก `welcomeHeadline` (ไม่แสดงถ้า `null`)
  - รอบเปิด: `<ol class="welcome-steps">` 3 ข้อ: "เข้าสู่ระบบ LINE" / "เพื่อให้รู้ว่าเป็นคุณ", "เลือกชื่อตัวเอง" / "ทำครั้งเดียว ชื่อจะผูกกับ LINE", "กด “ลงชื่อ”"
  - ปุ่ม `.btn`: รอบเปิด "เข้าสู่ระบบ LINE เพื่อลงชื่อ" · รอบปิด "เข้าสู่ระบบ LINE"
  - รอบเปิด: `.muted.small` "ไม่เจอชื่อตัวเอง? แจ้งแอดมินในกลุ่ม LINE ของก๊วน"
- [ ] **Step 5:** เพิ่ม `.welcome-steps` ใน `css/app.css`: เลขในวงกลมพื้น `--court-soft` ตัวอักษร `--court` ด้วย CSS counter, คำอธิบายใช้ `--muted`
- [ ] **Step 6:** เพิ่ม `'js/views/welcome.js'` ใน SHELL และเปลี่ยนเป็น `badminton-shell-v26`
- [ ] **Step 7:** รัน `node --test tests/roster.test.js tests/sw.test.js` → PASS

### Task 3: ต่อเข้าหน้ารอบ และทดสอบครบเส้นทาง

**Files:** Modify `js/views/session.js`

**Interfaces (Consumes):** `checkLine`, `initLiff`, `lineStep`, `welcomeView`

- [ ] **Step 1:** แก้สถานะของ `line` ให้เป็นดังนี้

| `line` | ความหมาย | เปลี่ยนไปเมื่อ |
|---|---|---|
| `pending` | กำลังเช็ค | `checkLine` เสร็จ: เข้าสู่ระบบแล้ว → `login` ทันที, ยังไม่เข้า → รอ `gid` แล้วใช้ `lineStep` |
| `welcome` | แสดงการ์ด | กดปุ่ม → `login` |
| `login` | เรียก `initLiff()` อยู่ | `redirect` / `ready` / `error` |
| `redirect`, `ready`, `error`, `off` | เหมือนเดิม | `error` กดลองใหม่ → `pending` |

  - ตัดสินด้วย `lineStep` เฉพาะตอน `line === 'pending'` (Review Focus 4) และใช้ `getMyMemberId(gid)` (Review Focus 5)
  - `login` แสดงข้อความ "กำลังเชื่อมบัญชี LINE…" ชุดเดียวกับ `pending`
- [ ] **Step 2:** `drawMe` วาด `welcomeView` เมื่อ `line === 'welcome'` โดยส่ง `entries` เป็น `null` จนกว่า `watchEntries` ตอบครั้งแรก
- [ ] **Step 3:** `drawHeader` ไม่วาดปุ่มคัดลอกประกาศ / ส่งเข้า LINE เมื่อ `line === 'welcome'` และเรียก `drawAll` ทุกครั้งที่เข้า/ออกจากสถานะนี้
- [ ] **Step 4:** ฟัง `pageshow`: ถ้า `event.persisted` และ `line === 'redirect'` → `welcome` และถอด listener ตอนออกจากหน้า (Review Focus 1)
- [ ] **Step 5:** รัน `npm run test:unit` → ผ่านทั้งหมด
- [ ] **Step 6:** ทดสอบใน emulator จอ 375×812 (`npm run emulators`, `npm run seed`, `npm run dev`)

| เปิดด้วย | ต้องได้ |
|---|---|
| `?liffmock=guest:U…` เครื่องว่าง | เห็นการ์ด ไม่มีปุ่มประกาศ → กดปุ่ม → เลือกชื่อ → ลงชื่อได้ |
| เปิดซ้ำลิงก์เดิมหลังผูกชื่อ | ไม่เห็นการ์ด เข้าหน้าลงชื่อเลย |
| `?liffmock=U…` (เข้าสู่ระบบแล้ว) | ไม่เห็นการ์ด |
| ไม่มี `liffmock` | เลือกชื่อแบบเดิม |
| guest + รอบเต็ม / รอบปิด | ข้อความและปุ่มตรงตาม spec |
| guest + เปิดการ์ดค้างไว้ แล้วแอดมินปิดรอบ | การ์ดเปลี่ยนเป็น "รอบนี้ปิดแล้ว" |
| guest + เครื่องจำชื่อของอีกก๊วน | เห็นการ์ด |
| ส่ง `pageshow` แบบ `persisted` ตอน `redirect` | emulator ไม่มี redirect จริง → ตรวจจากโค้ด และให้ผู้ใช้ลองบนมือถือ |

- [ ] **Step 7:** รายงานผลพร้อมภาพหน้าจอ แล้วรอผู้ใช้สั่ง commit / push

**หลัง deploy ผู้ใช้ทดสอบบนมือถือจริง:** เปิดลิงก์ในโหมดไม่ระบุตัวตน → เห็นการ์ด → กดปุ่ม → เข้าสู่ระบบ LINE → กลับมารอบเดิม และลองกดย้อนกลับจากหน้า LINE หนึ่งครั้ง
