// Unit test: js/boot-error.js — error แบบไหนทำอะไร (ไฟล์นี้เป็นสคริปต์ธรรมดา จึงรันในหน้าต่างจำลอง) — รันผ่าน: npm run test:unit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const CODE = readFileSync(new URL('../js/boot-error.js', import.meta.url), 'utf8');
const ORIGIN = 'https://tobgan.test';

/** element จำลองเท่าที่ไฟล์นี้ใช้ */
function el(tag) {
  const e = {
    tag, children: [], className: '', on: {}, attrs: {}, text: '',
    append(...x) { this.children.push(...x); },
    replaceChildren(...x) { this.children = x; this.text = ''; },
    setAttribute(k, v) { this.attrs[k] = v; },
    addEventListener(k, fn) { this.on[k] = fn; },
    get textContent() { return this.text + this.children.map((c) => c.textContent).join(' '); },
    set textContent(v) { this.children = []; this.text = v; },
    all(t) { return this.children.flatMap((c) => [...(c.tag === t ? [c] : []), ...(c.all?.(t) ?? [])]); },
  };
  return e;
}

function open({ ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Safari Line/15.1.0', store = {} } = {}) {
  const app = el('main'); app.text = 'กำลังโหลด…';
  const events = {}, timers = [], sent = [];
  const win = {
    addEventListener: (k, fn, capture) => { (events[k] ??= []).push({ fn, capture }); },
    dispatchEvent: (e) => { sent.push(e.type); },
    CustomEvent: class { constructor(type) { this.type = type; } },
    location: { origin: ORIGIN, href: ORIGIN + '/?j=main.SECRETCODE123456#/s/S1', reload() { sent.push('reload'); } },
    navigator: { userAgent: ua, onLine: true },
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    document: { getElementById: (id) => (id === 'app' ? app : null), createElement: el, querySelector: (s) => (s.startsWith('meta') ? { content: '71' } : app.children.find((c) => c.className.split(' ').includes(s.slice(1))) ?? null) },
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); },
    Date, JSON, String, Math, encodeURIComponent,
  };
  win.window = win;
  vm.runInNewContext(CODE, win);
  const fire = (k, e) => events[k].forEach(({ fn }) => fn(e));
  return { win, app, sent, timers, events, fire, store,
    error: (message, filename = ORIGIN + '/js/app.js') => fire('error', { message, filename, target: win }),
    reject: (reason) => fire('unhandledrejection', { reason }) };
}
const names = (p) => p.app.all('button').concat(p.app.all('a')).map((b) => b.textContent);

describe('แอปยังเริ่มไม่ได้', () => {
  it('error → หน้าเปิดแอปไม่สำเร็จ มีปุ่มลองใหม่และแจ้งปัญหา', () => {
    const p = open();
    p.error('boom');
    assert.match(p.app.textContent, /เปิดแอปไม่สำเร็จ/);
    assert.deepEqual(names(p), ['ลองใหม่', 'แจ้งปัญหาทาง LINE']);
    p.app.all('button')[0].on.click();
    assert.deepEqual(p.sent, ['reload']);
  });
  it('โหลดไฟล์สคริปต์ไม่ได้ (error เกิดที่แท็ก script ไม่ใช่ที่หน้าต่าง) → หน้าเดียวกัน', () => {
    const p = open();
    assert.equal(p.events.error[0].capture, true, 'ต้องดักแบบ capture ไม่งั้นไม่เห็น error ของแท็ก script');
    p.fire('error', { target: { tagName: 'SCRIPT', src: ORIGIN + '/js/app.js' } });
    assert.match(p.app.textContent, /เปิดแอปไม่สำเร็จ/);
  });
  it('โหลดรูปไม่ได้ → ไม่ทำอะไร', () => {
    const p = open();
    p.fire('error', { target: { tagName: 'IMG', src: ORIGIN + '/x.png' } });
    assert.equal(p.app.textContent, 'กำลังโหลด…');
  });
  it('รอนานเกินไป → บอกว่ายังเปิดไม่เสร็จ พร้อมปุ่มลองใหม่; เริ่มได้แล้ว = ไม่ขึ้น', () => {
    const p = open();
    p.timers[0].fn();
    assert.match(p.app.textContent, /ยังเปิดไม่เสร็จ/);
    assert.equal(names(p)[0], 'ลองใหม่');
    const q = open();
    q.win.appErrors.started = true;
    q.timers[0].fn();
    assert.equal(q.app.textContent, 'กำลังโหลด…');
  });
});

/** Error ที่โยนจากไฟล์ของแอป */
const thrown = (message, at = ORIGIN + '/js/data.js') => Object.assign(new Error(message), { stack: `Error: ${message}\n    at f (${at}:1:2)` });

describe('แอปเปิดอยู่แล้ว', () => {
  const started = (o) => { const p = open(o); p.win.appErrors.started = true; p.app.text = 'หน้าคิวสด'; return p; };
  it('error ที่ไม่มีใครรับ → เนื้อหาเดิมอยู่ครบ แจ้งให้แอปขึ้นแถบ', () => {
    const p = started();
    p.reject(thrown('x'));
    p.error('y');
    assert.equal(p.app.textContent, 'หน้าคิวสด');
    assert.deepEqual(p.sent, ['app-error', 'app-error']);
  });
  it('ไม่ใช่ของแอป (ส่วนขยาย, สคริปต์เว็บอื่น, ResizeObserver) → ไม่รบกวน', () => {
    const p = started();
    p.error('ResizeObserver loop completed with undelivered notifications.');
    p.error('boom', 'chrome-extension://abc/x.js');
    p.error('Script error.', '');
    p.reject(thrown('z', 'https://other.example/sdk.js'));
    p.reject(undefined);
    assert.deepEqual(p.sent, []);
  });
  it('สคริปต์ที่แอปอื่นแทรกในหน้า (ที่มาเป็นหน้าเว็บ ไม่ใช่ไฟล์ .js) หรือโยนข้อความเปล่า → ไม่รบกวน แต่จำไว้', () => {
    const p = started();
    p.error('injected', ORIGIN + '/badminton-onfire/');
    p.reject('Timeout');
    assert.deepEqual(p.sent, []);
    assert.deepEqual([...p.win.appErrors.list()].map((e) => e.text), ['injected', 'Timeout']);
  });
  it('error ของแอปที่มีลิงก์เว็บอื่นอยู่ในข้อความ → ยังเป็นของแอป', () => {
    const p = started();
    p.reject(thrown('ต้องสร้าง index ที่ https://console.example/x?y=1'));
    assert.deepEqual(p.sent, ['app-error']);
  });
});

describe('จำ error และข้อความแจ้งปัญหา', () => {
  it('เก็บ 5 อันล่าสุด', () => {
    const p = open();
    p.win.appErrors.started = true;
    for (let i = 1; i <= 7; i++) p.error('e' + i);
    assert.deepEqual([...p.win.appErrors.list()].map((e) => e.text), ['e3', 'e4', 'e5', 'e6', 'e7']);
  });
  it('ที่เก็บของเครื่องใช้ไม่ได้ หรือข้อมูลเสีย → ไม่พัง', () => {
    const p = open({ store: { 'badminton.errors': '{เสีย' } });
    p.win.localStorage.setItem = () => { throw new Error('เต็ม'); };
    p.error('boom');
    assert.match(p.app.textContent, /เปิดแอปไม่สำเร็จ/);
  });
  it('บอกเวอร์ชัน ชนิดเครื่อง และ error ล่าสุด', () => {
    const p = open();
    p.error('boom');
    const text = p.win.appErrors.report();
    assert.match(text, /เวอร์ชัน 71 · iPhone · เปิดใน LINE/);
    assert.match(text, /boom/);
  });
  it('ไม่มีรหัสเชิญ ลิงก์รอบ หรือส่วนท้ายของที่อยู่ไฟล์', () => {
    const p = open();
    p.error(`Failed to fetch ${ORIGIN}/js/x.js?j=main.SECRETCODE123456#/s/S1 now`);
    const text = p.win.appErrors.report();
    assert.match(text, /js\/x\.js now/);
    assert.doesNotMatch(text, /SECRETCODE|S1/);
  });
  it('ที่อยู่ในฐานข้อมูล (มีรหัสสมาชิกหรือรหัสเครื่อง) ไม่ติดไปด้วย', () => {
    const p = open();
    p.error('No document to update: projects/x/databases/(default)/documents/joins/main_UIDSECRET1 (ลองใหม่)');
    assert.equal(p.win.appErrors.list()[0].text, 'No document to update: projects/x/databases/(default)/documents/joins/… (ลองใหม่)');
  });
  it('info() = เวอร์ชันและเครื่อง ใช้ในหน้าแจ้งปัญหาของแอป', () => {
    const p = open();
    assert.equal(p.win.appErrors.info(), 'เวอร์ชัน 71 · iPhone · เปิดใน LINE');
    assert.ok(p.win.appErrors.report().includes(p.win.appErrors.info()));
  });
  it('ลิงก์แจ้งปัญหาเปิดหน้าแชร์ของ LINE พร้อมข้อความ', () => {
    const p = open();
    p.error('boom');
    const a = p.app.all('a')[0];
    assert.equal(decodeURIComponent(a.href.split('text=')[1]), p.win.appErrors.report());
    assert.ok(a.href.startsWith('https://line.me/R/share?text='));
  });
});
