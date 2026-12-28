// Unit test: ภาพประกอบ (img/court/<ชุด>/) — โหลดเฉพาะที่ใช้ เก็บแยกจากตัวแอป และห้ามแก้ภาพทับชื่อเดิม
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { ART, artUrl, createArt } from '../js/art.js';
import { HEROES } from '../js/views/hero.js';
import { FIGURES, meArt, podiumArt } from '../js/figure.js';
import { kitArt } from '../js/court-math.js';
import { HALL, THUMBS } from '../js/court-scene.js';
import { END_ART } from '../js/views/end-pic.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const sw = readFileSync(ROOT + 'sw.js', 'utf8');

// เครื่องผู้ใช้เก็บภาพไว้ถาวร: แก้ภาพ = ขึ้นเลขโฟลเดอร์ใหม่ (js/art.js + sw.js) แล้วจดลายนิ้วมือใหม่ที่นี่
const PRINTS = {
  'bench.webp': '0ebbf65485a2',
  'bird.webp': '121b9dfebce6',
  'far-f-s.webp': 'f25ea3feec12',
  'far-m-s.webp': '2c9dabc3509b',
  'hall.webp': '969bffcd849a',
  'low.webp': 'ce77b154ee01',
  'me-f-o.webp': 'dd6f1fd88cc4',
  'me-f-w.webp': '9a1cba87be6a',
  'me-m-o.webp': 'f712eab8d17d',
  'me-m-w.webp': '63a215ca0b90',
  'me.webp': 'fa7c0f54d543',
  'n-f.webp': '4e9d83aea228',
  'n-m.webp': '4832bb47acc6',
  'near-f-s.webp': 'd61f0100fc28',
  'near-m-s.webp': 'eb9fac594ff8',
  'net.webp': 'efe7bf58378b',
  'o-f.webp': 'b356c5861e69',
  'o-m.webp': '0e099427a602',
  'pod-1-f-o.webp': '420431ee2037',
  'pod-1-f-w.webp': 'e0820bcc363e',
  'pod-1-m-o.webp': '2f48368cda98',
  'pod-1-m-w.webp': '1576e421f1cf',
  'pod-2-f-o.webp': 'd3822a56ac56',
  'pod-2-f-w.webp': '8a8552f06680',
  'pod-2-m-o.webp': '0805fa29de19',
  'pod-2-m-w.webp': '0b137dcd058d',
  'pod-3-f-n.webp': 'f1d846a1c99d',
  'pod-3-f-o.webp': '4689f8fa939e',
  'pod-3-m-n.webp': 'a9f055740712',
  'pod-3-m-o.webp': '2c3e5b0a3e97',
  'pod.webp': 'c8ec6be1d5ca',
  'thumb-free.webp': 'd068397c1601',
  'thumb.webp': 'abbd99caf1a9',
  'w-f.webp': 'c6e68db61698',
  'w-m.webp': 'ecd2ab163cc1',
};

describe('ไฟล์ภาพ', () => {
  it('ที่อยู่ของภาพ', () => assert.equal(artUrl('bench'), 'img/court/1/bench.webp'));
  it('ภาพในโฟลเดอร์ตรงกับลายนิ้วมือที่จดไว้', () => {
    const now = Object.fromEntries(readdirSync(ROOT + ART).map((f) => [f, createHash('sha256').update(readFileSync(ROOT + ART + f)).digest('hex').slice(0, 12)]));
    assert.deepEqual(now, PRINTS);
  });
  it('ภาพหัวหน้าทุกหน้ามีไฟล์จริง', () => {
    assert.deepEqual(Object.keys(HEROES), ['sign', 'home', 'bill', 'stats', 'me']);
    for (const name of Object.values(HEROES)) assert.ok(`${name}.webp` in PRINTS, name);
  });
});

describe('ภาพคน', () => {
  it('มีครบทุกแบบที่โค้ดเรียกได้', () => {
    const all = Object.keys(FIGURES).flatMap((figure) => [true, false].flatMap((me) => [meArt(figure, me), ...[1, 2, 3].map((place) => podiumArt({ place, figure, me }))]));
    assert.deepEqual(all.filter((n) => !(`${n}.webp` in PRINTS)), []);
  });
  it('คิวสด: สนาม ลูก ภาพย่อ และผู้เล่นทุกชุด', () => {
    const kits = Object.keys(FIGURES).flatMap((figure) => [[true, false], [false, false], [false, true]].map(([me, far]) => kitArt({ me, far, figure })));
    const all = [...HALL, 'bird', ...Object.values(THUMBS), ...kits.flatMap((k) => [k.sheet, k.shadow])];
    assert.deepEqual(all.filter((n) => !(`${n}.webp` in PRINTS)), []);
  });
});

describe('ภาพหลังกล่องจบเกม', () => {
  it('มีไฟล์จริง', () => assert.deepEqual(END_ART.filter((n) => !(`${n}.webp` in PRINTS)), []));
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
