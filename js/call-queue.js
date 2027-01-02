// เรียกลงคอร์ทเอง: เกมไหนต้องเรียก เรียงก่อนหลังยังไง เตือนคู่ถัดไปเมื่อไร (pure — ทดสอบใน Node ได้)
import { freeCourts } from './queue-state.js';
import { suggestNextGame, pairingOf } from './pairing.js';
import { teamQueue } from './team-queue.js';
import { toMillis } from './roster.js';

const FRESH_MS = 120_000;   // เริ่มมานานกว่านี้ = ไม่เรียก (เน็ตเพิ่งกลับ หรือเพิ่งแตะเปิดเสียง)
const SKEW_MS = 30_000;     // นาฬิกาเครื่องเร็วกว่า server ได้ไม่เกินเท่านี้
export const WARN = Symbol('เตือนคู่ถัดไป');

const byStart = (a, b) => { const d = toMillis(a.startedAt) - toMillis(b.startedAt); return d || a.court - b.court; };

/** งาน = { game, auto } (auto = เกมเพิ่งเริ่ม, ไม่ใช่ = แอดมินแตะเรียกซ้ำ) หรือ WARN */
export function createCallQueue(openedAt) {
  const seen = new Set();
  let jobs = [];
  let warn = false;
  const fresh = (game, now) => toMillis(game.startedAt) >= now - FRESH_MS;

  return {
    /** live = false: จำว่าเห็นแล้วแต่ไม่เรียก (ข้อมูลชุดแรกตอนเปิดหน้า หรือปิดเสียงอยู่) */
    update(games, { live, now }) {
      const playing = games.filter((g) => g.status === 'playing').sort(byStart);
      jobs = jobs.filter((j) => playing.some((g) => g.id === j.game.id));
      for (const game of playing) {
        if (seen.has(game.id)) continue;
        seen.add(game.id);
        if (live && fresh(game, now) && toMillis(game.startedAt) >= openedAt - SKEW_MS) jobs.push({ game, auto: true });
      }
    },
    again(game) { if (!jobs.some((j) => j.game.id === game.id)) jobs.push({ game, auto: false }); },
    drop(court) { jobs = jobs.filter((j) => j.game.court !== court); },
    clear() { jobs = []; warn = false; },
    has: (job) => jobs.includes(job),
    waiting: (court) => jobs.some((j) => j.game.court === court),
    size: () => jobs.length,
    next(now) {
      jobs = jobs.filter((j) => !j.auto || fresh(j.game, now));
      return jobs[0] ?? (warn ? WARN : null);
    },
    /** พูดจบแล้ว (finished = false: ถูกหยุดกลางคัน) */
    done(job, finished) {
      if (job === WARN) { warn = !finished && jobs.length > 0; return; }
      if (!jobs.includes(job)) return;
      jobs = jobs.filter((j) => j !== job);
      if (finished && job.auto) warn = true;
    },
  };
}

/** คู่ (หรือทีม) ที่ต้องเตือน เป็นฝั่งละชุดของ id — ชุดเดียวกับ "คู่ถัดไป" บนจอ; ไม่ต้องเตือน = null */
export function nextUp(session, q, games) {
  const free = freeCourts(session, games);
  if (free.length) return null;   // คู่นั้นกำลังจะถูกเรียกลงคอร์ทที่ว่างอยู่แล้ว
  if (session.queueMode === 'teams') {
    const [team] = teamQueue(session.teams || [], q.people, games, free).waiting;
    return team ? [team.players] : null;
  }
  const next = suggestNextGame(q.available, games, pairingOf(session));
  return next && [next.teamA, next.teamB].map((side) => side.map((p) => p.id));
}
