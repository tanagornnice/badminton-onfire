// โหมดทีมคงที่ — ผู้ชนะอยู่ต่อ (pure — ไม่มี Firebase import, ทดสอบใน Node ได้)
// กติกา:
//   ทีม = { id:'t1', players:[entryId, entryId] }
//   ผู้ครองคอร์ท = ผู้ชนะของเกม done ล่าสุดในคอร์ทนั้น (ต้องมี teamAId, ทีมยังอยู่ใน teams)
//   streak = จำนวนเกม done ติดกันล่าสุดในคอร์ทนั้นที่ทีมนี้ลงเล่น; ครบ MAX_STREAK = ต้องออก
//   ทุกอย่างคำนวณจากประวัติเกม (ยกเลิกเกมล่าสุด = ลบเกม → สถานะย้อนกลับเอง)
import { toMillis } from './roster.js';
import { resultWinner } from './stats.js';

export const MAX_STREAK = 2;

const lvl = (p) => (Number.isFinite(p?.level) ? p.level : 0);

/** เวลา endedAt เป็น ms (ไม่รู้ / ยังรอ server = ถือว่าใหม่สุด) */
const endMs = (g) => toMillis(g.endedAt);

/**
 * จับคู่คนที่ยังไม่มีทีม: เรียงระดับมือ ↓ แล้วจับ หัว+ท้าย ไล่เข้ามา
 * คี่ → คนระดับกลางเป็น leftover
 * usedIds = id ทีมที่เคยใช้แล้วในรอบ (เช่น teamAId/teamBId ในเกม) — ห้ามใช้ซ้ำ
 *   ไม่งั้นทีมใหม่จะได้ประวัติ (ครองคอร์ท/จำนวนเกม) ของทีมเก่าที่ถูกแยกไปแล้ว
 * @returns {{teams: Array<{id:string, players:[string,string]}>, leftover: string[]}}
 */
export function pairTeams(people, existingTeams = [], usedIds = []) {
  const taken = new Set(existingTeams.flatMap((t) => t.players));
  const idsTaken = new Set([...existingTeams.map((t) => t.id), ...usedIds]);
  const pool = people
    .filter((p) => !taken.has(p.id))
    .sort((a, b) => (lvl(b) - lvl(a)) || String(a.id).localeCompare(String(b.id)));
  const leftover = [];
  if (pool.length % 2 === 1) leftover.push(pool.splice(Math.floor(pool.length / 2), 1)[0].id);
  let n = 0;
  const nextId = () => {
    do n += 1; while (idsTaken.has(`t${n}`));
    idsTaken.add(`t${n}`);
    return `t${n}`;
  };
  const teams = [];
  for (let i = 0, j = pool.length - 1; i < j; i += 1, j -= 1) {
    teams.push({ id: nextId(), players: [pool[i].id, pool[j].id] });
  }
  return { teams, leftover };
}

/** ทีมของคนนี้ (ไม่มี = null) */
export function teamOf(teams, entryId) {
  return teams.find((t) => t.players.includes(entryId)) || null;
}

/**
 * ผู้ครองคอร์ทแต่ละคอร์ท จากเกม done
 * @returns {Map<number, {teamId:string, streak:number}>}
 */
export function courtHolders(games, teams) {
  const alive = new Set(teams.map((t) => t.id));
  const byCourt = new Map();
  for (const g of games) {
    if (g.status !== 'done') continue;
    if (!byCourt.has(g.court)) byCourt.set(g.court, []);
    byCourt.get(g.court).push(g);
  }
  const out = new Map();
  for (const [court, list] of byCourt) {
    // ใหม่สุดก่อน
    list.sort((a, b) => {
      const d = endMs(b) - endMs(a);
      return Number.isNaN(d) ? 0 : d;
    });
    const last = list[0];
    if (!last.teamAId) continue; // เกมเก่าก่อนเปลี่ยนโหมด — ไม่มีใครครอง
    const w = resultWinner(last);
    if (!w) continue;
    const teamId = w === 'A' ? last.teamAId : last.teamBId;
    if (!teamId || !alive.has(teamId)) continue;
    let streak = 0;
    for (const g of list) {
      if (!g.teamAId || (g.teamAId !== teamId && g.teamBId !== teamId)) break;
      streak += 1;
    }
    if (streak < MAX_STREAK) out.set(court, { teamId, streak });
  }
  return out;
}

/**
 * คิวทีม: holders (ทีมพร้อมทั้งคู่), waiting (ทีมพร้อมที่ไม่ได้ครอง), unpaired (arrived ที่ไม่มีทีม)
 * waiting เรียง: เล่นน้อยก่อน → รอนานก่อน (max waitMs ของ 2 คน) → id
 */
export function teamQueue(teams, people, games, freeCourtIds = null) {
  const ready = (id) => {
    const p = people.get(id);
    return !!p && p.status === 'arrived' && !p.busy;
  };
  const teamReady = (t) => t.players.every(ready);
  const byId = new Map(teams.map((t) => [t.id, t]));

  const holders = new Map();
  const holding = new Set();
  for (const [court, h] of courtHolders(games, teams)) {
    const team = byId.get(h.teamId);
    if (!team || !teamReady(team)) continue;
    // คอร์ทปิด/มีเกมอื่นเล่นอยู่ → ไม่ครอง (กลับเข้าคิวรอตามปกติ) — null = ไม่เช็ค
    if (freeCourtIds && !freeCourtIds.includes(court)) continue;
    holders.set(court, { team, streak: h.streak });
    holding.add(team.id);
  }

  const played = new Map();
  for (const g of games) {
    if (g.status !== 'done') continue;
    for (const id of [g.teamAId, g.teamBId]) if (id) played.set(id, (played.get(id) || 0) + 1);
  }
  // waitMs ที่เป็น Infinity (ยังรอเวลา server) ถือว่าท้ายสุดเช่นเดียวกับ buildQueue
  const waitOf = (t) => Math.max(...t.players.map((id) => people.get(id).waitMs ?? 0));
  const cmp = (x, y) => {
    if (x === y) return 0;
    return x < y ? -1 : 1;
  };
  const waiting = teams
    .filter((t) => !holding.has(t.id) && teamReady(t))
    .sort((a, b) => ((played.get(a.id) || 0) - (played.get(b.id) || 0))
      || cmp(waitOf(a), waitOf(b))
      || String(a.id).localeCompare(String(b.id)));

  const unpaired = [...people.values()]
    .filter((p) => p.status === 'arrived' && !teamOf(teams, p.id))
    .map((p) => p.id);

  return { holders, waiting, unpaired };
}

/**
 * ข้อเสนอเกมสำหรับคอร์ทว่าง (ตามลำดับที่ให้มา) — ไม่ใช้ทีมซ้ำข้ามคอร์ท
 * มีผู้ครอง → ผู้ครอง (teamA) vs ทีมรอถัดไป; ไม่มี → 2 ทีมถัดไป; ทีมไม่พอ → ข้ามคอร์ทนั้น
 * @returns {Array<{court:number, teamA:object, teamB:object, holder:boolean}>}
 */
export function suggestTeamGames(courts, tq) {
  const used = new Set();
  const free = () => tq.waiting.filter((t) => !used.has(t.id));
  const out = [];
  // คอร์ทที่มีผู้ครองก่อน (ผู้ครองต้องได้คู่แข่งก่อน) แล้วค่อยคอร์ทอื่น — ผลลัพธ์เรียงตาม courts เดิม
  const ordered = [...courts.filter((c) => tq.holders.has(c)), ...courts.filter((c) => !tq.holders.has(c))];
  for (const court of ordered) {
    const h = tq.holders.get(court);
    if (h && !used.has(h.team.id)) {
      const [opp] = free();
      if (!opp) continue;
      used.add(h.team.id);
      used.add(opp.id);
      out.push({ court, teamA: h.team, teamB: opp, holder: true });
    } else {
      const [a, b] = free();
      if (!a || !b) continue;
      used.add(a.id);
      used.add(b.id);
      out.push({ court, teamA: a, teamB: b, holder: false });
    }
  }
  return out.sort((x, y) => courts.indexOf(x.court) - courts.indexOf(y.court));
}

/** id ทีมทั้งหมดที่เคยลงเกมในรอบนี้ (ส่งเป็น usedIds ให้ pairTeams) */
export function gameTeamIds(games) {
  return [...new Set(games.flatMap((g) => [g.teamAId, g.teamBId]).filter(Boolean))];
}

const playersOfGame = (g) => [...(g.teamA || []), ...(g.teamB || [])];

/**
 * สถานะของทีม (ใช้แสดงผลในหน้าจัดคิว/คิวสด)
 * ลำดับ: กำลังเล่น → ครองคอร์ท → รอคิว → ไม่พร้อม (มีคนพัก/กลับ/ยังไม่มา)
 * @returns {{kind:'playing', court:number} | {kind:'holder', court:number, streak:number}
 *          | {kind:'waiting', pos:number} | {kind:'unready'}}
 */
export function teamState(team, tq, games) {
  const g = games.find((x) => x.status === 'playing'
    && playersOfGame(x).some((id) => team.players.includes(id)));
  if (g) return { kind: 'playing', court: g.court };
  for (const [court, hd] of tq.holders) {
    if (hd.team.id === team.id) return { kind: 'holder', court, streak: hd.streak };
  }
  const i = tq.waiting.findIndex((t) => t.id === team.id);
  if (i >= 0) return { kind: 'waiting', pos: i + 1 };
  return { kind: 'unready' };
}

/**
 * ค่าสำหรับเรียงรายการทีม (น้อย = ก่อน): กำลังเล่น (ตามคอร์ท) → ครองคอร์ท → รอคิว (ตามลำดับ) → ไม่พร้อม
 * @param {ReturnType<typeof teamState>} st
 */
export function teamStateRank(st) {
  if (st.kind === 'playing') return st.court;
  if (st.kind === 'holder') return 1000 + st.court;
  if (st.kind === 'waiting') return 2000 + st.pos;
  return 9000;
}

/** จำนวนเกมที่จบแล้วของทีมนี้ (นับจาก teamAId/teamBId) */
export function teamGamesPlayed(teamId, games) {
  return games.filter((g) => g.status === 'done' && (g.teamAId === teamId || g.teamBId === teamId)).length;
}

/**
 * สลับคน 2 คน (คนละทีม หรือ คนในทีม ↔ คนไม่มีทีม) — คืน teams ชุดใหม่ (ไม่แก้ของเดิม)
 * ทีมเดียวกัน / ไม่มีใครอยู่ในทีม / คนเดียวกัน → คืนชุดเดิม
 */
export function swapPlayers(teams, a, b) {
  if (a === b) return teams;
  const ta = teamOf(teams, a);
  const tb = teamOf(teams, b);
  if (!ta && !tb) return teams;
  if (ta && tb && ta.id === tb.id) return teams;
  const sub = (id) => {
    if (id === a) return b;
    if (id === b) return a;
    return id;
  };
  return teams.map((t) => (t === ta || t === tb ? { ...t, players: t.players.map(sub) } : t));
}

/**
 * ใช้ "เลือกทีมอื่น" ของ admin (picks: court → teamId แทนฝั่ง teamB) กับข้อเสนอจาก suggestTeamGames
 * โดยไม่ให้ทีมเดียวกันโผล่ 2 คอร์ท: ผู้ครอง + ทีมที่เลือกเองล็อกไว้ก่อน แล้วเติมที่เหลือจากคิวตามลำดับ
 * pick ที่ใช้ไม่ได้ (ไม่อยู่ในคิวรอ / ซ้ำกับคอร์ทก่อนหน้า / ซ้ำ teamA) ถูกข้าม
 * @returns {Array<{court, teamA, teamB, holder, chosen:boolean, options:object[]}>}
 *   options = ทีมในคิวรอที่เลือกแทน teamB ได้ (ไม่รวม teamA และทีมของคอร์ทอื่น)
 */
export function applyTeamPicks(sugs, tq, picks = new Map()) {
  const byId = new Map(tq.waiting.map((t) => [t.id, t]));
  const used = new Set(sugs.filter((s) => s.holder).map((s) => s.teamA.id));
  const picked = new Map();
  for (const s of sugs) {
    const t = byId.get(picks.get(s.court));
    if (t && !used.has(t.id) && t.id !== s.teamA.id) {
      picked.set(s.court, t);
      used.add(t.id);
    }
  }
  const take = (t) => {
    const x = t && !used.has(t.id) ? t : tq.waiting.find((w) => !used.has(w.id));
    if (x) used.add(x.id);
    return x;
  };
  const out = [];
  // เติมคอร์ทที่มีผู้ครองก่อน (เหมือน suggestTeamGames) — ผลลัพธ์เรียงตาม sugs เดิม
  for (const s of [...sugs.filter((x) => x.holder), ...sugs.filter((x) => !x.holder)]) {
    const teamA = s.holder ? s.teamA : take(s.teamA);
    const teamB = picked.get(s.court) || take(s.teamB);
    if (!teamA || !teamB) {
      if (teamA && !s.holder) used.delete(teamA.id);
      if (teamB) used.delete(teamB.id);
      continue;
    }
    out.push({ court: s.court, teamA, teamB, holder: s.holder, chosen: picked.has(s.court) });
  }
  out.sort((x, y) => sugs.findIndex((s) => s.court === x.court) - sugs.findIndex((s) => s.court === y.court));
  for (const r of out) {
    const others = new Set(out.filter((o) => o !== r).flatMap((o) => [o.teamA.id, o.teamB.id]));
    r.options = tq.waiting.filter((t) => t.id !== r.teamA.id && !others.has(t.id));
  }
  return out;
}
