// Unit test: ภาพประกอบ (img/court/<ชุด>/) — โหลดเฉพาะที่ใช้ เก็บแยกจากตัวแอป และห้ามแก้ภาพทับชื่อเดิม
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { ART, artUrl, createArt } from '../js/art.js';
import { HEROES } from '../js/views/hero.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const sw = readFileSync(ROOT + 'sw.js', 'utf8');

// เครื่องผู้ใช้เก็บภาพไว้ถาวร: แก้ภาพ = ขึ้นเลขโฟลเดอร์ใหม่ (js/art.js + sw.js) แล้วจดลายนิ้วมือใหม่ที่นี่
const PRINTS = {
  'bench.webp': '0ebbf65485a2',
  'low.webp': 'ce77b154ee01',
};

describe('ไฟล์ภาพ', () => {
  it('ที่อยู่ของภาพ', () => assert.equal(artUrl('bench'), 'img/court/1/bench.webp'));
  it('ภาพในโฟลเดอร์ตรงกับลายนิ้วมือที่จดไว้', () => {
    const now = Object.fromEntries(readdirSync(ROOT + ART).map((f) => [f, createHash('sha256').update(readFileSync(ROOT + ART + f)).digest('hex').slice(0, 12)]));
    assert.deepEqual(now, PRINTS);
  });
  it('ภาพหัวหน้าทุกหน้ามีไฟล์จริง', () => {
    assert.deepEqual(Object.keys(HEROES), ['sign', 'home', 'bill']);
    for (const name of Object.values(HEROES)) assert.ok(`${name}.webp` in PRINTS, name);
  });
});

describe('โหลดภาพ', () => {
  /** ภาพปลอม: ok(url) บอกว่าโหลดได้ไหม */
  const make = (ok) => {
    const asked = [];
    const art = createArt(async (url) => { asked.push(url); if (!ok(url)) throw new Error('ไม่มีเน็ต'); });
    return { ...art, asked };
  };
  it('ครบทุกภาพ = true และครั้งต่อไปรู้ทันทีว่าพร้อม', async () => {
    const a = make(() => true);
    assert.equal(a.ready(['bench']), false);
    assert.equal(await a.load(['bench', 'low']), true);
    assert.equal(a.ready(['bench', 'low']), true);
  });
  it('ขอพร้อมกันหลายครั้ง โหลดครั้งเดียว', async () => {
    const a = make(() => true);
    await Promise.all([a.load(['bench']), a.load(['bench'])]);
    await a.load(['bench']);
    assert.deepEqual(a.asked, ['img/court/1/bench.webp']);
  });
  it('พลาดบางภาพ = false แล้วเรียกใหม่ได้', async () => {
    let online = false;
    const a = make((u) => online || u.endsWith('bench.webp'));
    assert.equal(await a.load(['bench', 'low']), false);
    assert.equal(a.ready(['bench', 'low']), false);
    online = true;
    assert.equal(await a.load(['bench', 'low']), true);
    assert.equal(a.asked.length, 3);
  });
});

describe('service worker เก็บภาพแยกจากตัวแอป', () => {
  const HOST = 'https://x.test/app/';
  /** รัน sw.js จริงกับ Cache/เน็ตจำลองในหน่วยความจำ */
  function boot({ stores = {}, net = async () => new Response('ภาพ') } = {}) {
    const on = {};
    const asked = [];
    const all = new Map(Object.entries(stores).map(([k, v]) => [k, new Map(Object.entries(v).map(([p, t]) => [HOST + p, t]))]));
    const key = (r) => new URL(typeof r === 'string' ? r : r.url, HOST).href;
    const open = async (name) => {
      if (!all.has(name)) all.set(name, new Map());
      const m = all.get(name);
      return {
        match: async (r) => (m.has(key(r)) ? new Response(m.get(key(r))) : undefined),
        put: async (r, res) => { m.set(key(r), await res.text()); },
      };
    };
    const self = {
      location: new URL(HOST + 'sw.js'), navigator: { onLine: true }, clients: { claim() {} }, skipWaiting() {},
      addEventListener: (t, f) => { on[t] = f; },
    };
    vm.runInNewContext(sw, {
      self, URL, Response, Request, Promise, setTimeout, Date, Set, Map, console,
      caches: { open, keys: async () => [...all.keys()], delete: async (k) => all.delete(k) },
      fetch: async (r) => { asked.push(key(r)); return net(r); },
    });
    const get = async (path) => {
      let out;
      const late = [];
      on.fetch({ request: { url: HOST + path, method: 'GET', mode: 'no-cors' }, respondWith: (p) => { out = p; }, waitUntil: (p) => late.push(p) });
      const res = await out;
      await Promise.all(late);
      return res;
    };
    const activate = async () => { let p; on.activate({ waitUntil: (x) => { p = x; } }); await p; };
    return { get, activate, all, asked };
  }
  const STORE = `tobgan-art-${ART.match(/(\d+)\/$/)[1]}`;

  it('ภาพไม่อยู่ใน SHELL (ไม่งั้นทุกคนโหลดใหม่ทุกครั้งที่ปล่อยเวอร์ชัน)', () => {
    assert.doesNotMatch(sw.match(/const SHELL = \[([\s\S]*?)\];/)[1], /img\/court/);
  });
  it('โหลดครั้งแรกเก็บไว้ในที่เก็บภาพ ครั้งต่อไปไม่ใช้เน็ต', async () => {
    const w = boot();
    assert.equal(await (await w.get(artUrl('bench'))).text(), 'ภาพ');
    assert.equal(await (await w.get(artUrl('bench'))).text(), 'ภาพ');
    assert.equal(w.asked.length, 1);
    assert.deepEqual([...w.all.get(STORE).keys()], [HOST + artUrl('bench')]);
  });
  it('คำตอบที่ไม่ใช่ภาพ (404) ไม่ถูกเก็บ', async () => {
    const w = boot({ net: async () => new Response('ไม่พบ', { status: 404 }) });
    assert.equal((await w.get(artUrl('bench'))).status, 404);
    assert.equal(w.all.get(STORE)?.size ?? 0, 0);
  });
  it('ปล่อยเวอร์ชันใหม่: ลบตัวแอปชุดเก่าและภาพชุดเก่า ภาพชุดปัจจุบันอยู่ต่อ', async () => {
    const w = boot({ stores: { 'badminton-shell-v1-x': {}, 'tobgan-art-0': {}, [STORE]: { [artUrl('bench')]: 'เดิม' }, 'ของแอปอื่น': {} } });
    await w.activate();
    assert.deepEqual([...w.all.keys()], [STORE, 'ของแอปอื่น']);
    assert.equal(await (await w.get(artUrl('bench'))).text(), 'เดิม');
    assert.equal(w.asked.length, 0);
  });
});
