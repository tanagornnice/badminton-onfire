// เรื่องเล่าของเกมบนหน้าจอ — ใช้ร่วมกันในหน้าคิวสดและจอข้างสนาม
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { createStories } from '../stories.js';
import { pastGames } from '../story-data.js';

const STORY_ICON = { revenge: 'flame', hot: 'users', badge: 'medal', new: 'users' };

/**
 * ตัวเล่าเรื่องของหน้าหนึ่ง: โหลดเกมรอบก่อนครั้งเดียว แล้วคิดใหม่เฉพาะเมื่อเกมเปลี่ยน ไม่ใช่ทุกครั้งที่วาด
 * โหลดไม่ได้/ยังไม่เตรียมข้อมูล = ไม่มีเรื่องเล่า ส่วนอื่นของหน้าใช้ได้ปกติ
 * @param {() => void} onReady เรียกเมื่อมีเรื่องเล่าให้วาดแล้ว
 */
export function storyTeller(onReady) {
  let asked = false;
  let past = null;
  let told = { games: null, stories: null };
  return {
    load(gid) {
      if (asked) return;
      asked = true;
      pastGames(gid).then((list) => { past = list; told = { games: null, stories: null }; if (past) onReady(); },
        (err) => console.warn('โหลดเกมรอบก่อนไม่สำเร็จ:', err));
    },
    /** @returns {{storyOf, revenged}|null} */
    now(session, games) {
      if (!past || !session) return null;
      if (told.games !== games) told = { games, stories: createStories(past, session, games) };
      return told.stories;
    },
  };
}

/** บรรทัดเรื่องเล่า (ตัดบรรทัดเป็นวลี) / ไม่มีเรื่อง = null */
export function storyLine(stories, teamA, teamB, nameOf) {
  const s = stories?.storyOf(teamA, teamB, nameOf);
  return s ? h('p', { class: 'story' }, [icon(STORY_ICON[s.kind]), ...s.parts.flatMap((p) => [h('span', {}, p), ' '])]) : null;
}

/** "ผู้เล่น1 ล้างตาสำเร็จ" / ไม่ใช่เกมล้างตา = null */
export function revengeText(stories, game, nameOf) {
  const ids = stories?.revenged.get(game.id);
  return ids ? `${ids.map(nameOf).join(', ')} ล้างตาสำเร็จ` : null;
}
