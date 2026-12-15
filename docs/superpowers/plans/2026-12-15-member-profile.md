# โปรไฟล์สมาชิก Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** สมาชิกที่ผูก LINE แล้วมีหน้าโปรไฟล์ ใส่รูปและข้อมูลเองได้ และคนอื่นเห็นรูปเล็กข้างชื่อ

**Architecture:** ข้อมูลและรูปเล็กอยู่ใน `members/{id}.profile` รูปใหญ่อยู่ใน `memberPhotos/{id}` ตรรกะล้วนอยู่ใน `js/profile.js` การย่อรูปและเขียนฐานข้อมูลแยกไฟล์ หน้าโปรไฟล์อยู่ที่ `#/p/:mid` เพื่อให้แถบเมนูล่างยังชี้รอบล่าสุดโดยไม่ต้องแก้

**Tech Stack:** Vanilla JS ES modules, Canvas, Firestore + rules, LIFF เดิม, `node --test`, Firebase Emulator

**Spec:** `docs/superpowers/specs/2026-12-15-member-profile-design.md`

## Global Constraints

- **ห้าม commit / push / deploy จนกว่าผู้ใช้สั่ง** (แทนขั้น commit ของทุก task) รวมถึง deploy rules
- ไม่เพิ่มไลบรารีหรือบริการ
- สร้าง DOM ด้วย `h()` ห้าม `innerHTML`
- ข้อมูลทดสอบใช้ชื่อสมมติจาก `scripts/seed.js` และรูปที่สร้างเองเท่านั้น
- แนะนำตัว ≤ 80 ตัวอักษร · รูปเล็ก 80×80 ≤ 6,000 ตัวอักษร · รูปใหญ่ 320×320 ≤ 60,000 ตัวอักษร
- ข้อความเตือนในฟอร์ม: "คนที่เปิดเว็บนี้ได้ อาจเห็นรูปและข้อมูลนี้ อย่าใส่เบอร์โทรหรือที่อยู่"
- คง line ending เดิมของแต่ละไฟล์ (`js/views/session.js` เป็น CRLF)

## Review Focus

1. ไฟล์ที่เปิดเป็นรูปไม่ได้ → บอกให้เลือกรูปอื่น ข้อมูลในฟอร์มไม่หาย (Task 3, 5)
2. ข้อมูลสมาชิกอัปเดตระหว่างกรอกฟอร์ม → ข้อความที่พิมพ์ไม่หาย (Task 5)
3. เครื่องจำชื่อไว้แต่ LINE เป็นอีกคน → เปิดฟอร์มไม่ได้ (Task 5)
4. ชื่อขึ้นต้นด้วยสระหรืออีโมจิ → ตัวอักษรแทนรูปอ่านได้ เช่น "เอ" → "อ" (Task 2)
5. ลบก๊วนที่มีสมาชิกมีรูปมากกว่า 20 คน → ไม่ติดเพดานการตรวจสิทธิ์ต่อ batch (Task 7)

## ไฟล์

| ไฟล์ | หน้าที่ |
|---|---|
| `js/views/stats.js` | แก้บั๊กแท็บ "รอบนี้" |
| `js/profile.js` (ใหม่) | ตรรกะล้วน: ตรวจข้อมูล ป้ายข้อความ ตัวอักษรแทนรูป กรอบครอป |
| `js/photo.js` (ใหม่) | ไฟล์ → รูปเล็ก + รูปใหญ่ |
| `js/profile-data.js` (ใหม่) | อ่าน / บันทึก / ล้างโปรไฟล์ |
| `js/views/avatar.js` (ใหม่) | รูปวงกลมหรือตัวอักษร |
| `js/views/profile.js` (ใหม่) | หน้าโปรไฟล์และฟอร์ม |
| `firestore.rules` | สิทธิ์ของ `profile` และ `memberPhotos` |
| `js/app.js`, `js/views/{session,roster,queue,admin-members}.js`, `js/group-delete.js`, `css/app.css`, `sw.js`, `package.json` | เชื่อมต่อ |

---

### Task 1: แก้แท็บสถิติ "รอบนี้" ที่เปิดไม่ได้ (บั๊กเดิม แยกขึ้นเว็บก่อนได้)

**Files:** Modify `js/views/stats.js:138`

`sessionStatsView` เรียก `shuttleUsageLine(sessions)` แต่ในฟังก์ชันนี้มีแค่ `session` จึงเกิด `ReferenceError`

- [ ] **Step 1:** เปิด `#/s/w-open/stats` ใน emulator → เห็น "sessions is not defined" (ยืนยันแล้ว 2026-12-15)
- [ ] **Step 2:** เปลี่ยนเป็น `shuttleUsageLine([session])` และแสดง `shuttles` ใต้บรรทัดสรุปด้วย markup เดียวกับ `statsView`
- [ ] **Step 3:** เปิด `#/s/w-open/stats` และ `#/s/w-closed/stats` → เห็นสถิติ ไม่มี error; `npm run test:unit` → PASS

### Task 2: ตรรกะโปรไฟล์

**Files:** Create `js/profile.js`, `tests/profile.test.js` · Modify `package.json` (เพิ่มใน `test:unit`)

**Interfaces (Produces):**
- `BIO_MAX = 80`, `THUMB = { size: 80, max: 6000 }`, `LARGE = { size: 320, max: 60000 }`
- `HANDS = { right: 'ถนัดขวา', left: 'ถนัดซ้าย' }`
- `SPOTS = { front: 'ชอบเล่นหน้าเน็ต', back: 'ชอบเล่นท้ายคอร์ท', both: 'เล่นได้ทั้งหน้าและท้าย' }`
- `initialOf(name: string): string`
- `profileLine(profile?: object): string`
- `validateProfile({ bio, hand, spot }): string | null`
- `cropSquare(w: number, h: number): { sx, sy, side }`
- `canEditProfile({ usesLine: boolean, myId: string|null, member: object|null }): boolean`

- [ ] **Step 1: เขียน test**

```js
it('initialOf: ข้ามสระนำหน้า', () => {
  assert.equal(initialOf('เอ'), 'อ');
  assert.equal(initialOf('นก'), 'น');
  assert.equal(initialOf('bank'), 'B');
  assert.equal(initialOf('🏸นก'), '🏸');
  assert.equal(initialOf(''), '?');
});
it('profileLine: รวมเฉพาะข้อมูลที่มี', () => {
  assert.equal(profileLine({ hand: 'right', spot: 'front' }), 'ถนัดขวา · ชอบเล่นหน้าเน็ต');
  assert.equal(profileLine({ hand: '', spot: 'both' }), 'เล่นได้ทั้งหน้าและท้าย');
  assert.equal(profileLine(undefined), '');
});
it('validateProfile', () => {
  assert.equal(validateProfile({ bio: '', hand: '', spot: '' }), null);
  assert.equal(validateProfile({ bio: 'ก'.repeat(80), hand: 'left', spot: 'back' }), null);
  assert.match(validateProfile({ bio: 'ก'.repeat(81), hand: '', spot: '' }), /80/);
  assert.ok(validateProfile({ bio: '', hand: 'foot', spot: '' }));
});
it('cropSquare: กลางรูป', () => {
  assert.deepEqual(cropSquare(400, 300), { sx: 50, sy: 0, side: 300 });
  assert.deepEqual(cropSquare(300, 500), { sx: 0, sy: 100, side: 300 });
});
it('canEditProfile: ต้องใช้ LINE เป็นชื่อตัวเอง ผูกแล้ว และยังใช้งาน', () => {
  const member = { id: 'm01', active: true, lineKey: 'k' };
  assert.equal(canEditProfile({ usesLine: true, myId: 'm01', member }), true);
  assert.equal(canEditProfile({ usesLine: false, myId: 'm01', member }), false);
  assert.equal(canEditProfile({ usesLine: true, myId: 'm02', member }), false);
  assert.equal(canEditProfile({ usesLine: true, myId: 'm01', member: { ...member, lineKey: undefined } }), false);
  assert.equal(canEditProfile({ usesLine: true, myId: 'm01', member: { ...member, active: false } }), false);
  assert.equal(canEditProfile({ usesLine: true, myId: 'm01', member: null }), false);
});
```

- [ ] **Step 2:** `node --test tests/profile.test.js` → FAIL เพราะไม่มี `js/profile.js`
- [ ] **Step 3:** เขียน `js/profile.js` (สระนำหน้าที่ข้ามคือ `เ แ โ ใ ไ`; แยกตัวอักษรด้วย `Array.from`)
- [ ] **Step 4:** `node --test tests/profile.test.js` → PASS

### Task 3: ย่อรูป

**Files:** Create `js/photo.js`

**Interfaces:**
- Consumes: `cropSquare`, `THUMB`, `LARGE`
- Produces: `readPhoto(file: File): Promise<{ thumb: string, large: string }>` เป็น data URL แบบ JPEG; throw `Error('เปิดรูปนี้ไม่ได้ ลองเลือกรูปอื่น')`

- [ ] **Step 1:** เปิดไฟล์ผ่าน `<img>` + object URL (เคารพทิศทางของรูป) แล้ว revoke เสมอ วาดลง canvas พื้นขาว ลด quality จาก 0.8 ทีละ 0.1 จนไม่เกิน `max` ต่ำสุด 0.3 ถ้ายังเกินให้ throw `Error('รูปนี้ใหญ่เกินไป ลองเลือกรูปอื่น')`
- [ ] **Step 2:** ในเบราว์เซอร์ทดสอบ ใช้ canvas ลายสุ่ม 4000×3000 และ 600×1200 → รูปเล็ก 80×80 ≤ 6,000 และรูปใหญ่ 320×320 ≤ 60,000 หรือ error "รูปนี้ใหญ่เกินไป" ตามขอบเขต; ภาพไล่สีต้องสำเร็จเสมอ
- [ ] **Step 3:** ส่งไฟล์ข้อความที่ตั้งชื่อ `.jpg` → ได้ error "เปิดรูปนี้ไม่ได้ ลองเลือกรูปอื่น"

### Task 4: สิทธิ์ในฐานข้อมูล

**Files:** Modify `firestore.rules` · Test `tests/rules.test.js`

**Interfaces (Produces):** `members.profile` ต้องมีครบและมีเฉพาะ `photo, bio, hand, spot, updatedAt`; `memberPhotos/{id}` ต้องมีเฉพาะ `data, updatedAt`

- [ ] **Step 1: เขียน test** (`mL` = สมาชิกที่ผูกแล้วใน describe ของ LINE เดิม; `PHOTO = 'data:image/jpeg;base64,AAAA'`)

```js
const profile = (over = {}) => ({ photo: PHOTO, bio: 'สวัสดี', hand: 'right', spot: 'front', updatedAt: serverTimestamp(), ...over });
it('ชื่อที่ผูกแล้ว แก้ profile ได้ / ล้างรูปได้', async () => {
  await assertSucceeds(updateDoc(doc(anon(), 'members/mL'), { profile: profile() }));
  await assertSucceeds(updateDoc(doc(anon(), 'members/mL'), { profile: profile({ photo: null, bio: '', hand: '', spot: '' }) }));
});
it('ยังไม่ผูก / ไม่ sign-in / พ่วง field อื่น ไม่ได้', async () => {
  await assertFails(updateDoc(doc(anon(), 'members/m1'), { profile: profile() }));
  await assertFails(updateDoc(doc(noAuth(), 'members/mL'), { profile: profile() }));
  await assertFails(updateDoc(doc(anon(), 'members/mL'), { profile: profile(), level: 3 }));
});
it('รูปแบบ profile ผิด ไม่ได้', async () => {
  for (const bad of [{ bio: 'ก'.repeat(81) }, { hand: 'foot' }, { spot: 'x' }, { photo: 'https://x.test/a.jpg' },
    { photo: PHOTO + 'A'.repeat(6000) }, { phone: '0800000000' }, { updatedAt: PAST }]) {
    await assertFails(updateDoc(doc(anon(), 'members/mL'), { profile: profile(bad) }));
  }
});
it('memberPhotos: เฉพาะชื่อที่ผูกแล้ว และไม่เกินขนาด', async () => {
  const photo = (data) => ({ data, updatedAt: serverTimestamp() });
  await assertSucceeds(setDoc(doc(anon(), 'memberPhotos/mL'), photo(PHOTO)));
  await assertSucceeds(getDoc(doc(anon(), 'memberPhotos/mL')));
  await assertSucceeds(deleteDoc(doc(anon(), 'memberPhotos/mL')));
  await assertFails(setDoc(doc(anon(), 'memberPhotos/m1'), photo(PHOTO)));
  await assertFails(setDoc(doc(anon(), 'memberPhotos/mL'), photo(PHOTO + 'A'.repeat(60000))));
  await assertFails(getDoc(doc(noAuth(), 'memberPhotos/mL')));
});
it('แอดมินของก๊วนล้าง profile และรูปได้', async () => {
  await assertSucceeds(deleteDoc(doc(coadmin(), 'memberPhotos/mL')));
  await assertSucceeds(updateDoc(doc(coadmin(), 'members/mL'), { profile: deleteField() }));
});
```

เพิ่มกรณีสมาชิกที่ผูกแล้วแต่ `active: false` แก้ไม่ได้ และแอดมินของก๊วนอื่นลบรูปของ `m1` (ยังไม่ผูก) ไม่ได้

- [ ] **Step 2:** รัน rules test ชี้ไป emulator ที่เปิดอยู่ (`FIRESTORE_EMULATOR_HOST=127.0.0.1:8080` และ `RULES_PROJECT=demo-badminton-rules` โดยแก้ `PROJECT_ID` ใน test เป็น `process.env.RULES_PROJECT || 'demo-badminton'` เพื่อไม่ล้างข้อมูลทดสอบ; `npm run test:rules` ยังใช้ได้เหมือนเดิม) → test ใหม่ FAIL
- [ ] **Step 3:** เพิ่ม `editProfile()` ใน `match /members/{id}` และ `match /memberPhotos/{id}` เวลาต้องเป็น `request.time` รูปต้องตรงกับ `^data:image/jpeg;base64,[A-Za-z0-9+/=]+$`
- [ ] **Step 4:** รันซ้ำ → PASS ทั้งของเดิมและใหม่

### Task 5: หน้าโปรไฟล์และฟอร์มแก้

**Files:** Create `js/profile-data.js`, `js/views/avatar.js`, `js/views/profile.js` · Modify `js/app.js`, `css/app.css`, `sw.js`

**Interfaces:**
- Consumes: Task 2, 3 และ `initLiff`, `liffEnabled`, `getMyMemberId`, `groupIdOf`
- Produces:
  - `watchMember(mid, cb, onError): () => void`, `loadLargePhoto(mid): Promise<string | null>`
  - `saveProfile(mid, { bio, hand, spot }, photoChange): Promise<void>` โดย `photoChange` = `{ keep: thumb|null }` | `{ set: { thumb, large } }` | `{ remove: true }` เขียนด้วย batch เดียว
  - `clearProfile(mid): Promise<void>`
  - `avatar({ name, photo }, { size?: 'sm'|'lg', href?: string }): Node` ถ้ามี `href` ใช้ `aria-label` "โปรไฟล์ของ {name}"
  - `profileView(outlet, { mid })`, route `/p/:mid`

- [ ] **Step 1:** เขียน `profile-data.js` และ `avatar.js` ทั้งสองขนาดใช้ `object-fit: cover` ลิงก์ขนาดเล็กมีพื้นที่แตะอย่างน้อย 44×44
- [ ] **Step 2:** เขียนหน้าแสดงผลตามภาพในแบบ แสดงรูปเล็กก่อน แล้วแทนด้วยรูปใหญ่เมื่อโหลดเสร็จ อ่านรูปใหญ่เฉพาะเมื่อ `profile.photo` มีค่า ปุ่ม "ดูสถิติ" ไป `#/g/{gid}/stats` ปุ่ม "‹ กลับ" ใช้ประวัติของเบราว์เซอร์ ถ้าไม่มีให้ไปหน้าแรก ไม่พบสมาชิก → "ไม่พบสมาชิกคนนี้"
- [ ] **Step 3:** เขียนฟอร์ม: ปุ่มแก้แสดงตาม `canEditProfile` เมื่อกดให้เรียก `initLiff()` ก่อน ถ้า `lineKey` ไม่ตรงกับสมาชิก → "บัญชี LINE นี้ไม่ได้ผูกกับชื่อนี้" ระหว่างเปิดฟอร์มไม่วาดฟอร์มใหม่เมื่อข้อมูลสมาชิกเปลี่ยน ปุ่มบันทึกปิดระหว่างบันทึก บันทึกไม่สำเร็จให้ฟอร์มและรูปที่เลือกยังอยู่
- [ ] **Step 4:** เพิ่ม route, CSS, ไฟล์ใหม่ทั้ง 5 ใน SHELL และ cache v26 → v27
- [ ] **Step 5:** `npm run test:unit` → PASS แล้วตรวจที่ 375×812 ด้วย `?liffmock=`: ใส่รูปและข้อมูล, แก้ข้อความอย่างเดียวแล้วรูปยังอยู่, ลบรูป, ไฟล์เสีย, โปรไฟล์คนอื่นไม่มีปุ่มแก้, เครื่องจำชื่อไว้แต่ mock เป็นอีกคน, แก้ level จากภายนอกระหว่างพิมพ์แล้วข้อความไม่หาย

### Task 6: รูปเล็กในรายชื่อและคิว

**Files:** Modify `js/views/roster.js`, `js/views/session.js`, `js/views/queue.js`, `css/app.css`

**Interfaces:** `rosterView(entries, capacity, opts)` รับเพิ่ม `opts.members?: Map<string, member>` ถ้าไม่ส่ง (หน้าแอดมิน) แสดงแบบเดิม

- [ ] **Step 1:** หน้ารอบส่ง `members` ที่โหลดอยู่แล้ว และวาดรายชื่อใหม่เมื่อ members เปลี่ยน ชื่อในการ์ด "ฉันคือ" เป็นลิงก์ไปโปรไฟล์ของตัวเอง
- [ ] **Step 2:** หน้าคิวสดใช้ `watchMembers(gid, …)` หลังรู้ก๊วน และยกเลิกเมื่อออกจากหน้า ใส่รูปในคนรอคิวและคิวทีม สมาชิกโหลดไม่สำเร็จ → คิวยังใช้ได้และเห็นตัวอักษรแทนรูป
- [ ] **Step 3:** ตรวจที่ 375×812 และกว้าง 320: ชื่อยาว 30 ตัวอักษรไม่ดันหน้า, แขกแตะไม่ได้, โหมดปกติและโหมดทีม, สำรอง, หน้าแอดมินเหมือนเดิม

### Task 7: แอดมินล้างโปรไฟล์ และลบก๊วน

**Files:** Modify `js/views/admin-members.js`, `js/group-delete.js`

- [ ] **Step 1:** เพิ่มปุ่ม "ล้างโปรไฟล์" เฉพาะคนที่มี `profile` ถามยืนยันแบบ danger: "ล้างโปรไฟล์ของ "{ชื่อ}"?" / "รูปและข้อมูลที่สมาชิกใส่ไว้จะถูกลบถาวร" แล้วเรียก `clearProfile`
- [ ] **Step 2:** `deleteGroup` ลบ `memberPhotos` ของสมาชิกที่มี `profile.photo` ก่อนลบสมาชิก แบ่งครั้งละ 5 รูป เพราะ rules อ่านเอกสารสมาชิกต่อรูป และ batch มีเพดาน 20 ครั้ง
- [ ] **Step 3:** ใน emulator: ล้างโปรไฟล์แล้วเอกสารรูปหาย; ลบก๊วนทดสอบที่มีสมาชิกมีรูป 25 คน → สำเร็จ ไม่มีรูปค้าง

### Task 8: ตรวจรวม

- [ ] **Step 1:** `npm run test:unit` และ rules test → PASS ทั้งหมด
- [ ] **Step 2:** ผู้ตรวจอิสระหนึ่งคนอ่าน diff ทั้งหมดเทียบกับ spec และ Review Focus
- [ ] **Step 3:** รายงานผล แล้วรอผู้ใช้สั่ง ลำดับขึ้นเว็บ: **deploy rules ก่อน แล้วจึง push แอป** (rules ใหม่ใช้กับแอปเดิมได้) จากนั้นผู้ใช้ทดสอบบนมือถือจริงทั้งใน LINE และเบราว์เซอร์
