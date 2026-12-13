// Unit test: js/line-share.js — ปุ่ม "ส่งเข้า LINE" (shareTargetPicker / หน้าแชร์ของ LINE)
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { lineShareUrl, shareMode, shareToLine, openInNewTab } from '../js/line-share.js';

function fakeLiff({ inClient = true, loggedIn = true, api = true, pick } = {}) {
  const calls = [];
  return {
    calls,
    isInClient: () => inClient,
    isLoggedIn: () => loggedIn,
    isApiAvailable: (name) => api && name === 'shareTargetPicker',
    shareTargetPicker: async (msgs, opts) => { calls.push([msgs, opts]); return pick ? pick() : { status: 'success' }; },
  };
}

describe('lineShareUrl', () => {
  it('encode ข้อความครบ (ขึ้นบรรทัด/ไทย/อีโมจิ/&/#)', () => {
    const text = 'ก\nข & #1 🏸';
    const url = lineShareUrl(text);
    assert.equal(url, 'https://line.me/R/share?text=' + encodeURIComponent(text));
    const q = url.slice(url.indexOf('text=') + 5);
    assert.ok(!/[\n &#]/.test(q));
  });
});

describe('shareMode', () => {
  it('ไม่มี liff → url', () => assert.equal(shareMode({ liff: null }), 'url'));
  it('ในแอป LINE + login + API ใช้ได้ → picker', () => assert.equal(shareMode({ liff: fakeLiff() }), 'picker'));
  it('ไม่อยู่ในแอป LINE → url', () => assert.equal(shareMode({ liff: fakeLiff({ inClient: false }) }), 'url'));
  it('ยังไม่ login → url', () => assert.equal(shareMode({ liff: fakeLiff({ loggedIn: false }) }), 'url'));
  it('API ใช้ไม่ได้ → url', () => assert.equal(shareMode({ liff: fakeLiff({ api: false }) }), 'url'));
});

describe('shareToLine', () => {
  const text = 'ประกาศ\nรอบนี้';
  function opener() {
    const opened = [];
    return { opened, openUrl: (u) => opened.push(u) };
  }

  it('picker สำเร็จ → sent และส่งข้อความ text เดียว', async () => {
    const liff = fakeLiff();
    const o = opener();
    assert.equal(await shareToLine(text, { isLineApp: () => true, getLiff: async () => liff, openUrl: o.openUrl }), 'sent');
    assert.deepEqual(liff.calls[0][0], [{ type: 'text', text }]);
    assert.equal(o.opened.length, 0);
  });

  it('ปิด picker (undefined) → cancelled ไม่เปิดหน้าแชร์', async () => {
    const o = opener();
    const r = await shareToLine(text, { isLineApp: () => true, getLiff: async () => fakeLiff({ pick: () => undefined }), openUrl: o.openUrl });
    assert.equal(r, 'cancelled');
    assert.equal(o.opened.length, 0);
  });

  it('picker error → เปิดหน้าแชร์ของ LINE', async () => {
    const o = opener();
    const origErr = console.error; console.error = () => {};
    try {
      const r = await shareToLine(text, { isLineApp: () => true, getLiff: async () => fakeLiff({ pick: () => { throw new Error('not enabled'); } }), openUrl: o.openUrl });
      assert.equal(r, 'fallback');
    } finally { console.error = origErr; }
    assert.deepEqual(o.opened, [lineShareUrl(text)]);
  });

  it('ไม่มี LIFF → url', async () => {
    const o = opener();
    assert.equal(await shareToLine(text, { isLineApp: () => true, getLiff: async () => null, openUrl: o.openUrl }), 'url');
    assert.deepEqual(o.opened, [lineShareUrl(text)]);
  });

  it('เริ่ม LIFF ไม่สำเร็จ → url', async () => {
    const o = opener();
    const origErr = console.error; console.error = () => {};
    try {
      assert.equal(await shareToLine(text, { isLineApp: () => true, getLiff: async () => { throw new Error('sdk'); }, openUrl: o.openUrl }), 'url');
    } finally { console.error = origErr; }
    assert.deepEqual(o.opened, [lineShareUrl(text)]);
  });

  it('นอกแอป LINE → url ไม่เรียก picker', async () => {
    const liff = fakeLiff({ inClient: false });
    const o = opener();
    assert.equal(await shareToLine(text, { isLineApp: () => true, getLiff: async () => liff, openUrl: o.openUrl }), 'url');
    assert.equal(liff.calls.length, 0);
  });
});

describe('shareToLine นอกแอป LINE (กัน popup blocker)', () => {
  it('ไม่ใช่แอป LINE → เปิดหน้าแชร์ทันที (ก่อน await) ไม่โหลด LIFF', async () => {
    const opened = [];
    let loaded = false;
    const p = shareToLine('x', { isLineApp: () => false, getLiff: async () => { loaded = true; return null; }, openUrl: (u) => opened.push(u) });
    assert.deepEqual(opened, [lineShareUrl('x')]);   // เปิดแบบ synchronous ใน click handler
    assert.equal(await p, 'url');
    assert.equal(loaded, false);
  });
});

describe('shareToLine picker error → fallback', () => {
  it('คืน fallback (ให้ UI แจ้งเตือน) และเปิดหน้าแชร์', async () => {
    const opened = [];
    const origErr = console.error; console.error = () => {};
    try {
      const r = await shareToLine('x', { isLineApp: () => true, getLiff: async () => fakeLiff({ pick: () => { throw new Error('off'); } }), openUrl: (u) => opened.push(u) });
      assert.equal(r, 'fallback');
    } finally { console.error = origErr; }
    assert.equal(opened.length, 1);
  });
});

describe('openInNewTab', () => {
  it('เปิดแท็บได้ → ตัด opener ไม่เปลี่ยนหน้าแอป', () => {
    const win = {};
    const env = { open: () => win, location: { href: 'app' } };
    openInNewTab('u', env);
    assert.equal(win.opener, null);
    assert.equal(env.location.href, 'app');
  });
  it('โดน popup blocker (null) → เปลี่ยนหน้าแทน', () => {
    const env = { open: () => null, location: { href: 'app' } };
    openInNewTab('u', env);
    assert.equal(env.location.href, 'u');
  });
});
