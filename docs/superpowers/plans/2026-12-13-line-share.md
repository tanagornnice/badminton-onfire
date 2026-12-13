# ปุ่ม "ส่งเข้า LINE" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เพิ่มปุ่ม "ส่งเข้า LINE" ข้างปุ่มคัดลอกประกาศ/คัดลอกสรุป — ใช้ LIFF shareTargetPicker ในแอป LINE, นอกนั้นเปิดหน้าแชร์ของ LINE

**Architecture:** โมดูลใหม่ `js/line-share.js` (ส่วนตัดสินใจเป็น pure function + ตัวสั่งงานที่แตะ LIFF/หน้าต่าง) ใช้ LIFF ที่ init ร่วมกับ js/liff.js; ปุ่มใน announce.js และ bill.js เรียกฟังก์ชันเดียวกัน

**Tech Stack:** Vanilla JS ES modules, LIFF SDK v2 (โหลดจาก CDN ตามเดิม), node:test

**Spec:** docs/superpowers/specs/2026-12-13-line-share-design.md

## Global Constraints

- ไม่มี build step, ไม่มี server, ไม่แตะ firestore.rules
- ข้อความที่ส่ง = ข้อความเดียวกับปุ่มคัดลอก (`formatAnnouncement`, `formatBillSummary`) ไม่แก้รูปแบบ
- ปุ่มคัดลอกเดิมยังอยู่; ปุ่มใหม่ข้อความ "ส่งเข้า LINE" ไอคอน `send`, class `btn small secondary`
- URL หน้าแชร์: `https://line.me/R/share?text=` + `encodeURIComponent(text)`
- toast เมื่อส่งสำเร็จ: "ส่งเข้า LINE แล้ว"; ยกเลิกใน picker → ไม่แสดงอะไร
- การแชร์ห้ามสั่ง `liff.login` (เปิดใน browser ต้องไม่ถูกพาไปหน้า login)
- emulator (`USE_EMULATOR`) → ใช้หน้าแชร์ของ LINE เสมอ
- sw.js: เพิ่ม `js/line-share.js` ใน SHELL, CACHE → `badminton-shell-v9`
- UI ภาษาไทย; ห้าม commit/push (ผู้ใช้สั่งเอง)

## Review Focus

- ข้อความมีขึ้นบรรทัดใหม่/อักขระไทย/อีโมจิ/`&`/`#` → URL ต้อง encode ครบ (test ใน Task 1)
- เปิดหน้ารอบใน LINE แล้ว `initLiff` (login) กับการแชร์ init ซ้ำกัน → `liff.init` ต้องถูกเรียกครั้งเดียว (test ใน Task 1 ด้วย fake liff)
- picker throw error (ยังไม่เปิด shareTargetPicker ใน console) → ต้องตกไปหน้าแชร์ ไม่ค้าง (test ใน Task 1)
- `window.open` ถูกบล็อก (popup blocker, คืน null) → ใช้ `location.href = url` แทน (test ใน Task 1)
- กดปุ่มรัว ๆ ระหว่าง picker เปิด → ปุ่ม disabled จนกว่าจะเสร็จ (ตรวจใน Task 2 ด้วยมือ)

---

### Task 1: js/line-share.js + แยก LIFF init

**Files:**
- Create: `js/line-share.js`
- Modify: `js/liff.js` (แยกโหลด SDK + `liff.init` เป็น `readyLiff()` ใช้ร่วม)
- Test: `tests/line-share.test.js`; เพิ่มในสคริปต์ `test:unit` ของ `package.json`

**Interfaces:**
- Produces (js/liff.js): `export function readyLiff(): Promise<object|null>` — คืน `window.liff` ที่ init แล้ว (promise เดียวทั้งแอป; error → reset ให้ลองใหม่ได้), คืน `null` ถ้า `USE_EMULATOR` หรือ `LIFF_ID` ว่าง; `start()` เดิมใช้ฟังก์ชันนี้แทนการโหลด/init เอง
- Produces (js/line-share.js):
  - `export function lineShareUrl(text: string): string`
  - `export function shareMode({ liff }: { liff: object|null }): 'picker' | 'url'` — `'picker'` เมื่อ liff ไม่ null และ `liff.isInClient()` และ `liff.isLoggedIn()` และ `liff.isApiAvailable('shareTargetPicker')`
  - `export async function shareToLine(text: string, deps = {}): Promise<'sent'|'cancelled'|'url'>` — deps สำหรับ test: `{ getLiff = readyLiff, openUrl = defaultOpen }`; picker: `liff.shareTargetPicker([{ type: 'text', text }], { isMultiple: true })` → ผลมีค่า = `'sent'`, `undefined/false` = `'cancelled'`; throw → `console.error` แล้วเปิด URL คืน `'url'`; `getLiff` throw → เปิด URL
  - `defaultOpen(url)`: `window.open(url, '_blank', 'noopener')`; ถ้าคืน null → `location.href = url`

- [ ] **Step 1: เขียน test ที่ fail** — `tests/line-share.test.js`:
  - `lineShareUrl('ก\nข & #1 🏸')` === `'https://line.me/R/share?text=' + encodeURIComponent('ก\nข & #1 🏸')` และไม่มี `\n`, ` `, `&` ดิบหลัง `text=`
  - `shareMode({ liff: null })` === `'url'`; fake liff (inClient true, loggedIn true, api true) → `'picker'`; แต่ละ flag false → `'url'`
  - `shareToLine` กับ fake liff picker คืน `{status:'success'}` → `'sent'` และส่ง `[{type:'text', text}]`; คืน `undefined` → `'cancelled'`; throw → `openUrl` ถูกเรียกด้วย `lineShareUrl(text)` และคืน `'url'`; `getLiff` คืน null → `'url'`; `getLiff` throw → `'url'`
- [ ] **Step 2: รัน** `node --test tests/line-share.test.js` → FAIL (ไม่มีโมดูล)
- [ ] **Step 3: implement** ตาม Interfaces; ใน liff.js `readyLiff` ใช้ `loadSdk()` เดิม + `liff.init({ liffId: LIFF_ID })` ครั้งเดียว
- [ ] **Step 4: รัน** `npm run test:unit` → ผ่านทั้งหมด (เพิ่มไฟล์ test ในสคริปต์แล้ว)
- [ ] **Step 5: ไม่ commit** (ผู้ใช้สั่งเอง)

### Task 2: ปุ่ม "ส่งเข้า LINE" + sw.js

**Files:**
- Modify: `js/views/announce.js` (export ปุ่มใหม่), `js/views/admin-session.js`, `js/views/session.js` (วางข้างปุ่มคัดลอกประกาศ), `js/views/bill.js` (ข้างคัดลอกสรุป), `sw.js`

**Interfaces:**
- Consumes: `shareToLine(text)` จาก Task 1
- Produces (announce.js): `export function shareLineButton(getText: () => string|null, props = {}): HTMLButtonElement` — ปุ่ม `[icon('send'), 'ส่งเข้า LINE']`; ตอนกด: `getText()` null → ไม่ทำอะไร; disabled ระหว่างรอ `shareToLine`; ผล `'sent'` → `toast('ส่งเข้า LINE แล้ว')`

- [ ] **Step 1:** เพิ่ม `shareLineButton` ใน announce.js; ประกาศใช้ text เดียวกับ `copyAnnouncementButton` (`formatAnnouncement(session, entries, sessionUrl(session.id))`) — แยกการสร้าง text เป็นฟังก์ชันภายในใช้ร่วมกัน
- [ ] **Step 2:** วางปุ่มทุกที่ที่มี `copyAnnouncementButton` (admin-session.js, session.js) ถัดจากปุ่มคัดลอก ใช้ props ชุดเดียวกัน
- [ ] **Step 3:** bill.js วางปุ่มถัดจาก "คัดลอกสรุป" ใช้ text เดียวกับ `copySummary`
- [ ] **Step 4:** sw.js เพิ่ม `'js/line-share.js'` ใน SHELL, CACHE → `'badminton-shell-v9'`
- [ ] **Step 5: รัน** `npm run test:unit` → ผ่านทั้งหมด (รวม sw.test)
- [ ] **Step 6: ตรวจด้วยมือ (emulator + dev server):** หน้ารอบ/หน้าจัดการรอบ/หน้าเก็บเงิน เห็นปุ่ม "ส่งเข้า LINE"; กด → เปิดแท็บ `line.me/R/share?text=…` ที่ข้อความตรงกับปุ่มคัดลอก
- [ ] **Step 7: ไม่ commit**

## หลังจบ (ผู้ใช้)
- เปิด shareTargetPicker ใน LINE Developers (LIFF app) แล้วทดสอบในแอป LINE จริง หลัง push
