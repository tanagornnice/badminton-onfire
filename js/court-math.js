// สนามจริงในหน้าคิวสด (pure — ทดสอบใน Node ได้): ใครอยู่ฝั่งไหน มุมกล้อง และลำดับตีโต้ 1 แต้ม
// พิกัดเป็นเมตรจากกลางสนาม: x ขวา, y สูง, z เข้าหาจอ (ฝั่งใกล้ = z บวก, เน็ต = 0)
import { ACTS, HITS } from './court-meta.js';
import { resultWinner } from './stats.js';
import { toMillis } from './roster.js';

// ---------- ใครอยู่ตรงไหน ----------

/** ทีมของฉันอยู่ฝั่งใกล้จอเสมอ (เฉพาะการแสดงผล); ไม่ได้อยู่ในเกม = A บน (ไกล) B ล่าง (ใกล้) */
export function sides(game, myId) {
  const flip = Boolean(myId) && game.teamA.includes(myId);
  return { near: flip ? game.teamA : game.teamB, far: flip ? game.teamB : game.teamA, flip };
}

/** เกมเดียวกันที่ A = ทีมที่เห็นอยู่บน — ใช้พิมพ์สกอร์ให้เรียงบน–ล่างตามภาพ */
export const topFirst = (g, flip) => (flip
  ? { ...g, teamA: g.teamB, teamB: g.teamA, scoreA: g.scoreB, scoreB: g.scoreA, scoreA2: g.scoreB2, scoreB2: g.scoreA2 } : g);

/**
 * คอร์ทที่โชว์ใหญ่บนมือถือ: คอร์ทของฉัน → คอร์ทว่างที่ฉันจะได้ลง → คอร์ทแรก
 * @param {Array<{id:number, players:string[]|null, holder:string[]|null}>} courts players = null คือว่าง, holder = ทีมที่ครองคอร์ทอยู่
 */
export function focusCourt(courts, myId, iAmNext) {
  const mine = myId && courts.find((c) => (c.players ?? c.holder)?.includes(myId));
  return (mine || (iAmNext && courts.find((c) => !c.players)) || courts[0])?.id ?? null;
}

const FRESH_MS = 60000;

/**
 * เกมของคอร์ทเปลี่ยน → ฉากควรเล่นอะไร; เพิ่งเปิดหน้า, เกมถูกยกเลิก หรือเกิดขึ้นนานแล้ว (จอเพิ่งกลับมาเปิด) = null
 * @param {string|null|undefined} was id เกมที่เห็นก่อนหน้า (undefined = ยังไม่เคยเห็นคอร์ทนี้)
 * @param {string|null} now
 * @returns {{act:'enter'}|{act:'leave', side:'near'|'far'|null}|null} side = ฝั่งที่ชนะ, null = เสมอหรือไม่รู้ผล
 */
export function courtMove(was, now, games, myId, nowMs) {
  if (was === undefined || was === now) return null;
  const game = games.find((g) => g.id === (now ?? was));
  if (!game || nowMs - toMillis(now ? game.startedAt : game.endedAt) > FRESH_MS) return null;
  if (now) return { act: 'enter' };
  if (game.status !== 'done') return null;
  const winner = resultWinner(game);
  return { act: 'leave', side: winner && ((winner === 'A') === sides(game, myId).flip ? 'near' : 'far') };
}

/** ภาพของผู้เล่น: ฉัน = ส้ม, ฝั่งใกล้ = ขาว, ฝั่งไกล = น้ำเงิน */
export function kitArt({ me, far, figure }) {
  const kit = `${far ? 'far' : 'near'}-${figure}`;
  return { kit, sheet: `${far ? 'n' : me ? 'o' : 'w'}-${figure}`, shadow: `${kit}-s` };
}

// ---------- กล้อง (ต้องตรงกับตอนเรนเดอร์ภาพ hall / net / ผู้เล่น) ----------

export const FRAME = { w: 390, h: 450 };   // กรอบภาพที่กล้องมอง (px)
const EYE = [0, 5.3, 11.4];
const LOOK = [0, 0, 0.45];
const ZOOM = 0.76;
const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => a.map((v) => v / Math.hypot(...a));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const DEEP = unit(sub(LOOK, EYE));
const RIGHT = unit(cross(DEEP, [0, 1, 0]));
const UP = cross(RIGHT, DEEP);

/** จุดในสนาม → ตำแหน่งในกรอบภาพ; m = px ต่อเมตรที่ระยะนั้น */
export function proj(p) {
  const d = sub(p, EYE);
  const m = FRAME.h / (dot(d, DEEP) * ZOOM);
  return { x: FRAME.w / 2 + dot(d, RIGHT) * m, y: FRAME.h / 2 - dot(d, UP) * m, m };
}

// จอข้างสนาม (แถวในกรอบภาพ 390 × 450): ยอดหัวคนฝั่งไกล กับขอบล่างที่ต้องเห็น (พื้นใต้เท้าคนฝั่งใกล้พอวางป้ายชื่อ)
const COVER = { top: 94, bottom: 400, near: 330, hall: 640 };

/**
 * ซูมสนามให้เต็มช่องขนาดไหนก็ได้: คนฝั่งไกลอยู่ใต้หัวคอร์ท คนฝั่งใกล้ชิดขอบล่าง ภาพเต็มความกว้าง
 * @param {{w:number, h:number, head:number}} box head = หัวคอร์ทสูงกี่ px
 * @returns {{k:number, drop:number}} ซูม และเลื่อนลงกี่ px (มากกว่า 0 = มีที่ว่างเหนือภาพ)
 */
export function coverFit({ w, h, head }) {
  const { top, bottom, near, hall } = COVER;
  const k = Math.max(w / hall, Math.min((h - head) / (bottom - top), Math.max(w / FRAME.w, Math.min(h / bottom, w / near))));
  return { k, drop: Math.max(h - bottom * k, head - top * k) };
}

const isFar = (i) => i > 1;   // ลำดับคน: ใกล้ 2 ไกล 2
const TAG_EDGE = 4;
const TAG_DROP = [10, 10, 5, 5];   // ป้ายอยู่ใต้เท้ากี่ px

/**
 * มุมซ้ายบนของป้ายชื่อ: กึ่งกลางใต้เท้า; คู่เดียวกันทับกัน = แยกออกข้าง ๆ เท่ากัน; ไม่ตกขอบสนาม
 * (ป้ายกว้างไม่เกิน 44% ของสนามใน css จึงวางคู่กันได้เสมอ)
 * @param {Array<{x:number,y:number}>} feet ตำแหน่งเท้า (px บนจอ) ใกล้ 2 ไกล 2
 * @param {Array<{w:number,h:number}>} tags
 * @param {{w:number,h:number}} box
 */
export function tagSpots(feet, tags, box) {
  const out = feet.map((f, i) => ({ x: f.x - tags[i].w / 2, y: Math.min(f.y + TAG_DROP[i], box.h - TAG_EDGE - tags[i].h) }));
  for (const [l, r] of [[0, 1], [2, 3]]) {
    const over = Math.max(0, out[l].x + tags[l].w + TAG_EDGE - out[r].x);
    out[l].x = Math.max(TAG_EDGE, out[l].x - over / 2);
    out[r].x = Math.max(out[l].x + tags[l].w + TAG_EDGE, out[r].x + over / 2);
    out[r].x = Math.min(box.w - TAG_EDGE - tags[r].w, out[r].x);
    out[l].x = Math.min(out[l].x, out[r].x - TAG_EDGE - tags[l].w);
  }
  return out;
}

const HEAD = 1.74;        // เมตร: ยอดผมตอนยืนและวิ่ง (วัดจากภาพทุกเฟรม)
const HEAD_HALF = 0.13;
const HEAD_GAP = 3;       // px ระหว่างขอบล่างของป้ายกับหัว
const HEAD_NEAR = 30;     // px: หัวเข้ามาใกล้ขอบป้ายเท่านี้ = เริ่มยกป้าย

/** หัวของคนที่ยืนตรงนี้ (px บนจอ): x กึ่งกลาง, y ยอดหัว, r ครึ่งความกว้าง; person.up = กระโดดสูงกี่เมตร */
export const headAt = (foot, person = {}) => ({ x: foot.x, y: foot.y - (HEAD + (person.up ?? 0)) * foot.m, r: HEAD_HALF * foot.m });

/**
 * คนฝั่งใกล้วิ่งไปหน้าเน็ตแล้วหัวอยู่ใต้ป้ายชื่อฝั่งไกล → ยกป้ายให้พ้นหัว ค่อย ๆ ยกตั้งแต่หัวเข้ามาใกล้
 * @param {Array<{x:number,y:number}>} spots จาก tagSpots
 * @param {Array<{w:number,h:number}>} tags
 * @param {Array<{x:number,y:number,r:number}>} heads หัวของคนฝั่งใกล้
 */
export function clearHeads(spots, tags, heads) {
  return spots.map((s, i) => {
    if (!isFar(i)) return s;
    const lifts = heads.map((head) => {
      const away = Math.max(s.x - (head.x + head.r), head.x - head.r - (s.x + tags[i].w), 0);
      return Math.max(0, s.y + tags[i].h + HEAD_GAP - head.y) * Math.max(0, 1 - away / HEAD_NEAR);
    });
    return { x: s.x, y: s.y - Math.max(0, ...lifts) };
  });
}

// ---------- ตีโต้ 1 แต้ม: เวลา (ms) → ท่าและตำแหน่งของทุกคน ----------

/** จุดยืน [x, z]: ฝั่งใกล้ ซ้าย ขวา, ฝั่งไกล ซ้าย ขวา */
export const SPOTS = [[-1.45, 4], [1.45, 4], [-1.45, -3.4], [1.45, -3.4]];

// ใครตี ท่าอะไร ยืนตรงไหน แล้วลูกลอยไปหาคนถัดไป: กี่ ms, สูงสุดกี่เมตร, ออกตัวแรงแค่ไหน
const HIT_LIST = [
  { who: 0, act: 'clear', at: [-1.45, 4], fly: 1040, top: 2.92, push: 1.45 },
  { who: 3, act: 'clear', at: [1.45, -4.5], fly: 880, top: 2.95, push: 1.7 },
  { who: 1, act: 'net', at: [1.0, 2.05], fly: 560, top: 1.86, push: 1.2 },
  { who: 2, act: 'lift', at: [-0.95, -2.0], fly: 1200, top: 3.35, push: 1.0 },
  { who: 0, act: 'smash', at: [-1.0, 4.35], fly: 330, push: 1.15 },
];
const LAND = [0.55, 0.06, -4.7];
const BOUNCE_MS = 300;
const REST_MS = 520;
const BACK_MS = 760;

const lerp = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u);
/** จุดที่ไม้โดนลูก */
function contact({ who, act, at }) {
  const [x, y, z] = HITS[act];
  const s = isFar(who) ? -1 : 1;
  return [at[0] + x * s, y, at[1] + z * s];
}
/** ทางลูก: โค้งถึงความสูง top กลางทาง */
const arc = (a, b, top, push) => (u) => {
  const e = 1 - (1 - u) ** push;
  return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * u + 4 * (top - (a[1] + b[1]) / 2) * u * (1 - u), a[2] + (b[2] - a[2]) * e];
};

const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2);
/** ตำแหน่งตอน t: การเดินล่าสุดที่เริ่มแล้ว (เดินใหม่ทับของเก่าได้ โดยออกจากจุดที่อยู่ตอนนั้น) */
function placeAt(moves, spot, t) {
  const m = moves.findLast((x) => x.at <= t);
  return m ? lerp(m.from, m.to, ease(Math.min(1, (t - m.at) / m.ms))) : spot;
}

const PLAN = (() => {
  const people = SPOTS.map(() => ({ moves: [], acts: [] }));
  const flights = [];
  const orders = [];   // การเดินทั้งหมด เรียงตามเวลาก่อนค่อยหาจุดออกตัว
  const go = (who, at, to, ms) => orders.push({ who, at, to, ms });
  const swing = (who, at, name) => people[who].acts.push({ at, name });
  const lead = (name) => ACTS[name].hit;

  swing(0, 0, 'clear');
  let t = lead('clear');
  const hitMs = HIT_LIST.map((hit, i) => { const at = t; if (i < 4) t += hit.fly; return at; });
  HIT_LIST.slice(1).forEach((hit, i) => swing(hit.who, hitMs[i + 1] - lead(hit.act), hit.act));
  // เดินไปหาลูกให้ถึงก่อนเริ่มเหวี่ยง
  const reach = (n, at, spare = 0) => go(HIT_LIST[n].who, at, HIT_LIST[n].at, hitMs[n] - lead(HIT_LIST[n].act) - spare - at);
  reach(1, hitMs[0] + 90);
  reach(2, hitMs[0] + 560, 40);
  reach(3, hitMs[1] + 430, 10);
  reach(4, hitMs[3] + 90);
  // คนที่ไม่ได้ตีขยับช่วยคู่
  go(0, hitMs[0] + 420, [-0.55, 4.3], 560);
  go(3, hitMs[1] + 420, [0.9, -3.9], 620);
  go(1, hitMs[2] + 330, [1.35, 2.9], 620);
  go(3, hitMs[3] + 150, [1.3, -3.6], 500);
  go(2, hitMs[3] + 520, [-1.2, -3.0], 640);
  go(3, hitMs[4] + 60, [0.95, -3.9], 300);
  const down = hitMs[4] + HIT_LIST[4].fly;
  const home = down + BOUNCE_MS + REST_MS;
  SPOTS.forEach((spot, i) => go(i, home, spot, BACK_MS));

  orders.sort((a, b) => a.at - b.at);
  for (const { who, at, to, ms } of orders) {
    const { moves } = people[who];
    const from = placeAt(moves, SPOTS[who], at);
    if (Math.hypot(to[0] - from[0], to[1] - from[1]) >= 0.05) moves.push({ at, ms, from, to });
  }

  HIT_LIST.forEach((hit, i) => {
    const a = contact(hit);
    const b = i < 4 ? contact(HIT_LIST[i + 1]) : LAND;
    flights.push({ at: hitMs[i], ms: hit.fly, path: arc(a, b, hit.top ?? (a[1] + b[1]) / 2 + 0.12, hit.push) });
  });
  const [x, y, z] = LAND;
  flights.push({ at: down, ms: BOUNCE_MS, path: (u) => [x + 0.35 * u, y + 0.42 * Math.max(0, Math.sin(Math.PI * u)), z - 0.45 * u] });
  return { people, flights, home, end: home + BACK_MS };
})();

export const RALLY_MS = PLAN.end;

/** ภาพของท่าตีหลังเริ่มเหวี่ยง ms นี้ — ยังไม่ขยับ/จบท่าแล้ว = null */
function swingFrame({ f, t, end }, ms) {
  if (ms < t[0] / 2 || ms >= end) return null;
  let i = 0;
  while (i < t.length - 1 && ms > (t[i] + t[i + 1]) / 2) i += 1;
  return f + i;
}

// ท่าที่กระโดด: [ลอยตั้งแต่ ms, ถึง ms, หัวสูงขึ้นกี่เมตร] → ป้ายชื่อหลบหัวได้ทัน
const LEAP = { smash: [200, 630, 0.34], joy: [100, 520, 0.21] };
const leapAt = (name, ms) => {
  const [from, to, up] = LEAP[name] ?? [0, 1, 0];
  return up * Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, (ms - from) / (to - from)))));
};

/** ภาพก้าวเท้าตามระยะที่เดินไปแล้ว: วิ่งหน้า-ถอยหลัง หรือสไลด์ข้าง */
function stepFrame({ from, to, at, ms }, far, t) {
  const s = far ? -1 : 1;
  const ahead = (from[1] - to[1]) * s;
  const right = (to[0] - from[0]) * s;
  const front = Math.abs(ahead) > Math.abs(right) * 0.9;
  const { f, n } = front ? ACTS.run : ACTS.side;
  const gone = Math.hypot(to[0] - from[0], to[1] - from[1]) * ease((t - at) / ms);
  const k = Math.floor((gone / (front ? 1.7 : 0.95)) * n) % n;
  return f + ((front ? ahead : right) > 0 ? k : n - 1 - k);
}

const PHASE = [0, 0.35, 0.6, 0.85];   // ไม่ย่อเข่าพร้อมกันทุกคน
const readyFrame = (i, t) => ACTS.idle.f + (Math.floor((t / 560 + PHASE[i]) * ACTS.idle.n) % ACTS.idle.n);

/** ยืนรอ ไม่มีลูก */
export const stillAt = () => ({ people: SPOTS.map(([x, z]) => ({ x, z, frame: ACTS.idle.f })), bird: null, done: true });

/**
 * ภาพ ณ เวลา t (ms) ของการตีโต้
 * @returns {{people:Array<{x,z,frame:number,up:number}>, bird:{at:number[], next:number[]}|null, done:boolean}} next = จุดถัดไปของลูก (ใช้หันหัวลูก)
 */
export function rallyAt(t) {
  if (t >= PLAN.end) return stillAt();
  const people = PLAN.people.map(({ moves, acts }, i) => {
    const [x, z] = placeAt(moves, SPOTS[i], t);
    const move = moves.findLast((m) => m.at <= t);
    const act = acts.findLast((a) => a.at <= t);
    // อย่างที่เริ่มทีหลังชนะ: เหวี่ยงไม้ระหว่างเดิน = ท่าตี
    const frame = act && !(move?.at > act.at) ? swingFrame(ACTS[act.name], t - act.at)
      : move && t < move.at + move.ms ? stepFrame(move, isFar(i), t) : null;
    return { x, z, frame: frame ?? readyFrame(i, t), up: act ? leapAt(act.name, t - act.at) : 0 };
  });
  const fly = t < PLAN.home ? PLAN.flights.findLast((f) => f.at <= t) : null;
  const u = fly ? Math.min(1, (t - fly.at) / fly.ms) : 0;
  return { people, bird: fly ? { at: fly.path(u), next: fly.path(Math.min(1.02, u + 0.02)) } : null, done: false };
}

// ---------- จบเกม: ดีใจแล้วเดินออกขวา · เกมใหม่: เดินเข้าจากซ้าย ----------
// rest = จุดที่ยืนก่อนออก/หลังเข้า (ป้ายชื่อเดินไปกับคนโดยห่างจากเท้าเท่าตอนยืน)

const WALK_STEP = 1.2;     // เมตรต่อ 1 รอบก้าว เท้าจึงไม่ลื่น
const JOY_WAIT = 180;      // รอกล่องจบเกมเลื่อนออก
const JOY_TIMES = 2;
const JOY_GAP = 70;        // คู่หูไม่กระโดดพร้อมกันเป๊ะ
const EDGE = (i) => (isFar(i) ? 6.6 : 4.6);   // พ้นขอบภาพ
const OUT = [[90, 1350], [0, 950], [90, 1350], [0, 950]];   // [ออกตัวช้า ms, เดิน ms] คนขวาไปก่อน
const IN = [1050, 1500, 1050, 1500];
const slowStart = (u) => u * u * (1.6 - 0.6 * u);
const walkFrame = (gone) => ACTS.walk.f + (Math.floor((gone / WALK_STEP) * ACTS.walk.n) % ACTS.walk.n);

/** @param {{side?:'near'|'far'|null, from?:number[][]}} opts side = ฝั่งที่ชนะ, from = จุดที่ทุกคนยืนอยู่ตอนเกมจบ */
export function leaveAt(t, { side = null, from = SPOTS } = {}) {
  const go = JOY_WAIT + (side ? JOY_TIMES * ACTS.joy.end + JOY_GAP : 0);
  let done = true;
  const people = from.map(([x, z], i) => {
    const u = Math.min(1, (t - go - OUT[i][0]) / OUT[i][1]);
    if (u < 1) done = false;
    if (u <= 0) {
      const joy = t - JOY_WAIT - (i % 2) * JOY_GAP;
      const happy = side === (isFar(i) ? 'far' : 'near') && joy >= 0 && joy < JOY_TIMES * ACTS.joy.end;
      return { x, z, alpha: 1, up: happy ? leapAt('joy', joy % ACTS.joy.end) : 0, frame: (happy ? swingFrame(ACTS.joy, joy % ACTS.joy.end) : null) ?? readyFrame(i, t) };
    }
    const gone = (EDGE(i) - x) * slowStart(u);
    return { x: x + gone, z, alpha: Math.min(1, (1 - u) * 5), frame: walkFrame(gone) };
  });
  return { people, rest: from, bird: null, done };
}

export function enterAt(t) {
  let done = true;
  const people = SPOTS.map(([x, z], i) => {
    const u = Math.min(1, t / IN[i]);
    if (u === 1) return { x, z, alpha: 1, frame: readyFrame(i, t) };
    done = false;
    const gone = (x + EDGE(i)) * (1 - slowStart(1 - u));
    return { x: gone - EDGE(i), z, alpha: Math.min(1, u * 5), frame: walkFrame(gone) };
  });
  return { people, rest: SPOTS, bird: null, done };
}
