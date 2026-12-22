// อ่านข้อมูลทั้งก๊วนเพื่อทำไฟล์สำรอง — จาก server เท่านั้น (สำเนาในเครื่องอาจไม่ครบ); อ่านไม่ได้แม้แต่รอบเดียว = throw
import { db, collection, getDocsFromServer } from './firebase.js';
import { inGroup } from './groups.js';
import { buildBackup } from './backup.js';

const AT_ONCE = 5;   // อ่านพร้อมกันทีละกี่รอบ

const docsOf = async (...path) => (await getDocsFromServer(collection(db, ...path))).docs.map((d) => ({ ...d.data(), id: d.id }));

/**
 * @param {(done:number, total:number) => void} onStep
 * @returns {Promise<{text:string, members:number, rounds:number}>}
 */
export async function makeBackup(group, onStep) {
  const mine = inGroup(group.id);
  const [members, sessions] = await Promise.all([docsOf('members'), docsOf('sessions')])
    .then((lists) => lists.map((list) => list.filter(mine)));
  const rounds = [];
  for (let i = 0; i < sessions.length; i += AT_ONCE) {
    onStep(i, sessions.length);
    rounds.push(...await Promise.all(sessions.slice(i, i + AT_ONCE).map(async (s) => {
      const [entries, games] = await Promise.all([docsOf('sessions', s.id, 'entries'), docsOf('sessions', s.id, 'games')]);
      return { ...s, entries, games };
    })));
  }
  return { text: await buildBackup({ group, members, rounds, now: Date.now() }), members: members.length, rounds: rounds.length };
}
