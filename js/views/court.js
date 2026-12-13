// รูปคอร์ทแบด (ธีม "คอร์ทแบด" ขั้น 3) — ใช้ทั้งหน้าคิวสด (สมาชิก) และหน้าจัดคิว (admin)
// ทีม A (เขียว) ครึ่งบน, ทีม B (ส้ม) ครึ่งล่าง, เน็ต + ป้าย VS ตรงกลาง — วาดด้วย CSS ล้วน (ไม่มีรูปภาพ)
import { h } from '../dom.js';

/**
 * @param {{teamA?: string[], teamB?: string[], nameOf?: (id:string)=>string, myId?: string|null,
 *          message?: string, closed?: boolean}} opts
 *   ไม่มี teamA/teamB = คอร์ทว่าง (แสดง message กลางคอร์ท)
 */
export function courtDiagram({ teamA, teamB, nameOf = (id) => id, myId = null, message = '', closed = false } = {}) {
  const player = (id) => h('span', { class: `player${id === myId ? ' me' : ''}`, title: nameOf(id) }, nameOf(id));
  const label = teamA && teamB
    ? `คอร์ท: ${teamA.map(nameOf).join(' และ ')} พบ ${teamB.map(nameOf).join(' และ ')}`
    : message;
  if (!teamA || !teamB) {
    return h('div', { class: `court free${closed ? ' closed' : ''}`, role: 'img', 'aria-label': label },
      h('div', { class: 'net', 'aria-hidden': 'true' }),
      message ? h('span', { class: 'court-msg', 'aria-hidden': 'true' }, message) : null);
  }
  // ทีมละ 1 ป้าย (ชื่อ 2 คนติดกัน) + ป้าย VS บนเน็ต — ให้เห็นทันทีว่าใครคู่ใคร
  const teamTag = (side, ids) => h('div', { class: `team-tag ${side}` },
    h('span', { class: 'team-label' }, side === 'a' ? 'ทีม A' : 'ทีม B'),
    h('span', { class: 'team-names' }, ids.map(player).flatMap((x, i) => (i ? [h('span', { class: 'plus', 'aria-hidden': 'true' }, '+'), x] : [x]))));
  return h('div', { class: 'court', role: 'group', 'aria-label': label },
    h('div', { class: 'half a' }, teamTag('a', teamA)),
    h('div', { class: 'net', 'aria-hidden': 'true' }, h('span', { class: 'vs-badge' }, 'VS')),
    h('div', { class: 'half b' }, teamTag('b', teamB)));
}
