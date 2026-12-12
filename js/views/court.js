// รูปคอร์ทแบด (ธีม "คอร์ทแบด" ขั้น 3) — ใช้ทั้งหน้าคิวสด (สมาชิก) และหน้าจัดคิว (admin)
// ทีม A อยู่ครึ่งบน, ทีม B ครึ่งล่าง, เน็ตตรงกลาง — วาดด้วย CSS ล้วน (ไม่มีรูปภาพ)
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
  return h('div', { class: 'court', role: 'group', 'aria-label': label },
    h('div', { class: 'half a' }, teamA.map(player)),
    h('div', { class: 'net', 'aria-hidden': 'true' }),
    h('div', { class: 'half b' }, teamB.map(player)));
}
