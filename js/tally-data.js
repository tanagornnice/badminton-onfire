// เตรียมผลย่อของรอบเก่าที่ปิดไปก่อนมีผลย่อ หรือผลย่อยังไม่มีรายการเกม (แอดมินกดครั้งเดียวต่อก๊วน)
import { db, doc, collection, getDocs, updateDoc } from './firebase.js';
import { inGroup } from './groups.js';
import { roundTally, hasGames } from './tally.js';

const docsOf = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

/**
 * ทำทีละรอบ — หลุดกลางทางกดใหม่ได้ รอบที่ทำแล้วไม่ทำซ้ำ
 * @param {(done:number, total:number) => void} onStep
 * @returns {Promise<number>} จำนวนรอบที่เตรียมให้ครั้งนี้
 */
export async function fillTallies(gid, onStep) {
  const todo = docsOf(await getDocs(collection(db, 'sessions')))
    .filter((s) => inGroup(gid)(s) && s.status === 'closed' && !hasGames(s));
  for (const [i, s] of todo.entries()) {
    onStep(i, todo.length);
    const [entries, games] = await Promise.all(['entries', 'games'].map((c) => getDocs(collection(db, 'sessions', s.id, c))));
    await updateDoc(doc(db, 'sessions', s.id), { tally: roundTally(docsOf(entries), docsOf(games)) });
  }
  return todo.length;
}
