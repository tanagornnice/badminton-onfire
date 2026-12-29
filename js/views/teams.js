// UI ส่วนทีม (โหมดทีมคงที่ — ผู้ชนะอยู่ต่อ) ใช้ร่วมกันทั้งหน้าจัดคิว (admin) และหน้าคิวสด (สมาชิก)
// เฉพาะการแสดงผล — การแก้ทีม (แบ่ง/แยก/สลับ) อยู่ใน admin-teams.js
import { h } from '../dom.js';
import { MAX_STREAK, courtHolders, teamGamesPlayed } from '../team-queue.js';

/** "ผู้เล่น1 + ผู้เล่น2" */
export function teamLabel(team, nameOf) {
  return team.players.map(nameOf).join(' + ');
}

/** ป้ายผู้ครองคอร์ท; court = "คอร์ท 5" */
export function holderText(court, streak) {
  return `ครอง${court} · ชนะติด ${streak}/${MAX_STREAK}`;
}

/** ข้อความสถานะทีม จาก teamState(); courtOf(เลขคอร์ท) → "คอร์ท 5" */
export function teamStateText(st, courtOf) {
  switch (st.kind) {
    case 'holder': return holderText(courtOf(st.court), st.streak);
    case 'playing': return `กำลังเล่น${courtOf(st.court)}`;
    case 'waiting': return `รอคิว ลำดับ ${st.pos}`;
    default: return 'ไม่พร้อม';
  }
}

/** ป้าย (pill) สถานะทีม */
export function teamStatePill(st, courtOf) {
  const cls = { holder: 'ok', playing: 'info', waiting: '', unready: 'warn' }[st.kind] || '';
  return h('span', { class: `pill small ${cls}` }, teamStateText(st, courtOf));
}

/** "n เกม" ของทีม */
export function teamGamesText(team, games) {
  return `${teamGamesPlayed(team.id, games)} เกม`;
}

/**
 * ผู้ครองเดิมของเกมที่กำลังเล่น (ทีมในเกมนี้ที่ชนะคอร์ทนี้มาก่อน) → {team, streak} / ไม่มี = null
 * ใช้ courtHolders (จากเกมที่จบแล้ว) ตรง ๆ เพราะทีมที่กำลังเล่นไม่อยู่ใน tq.holders
 */
export function playingHolder(game, teams, games) {
  if (!game.teamAId) return null;
  const hd = courtHolders(games, teams).get(game.court);
  if (!hd || (hd.teamId !== game.teamAId && hd.teamId !== game.teamBId)) return null;
  const team = teams.find((t) => t.id === hd.teamId);
  return team ? { team, streak: hd.streak } : null;
}

/** ป้ายของ playingHolder (หน้าจัดคิว) */
export function playingHolderNote(game, teams, games, nameOf, courtOf) {
  const hd = playingHolder(game, teams, games);
  if (!hd) return null;
  return h('div', { class: 'row' },
    h('span', { class: 'pill small ok' }, holderText(courtOf(game.court), hd.streak)),
    h('span', { class: 'small' }, teamLabel(hd.team, nameOf)));
}
