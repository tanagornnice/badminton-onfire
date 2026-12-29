// Unit test: สนามจริงในหน้าคิวสด — ใครอยู่ฝั่งไหน, คอร์ทที่โชว์ใหญ่, มุมกล้อง, ลำดับตีโต้ 1 แต้ม
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SPOTS, clearHeads, courtMove, coverFit, enterAt, focusCourt, headAt, kitArt, leaveAt, proj, rallyAt, RALLY_MS, sides, stillAt, tagSpots, topFirst } from '../js/court-math.js';
import { ACTS, NET, SHEETS } from '../js/court-meta.js';

const game = { id: 'g1', teamA: ['a', 'b'], teamB: ['c', 'd'], scoreA: 21, scoreB: 15, scoreA2: 8, scoreB2: 11 };

describe('sides: ทีมของฉันอยู่ฝั่งใกล้จอ', () => {
  it('ฉันอยู่ทีม A = สลับฝั่ง', () => assert.deepEqual(sides(game, 'b'), { near: ['a', 'b'], far: ['c', 'd'], flip: true }));
  it('ฉันอยู่ทีม B / ไม่ได้อยู่ในเกม / ไม่รู้ว่าฉันคือใคร = A บน B ล่าง เหมือนเดิม', () => {
    for (const me of ['c', 'z', null]) assert.deepEqual(sides(game, me), { near: ['c', 'd'], far: ['a', 'b'], flip: false });
  });
});

describe('topFirst: สกอร์เรียงบน–ล่างตามที่เห็น', () => {
  it('สลับฝั่ง = สลับสกอร์ทุกเซ็ต ข้อมูลเดิมไม่ถูกแก้', () => {
    const t = topFirst(game, true);
    assert.deepEqual([t.scoreA, t.scoreB, t.scoreA2, t.scoreB2], [15, 21, 11, 8]);
    assert.equal(game.scoreA, 21);
  });
  it('ไม่สลับ = เกมเดิม', () => assert.equal(topFirst(game, false), game));
});

describe('focusCourt: คอร์ทที่โชว์ใหญ่บนมือถือ', () => {
  const free = (id, holder = null) => ({ id, players: null, holder });
  const busy = (id, ...players) => ({ id, players, holder: null });
  it('คอร์ทของฉันมาก่อน', () => assert.equal(focusCourt([busy(1, 'x'), free(2), busy(3, 'me')], 'me', true), 3));
  it('ทีมฉันครองคอร์ทที่ว่างอยู่ = คอร์ทของฉัน', () => assert.equal(focusCourt([free(1), free(2, ['me', 'x'])], 'me', true), 2));
  it('ฉันอยู่คู่ถัดไป = คอร์ทว่าง', () => assert.equal(focusCourt([busy(1, 'x'), free(2)], 'me', true), 2));
  it('นอกนั้น = คอร์ทแรก', () => {
    assert.equal(focusCourt([busy(1, 'x'), free(2)], 'me', false), 1);
    assert.equal(focusCourt([busy(1, 'x'), busy(2, 'y')], 'me', true), 1);
    assert.equal(focusCourt([busy(1, 'x')], null, false), 1);
  });
  it('ไม่มีคอร์ทเปิด = null', () => assert.equal(focusCourt([], 'me', true), null));
});

describe('kitArt: ส้ม = ฉันเท่านั้น', () => {
  it('ฝั่งใกล้ขาว ฝั่งไกลน้ำเงิน', () => {
    assert.deepEqual(kitArt({ me: true, far: false, figure: 'f' }), { kit: 'near-f', sheet: 'o-f', shadow: 'near-f-s' });
    assert.deepEqual(kitArt({ me: false, far: false, figure: 'm' }), { kit: 'near-m', sheet: 'w-m', shadow: 'near-m-s' });
    assert.deepEqual(kitArt({ me: false, far: true, figure: 'f' }), { kit: 'far-f', sheet: 'n-f', shadow: 'far-f-s' });
  });
});

describe('proj: ตรงกับมุมกล้องของภาพสนาม', () => {
  it('เสาเน็ตอยู่ขอบภาพเน็ต', () => {
    const [l, r] = [proj([-3.05, 1.55, 0]), proj([3.05, 1.55, 0])];
    assert.ok(Math.abs(l.x - NET[0]) < 4 && Math.abs(r.x - NET[2]) < 4, `${l.x} ${r.x}`);
    assert.ok(Math.abs(l.y - NET[1]) < 6, `${l.y}`);
  });
  it('คนใกล้จอตัวใหญ่กว่าและอยู่ต่ำกว่า', () => {
    const [near, far] = [proj([0, 0, 4]), proj([0, 0, -3.4])];
    assert.ok(near.m > far.m * 1.5 && near.y > far.y);
  });
});

describe('tagSpots: ป้ายชื่อใต้เท้า ไม่ทับกัน ไม่ตกขอบ', () => {
  const box = { w: 390, h: 384 };
  const feet = [{ x: 100, y: 330 }, { x: 290, y: 330 }, { x: 140, y: 160 }, { x: 250, y: 160 }];
  const same = (w, h) => Array(4).fill({ w, h });
  const inside = (spots, tags) => spots.forEach((s, i) => assert.ok(s.x >= 4 && s.x + tags[i].w <= box.w - 4 && s.y + tags[i].h <= box.h - 4, JSON.stringify(s)));
  const apart = (spots, tags) => [[0, 1], [2, 3]].forEach(([l, r]) => assert.ok(spots[l].x + tags[l].w + 4 <= spots[r].x + 0.01, JSON.stringify(spots)));
  it('ชื่อสั้น = กึ่งกลางใต้เท้าพอดี', () => {
    const spots = tagSpots(feet, same(60, 24), box);
    assert.deepEqual(spots.map((s) => s.x + 30), [100, 290, 140, 250]);
    assert.ok(spots.every((s, i) => s.y > feet[i].y));
  });
  it('ชื่อยาว 44% ของสนาม = เลื่อนออกจากกัน', () => {
    const tags = same(171, 44);
    const spots = tagSpots(feet, tags, box);
    inside(spots, tags);
    apart(spots, tags);
  });
  it('ยาวข้างเดียว / คนชิดขอบ / ทุกจังหวะตีโต้ ก็ไม่ทับและไม่ตกขอบ', () => {
    const tags = [{ w: 171, h: 80 }, { w: 60, h: 40 }, { w: 60, h: 40 }, { w: 171, h: 80 }];
    for (let t = 0; t <= RALLY_MS; t += 40) {
      const spots = tagSpots(rallyAt(t).people.map((p) => proj([p.x, 0, p.z])), tags, box);
      inside(spots, tags);
      apart(spots, tags);
    }
    inside(tagSpots([{ x: 5, y: 380 }, { x: 385, y: 380 }, feet[2], feet[3]], tags, box), tags);
  });
});

describe('clearHeads: ป้ายชื่อฝั่งไกลไม่บังหัวคนฝั่งใกล้', () => {
  // กล่องสนามจริงบนจอ: มือถือ 390, 360 และ iPad; ป้าย = ชื่อสั้น, ชื่อยาวบรรทัดเดียว, ชื่อ 2 บรรทัด
  const views = [{ w: 390, h: 384, k: 1, top: 0 }, { w: 360, h: 354, k: 360 / 390, top: 0 }, { w: 357, h: 295, k: 295 / 322, top: 78 }];
  const sizes = [[61, 25], [120, 25], [150, 44]];
  const place = (state, view, [w, h]) => {
    const tags = Array(4).fill({ w, h });
    const on = ([x, z]) => { const f = proj([x, 0, z]); return { x: view.w / 2 + (f.x - 195) * view.k, y: (f.y - view.top) * view.k, m: f.m * view.k }; };
    const feet = state.people.map((p) => on([p.x, p.z]));
    const rest = state.rest ? state.rest.map(on) : feet;
    const spots = tagSpots(rest, tags, view).map((s, i) => ({ x: s.x + feet[i].x - rest[i].x, y: s.y }));
    const heads = state.people.slice(0, 2).map((p, i) => headAt(feet[i], p));
    return { tags, heads, before: spots, after: clearHeads(spots, tags, heads) };
  };
  const covers = (s, tag, head) => s.x < head.x + head.r && s.x + tag.w > head.x - head.r && s.y + tag.h > head.y;
  const each = (at, end, check) => {
    for (const view of views) for (const size of sizes) {
      let last = null;
      for (let t = 0; t <= end; t += 16) { const now = place(at(t), view, size); check(now, last, `${view.w}px ป้าย ${size} ที่ ${t} ms`); last = now; }
    }
  };
  const clear = ({ tags, heads, after }, last, where) => {
    for (const j of [2, 3]) for (const head of heads) assert.ok(!covers(after[j], tags[j], head), `บังหัว ${where}`);
  };
  it('ตลอดการตีโต้', () => each(rallyAt, RALLY_MS, clear));
  it('ตอนทีมใกล้กระโดดดีใจและเดินออก / เดินเข้า', () => {
    each((t) => leaveAt(t, { side: 'near' }), 5000, clear);
    each(enterAt, 1600, clear);
  });
  it('หัวตอนกระโดดตบและดีใจ ไม่ต่ำกว่าที่วัดจากภาพจริง', () => {
    const top = {   // ยอดผม (เมตร) ทุกเฟรมของท่าที่กระโดด วัดด้วย mockups/realistic/tools/py/heads.py
      smash: [1.63, 1.59, 1.55, 1.51, 1.56, 1.65, 1.73, 1.82, 1.9, 1.97, 2.04, 2.06, 2.02, 1.95, 1.83, 1.59, 1.51, 1.53, 1.57, 1.61, 1.64],
      joy: [1.59, 1.52, 1.58, 1.74, 1.87, 1.93, 1.93, 1.9, 1.82, 1.7, 1.61, 1.61, 1.62, 1.63, 1.64],
    };
    const states = [rallyAt, (t) => leaveAt(t, { side: 'near' })].flatMap((at) => Array.from({ length: 700 }, (_, i) => at(i * 10)));
    const seen = new Set();
    for (const p of states.flatMap((s) => s.people)) {
      const hit = Object.keys(top).find((name) => p.frame >= ACTS[name].f && p.frame < ACTS[name].f + top[name].length);
      if (!hit) continue;
      seen.add(p.frame);
      const up = -headAt({ x: 0, y: 0, m: 1 }, p).y;
      assert.ok(up >= top[hit][p.frame - ACTS[hit].f], `${hit} เฟรม ${p.frame}: ${up}`);
    }
    assert.ok(seen.size > 30);
  });
  it('เลื่อนหลบแบบนุ่ม ไม่กระโดด', () => each(rallyAt, RALLY_MS, ({ after }, last, where) => {
    if (last) after.forEach((s, i) => assert.ok(Math.abs(s.y - last.after[i].y) < 5, `${s.y - last.after[i].y} ${where}`));
  }));
  it('ขยับเฉพาะแนวตั้งของฝั่งไกล; ยืนรอและชื่อสั้น = อยู่ใต้เท้าเหมือนเดิม', () => {
    each(rallyAt, RALLY_MS, ({ before, after }) => {
      assert.deepEqual(after.slice(0, 2), before.slice(0, 2));
      after.forEach((s, i) => assert.ok(s.x === before[i].x && s.y <= before[i].y));
    });
    for (const view of views) { const { before, after } = place(stillAt(), view, sizes[0]); assert.deepEqual(after, before); }
  });
});

describe('coverFit: จอข้างสนามทุกขนาดช่อง', () => {
  // [กว้าง, สูง, หัวคอร์ทสูง] ของ 1 / 2 / 3 / 4 คอร์ทบน iPad แนวนอน, 2 คอร์ทบน iPad แนวตั้ง และมือถือ
  const BOXES = [[1152, 660, 56], [569, 660, 52], [375, 690, 88], [569, 300, 46], [569, 260, 46], [385, 340, 46], [172, 330, 80], [1338, 850, 60]];
  for (const [w, h, head] of BOXES) {
    it(`${w}×${h}`, () => {
      const { k, drop } = coverFit({ w, h, head });
      const at = ([x, z]) => { const f = proj([x, 0, z]); return { x: w / 2 + (f.x - 195) * k, y: drop + f.y * k, m: f.m * k }; };
      for (const spot of SPOTS.slice(2)) assert.ok(headAt(at(spot)).y >= head - 1, 'หัวคนฝั่งไกลอยู่ใต้หัวคอร์ท');
      for (const spot of SPOTS) { const p = at(spot); assert.ok(p.x - p.m * 0.4 >= 0 && p.x + p.m * 0.4 <= w && p.y <= h, 'ยืนอยู่ในช่องครบทุกคน'); }
      assert.ok(640 * k >= w - 0.5, 'ภาพสนามเต็มความกว้าง');
      assert.ok(drop + 450 * k >= h - 0.5, 'ภาพสนามถึงขอบล่าง');
    });
  }
});

describe('ตีโต้ 1 แต้ม', () => {
  const step = 10;
  const all = Array.from({ length: Math.ceil(RALLY_MS / step) + 1 }, (_, i) => ({ t: i * step, ...rallyAt(i * step) }));
  it('เริ่มและจบที่ตำแหน่งยืน', () => {
    for (const s of [rallyAt(0), rallyAt(RALLY_MS), rallyAt(RALLY_MS + 5000)]) {
      s.people.forEach((p, i) => assert.ok(Math.hypot(p.x - SPOTS[i][0], p.z - SPOTS[i][1]) < 0.01));
    }
    assert.equal(rallyAt(RALLY_MS - 1).done, false);
    const end = rallyAt(RALLY_MS);
    assert.deepEqual([end.done, end.bird], [true, null]);
    assert.deepEqual(end.people, stillAt().people);
  });
  it('ไม่มีใครวาร์ป ทะลุเน็ต หรือออกนอกสนาม', () => {
    for (let k = 1; k < all.length; k += 1) {
      all[k].people.forEach((p, i) => {
        const was = all[k - 1].people[i];
        assert.ok(Math.hypot(p.x - was.x, p.z - was.z) <= 0.08, `คนที่ ${i} ที่ ${all[k].t} ms`);   // ≤ 8 ม./วินาที
        assert.ok(i < 2 ? p.z > 1 : p.z < -1);
        assert.ok(Math.abs(p.x) < 3.05 && Math.abs(p.z) < 6.7);
      });
    }
  });
  it('ทุกเฟรมมีอยู่จริงในแผ่นภาพ', () => {
    const last = Math.max(...all.flatMap((s) => s.people.map((p) => p.frame)));
    for (const s of all) for (const p of s.people) assert.ok(Number.isInteger(p.frame) && p.frame >= 0);
    for (const kit of Object.values(SHEETS)) assert.ok(kit.cells.length > last);
  });
  it('ลูกข้ามเน็ตสูงกว่าเน็ตทุกครั้ง และไม่กระโดด', () => {
    let over = 0;
    for (let k = 1; k < all.length; k += 1) {
      const [a, b] = [all[k - 1].bird, all[k].bird];
      if (!a || !b) continue;
      assert.ok(Math.hypot(...b.at.map((v, i) => v - a.at[i])) < 0.75, `${all[k].t} ms`);
      if (a.at[2] * b.at[2] < 0) { over += 1; assert.ok(b.at[1] > 1.53, `สูง ${b.at[1]} ที่ ${all[k].t} ms`); }
    }
    assert.equal(over, 5);
  });
  it('ไม้โดนลูกตรงจังหวะ: ทุกครั้งที่ลูกเปลี่ยนทาง มีคนอยู่ในท่าตี', () => {
    const swing = (f) => ['clear', 'smash', 'net', 'lift'].some((k) => f >= ACTS[k].f && f < ACTS[k].f + ACTS[k].t.length);
    const first = all.find((s) => s.bird);
    assert.ok(swing(first.people[0].frame));
    let was = 0;
    for (let k = 1; k < all.length; k += 1) {
      const [a, b] = [all[k - 1].bird, all[k].bird];
      if (!a || !b) continue;
      const way = Math.sign(b.at[2] - a.at[2]);
      if (was && way && way !== was) assert.ok(all[k].people.some((p) => swing(p.frame)), `${all[k].t} ms`);
      was = way || was;
    }
  });
});

describe('courtMove: เกมของคอร์ทเปลี่ยนแล้วฉากเล่นอะไร', () => {
  const NOW = 1_800_000_000_000;
  const done = (x = {}) => ({ id: 'g1', teamA: ['a', 'b'], teamB: ['c', 'd'], status: 'done', endedAt: NOW - 2000, scoreA: 21, scoreB: 15, ...x });
  const next = (x = {}) => ({ id: 'g2', teamA: ['e', 'f'], teamB: ['h', 'i'], status: 'playing', startedAt: NOW - 1000, ...x });
  const move = (was, now, games, me = null) => courtMove(was, now, games, me, NOW);

  it('เพิ่งเปิดหน้า หรือเกมเดิม = ไม่เล่น', () => {
    assert.equal(move(undefined, 'g2', [next()]), null);
    assert.equal(move(undefined, null, [done()]), null);
    assert.equal(move('g2', 'g2', [next()]), null);
    assert.equal(move(null, null, []), null);
  });
  it('จบเกม = ฝั่งที่ชนะดีใจ ตามฝั่งที่เห็นบนจอ', () => {
    assert.deepEqual(move('g1', null, [done()]), { act: 'leave', side: 'far' });            // A อยู่ไกล
    assert.deepEqual(move('g1', null, [done()], 'b'), { act: 'leave', side: 'near' });       // ฉันอยู่ A = ใกล้จอ
    assert.deepEqual(move('g1', null, [done()], 'c'), { act: 'leave', side: 'far' });
    assert.deepEqual(move('g1', null, [done({ scoreA: null, scoreB: null, winner: 'B' })]), { act: 'leave', side: 'near' });
  });
  it('เสมอ / ไม่รู้ผล = เดินออกเฉย ๆ', () => {
    assert.deepEqual(move('g1', null, [done({ scoreA2: 10, scoreB2: 21, winner: 'draw' })]), { act: 'leave', side: null });
    assert.deepEqual(move('g1', null, [done({ scoreA: null, scoreB: null })]), { act: 'leave', side: null });
  });
  it('ยกเลิกเกม (ถูกลบ) = ไม่เล่น', () => assert.equal(move('g1', null, []), null));
  it('เวลาจบยังรอ server = เพิ่งจบ', () => assert.equal(move('g1', null, [done({ endedAt: null })])?.act, 'leave'));
  it('กลับมาเปิดจอหลังเกมจบหรือเริ่มไปนานแล้ว = ไม่เล่นย้อนหลัง', () => {
    assert.equal(move('g1', null, [done({ endedAt: NOW - 61_000 })]), null);
    assert.equal(move(null, 'g2', [next({ startedAt: NOW - 61_000 })]), null);
  });
  it('เกมใหม่ลงคอร์ท = เดินเข้า แม้เกมเก่าเพิ่งจบพร้อมกัน', () => {
    assert.deepEqual(move(null, 'g2', [next()]), { act: 'enter' });
    assert.deepEqual(move('g1', 'g2', [done(), next()]), { act: 'enter' });
  });
});

describe('เดินออกและเดินเข้าคอร์ท', () => {
  const step = 10;
  const film = (at) => { const out = []; for (let t = 0; t < 20_000; t += step) { out.push(at(t)); if (out.at(-1).done) return out; } throw new Error('ไม่จบ'); };
  const isJoy = (f) => f >= ACTS.joy.f && f < ACTS.joy.f + ACTS.joy.t.length;
  const isWalk = (f) => f >= ACTS.walk.f && f < ACTS.walk.f + ACTS.walk.n;
  const smooth = (all) => {
    for (let k = 1; k < all.length; k += 1) all[k].people.forEach((p, i) => assert.ok(Math.hypot(p.x - all[k - 1].people[i].x, p.z - all[k - 1].people[i].z) <= 0.09, `คนที่ ${i} ที่ ${k * step} ms`));
    for (const s of all) {
      assert.equal(s.bird, null);
      assert.equal(s.people.length, 4);
      for (const p of s.people) assert.ok(p.alpha >= 0 && p.alpha <= 1 && SHEETS['near-f'].cells[p.frame], JSON.stringify(p));
    }
  };
  it('ฝั่งที่ชนะดีใจอยู่กับที่ก่อน อีกฝั่งไม่ดีใจ แล้วทุกคนเดินออกขวาจนหาย', () => {
    for (const [side, happy] of [['near', [0, 1]], ['far', [2, 3]]]) {
      const all = film((t) => leaveAt(t, { side }));
      smooth(all);
      for (let i = 0; i < 4; i += 1) {
        const joys = all.filter((s) => isJoy(s.people[i].frame));
        assert.equal(joys.length > 0, happy.includes(i), `${side} คนที่ ${i}`);
        for (const s of joys) assert.deepEqual([s.people[i].x, s.people[i].z], SPOTS[i]);
        assert.ok(all.some((s) => isWalk(s.people[i].frame)));
      }
      const firstStep = all.findIndex((s) => s.people.some((p) => isWalk(p.frame)));
      const lastJoy = all.findLastIndex((s) => s.people.some((p) => isJoy(p.frame)));
      assert.ok(firstStep > lastJoy, 'เริ่มเดินหลังดีใจจบ');
      for (const p of all.at(-1).people) assert.ok(p.alpha === 0 && p.x > 3.05);
    }
  });
  it('ไม่มีผู้ชนะ = ไม่มีใครดีใจ และจบเร็วกว่า', () => {
    const all = film((t) => leaveAt(t));
    smooth(all);
    assert.ok(all.every((s) => s.people.every((p) => !isJoy(p.frame))));
    assert.ok(all.length < film((t) => leaveAt(t, { side: 'near' })).length);
  });
  it('จบเกมกลางการตีโต้ = เดินออกจากจุดที่ยืนอยู่ ไม่วาร์ปกลับที่เดิม', () => {
    const from = rallyAt(2400).people.map((p) => [p.x, p.z]);
    assert.notDeepEqual(from, SPOTS);
    const all = film((t) => leaveAt(t, { side: 'far', from }));
    smooth(all);
    assert.deepEqual(all[0].people.map((p) => [p.x, p.z]), from);
    assert.deepEqual(all[0].rest, from);
  });
  it('คู่ใหม่เดินเข้าจากซ้ายไปหยุดที่จุดยืน', () => {
    const all = film(enterAt);
    smooth(all);
    for (const p of all[0].people) assert.ok(p.x < -3.05 && p.alpha === 0);
    const end = all.at(-1);
    assert.deepEqual(end.people.map((p) => [p.x, p.z]), SPOTS);
    assert.ok(end.people.every((p) => p.alpha === 1 && !isWalk(p.frame)));
    assert.deepEqual(end.rest, SPOTS);
    assert.ok(all.some((s) => isWalk(s.people[1].frame)));
  });
  it('คู่เดียวกันไม่เดินทะลุกัน', () => {
    for (const at of [enterAt, (t) => leaveAt(t, { side: 'near' })]) {
      for (const s of film(at)) for (const [l, r] of [[0, 1], [2, 3]]) assert.ok(s.people[l].x <= s.people[r].x + 0.01);
    }
  });
});
