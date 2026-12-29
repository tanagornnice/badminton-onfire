// การ์ดไฮไลต์ของคืนในแท็บสถิติของรอบที่ปิดแล้ว: ปุ่มทำรูป + รูปพร้อมแชร์
import { h } from '../dom.js';
import { getState } from '../state.js';
import { groupIdOf } from '../groups.js';
import { nightFacts } from '../highlights.js';
import { drawNightImage, nightAlt } from '../night-image.js';
import { createStories } from '../stories.js';
import { pastGames } from '../story-data.js';
import { imageMaker } from './image-maker.js';

/**
 * สร้างครั้งเดียวต่อการเปิดหน้า — หน้าวาดใหม่ทุก snapshot แต่รูปที่ทำไว้ต้องไม่หาย
 * @param {() => {session, entries:Array, games:Array, members:Map|null}} data
 * @returns {{view: () => HTMLElement|null, reset: () => void}} view null = รอบยังไม่ปิด หรือไม่มีเกมที่มีผล
 */
export function createNightCard(data) {
  const facts = (revenged) => nightFacts({ groupName: getState().config?.groupName, ...data(), revenged });
  const card = imageMaker({ label: 'ทำรูปไฮไลต์', btnClass: 'btn small secondary block', make: async () => {
    const { session, games } = data();
    // โหลดเกมรอบก่อนไม่ได้ → รูปไม่มีช่องล้างตา ช่องอื่นใช้ได้ปกติ
    const before = await pastGames(groupIdOf(session)).catch((err) => { console.warn('โหลดเกมรอบก่อนไม่สำเร็จ:', err); return null; });
    const night = facts(before ? createStories(before, session, games).revenged : undefined);
    return { img: await drawNightImage(night, data().members), alt: nightAlt(night) };
  } });
  const el = h('div', { class: 'stack night-card' }, card.btn, card.out);
  return {
    view: () => { const { session } = data(); return session.status === 'closed' && session.perHead != null && facts() ? el : null; },
    reset: card.reset,
  };
}
