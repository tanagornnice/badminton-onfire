// วางแผนการนำเข้ารายชื่อจาก LINE (pure — ทดสอบใน Node ได้)
// รับผลจาก parseLineList + ตัวเลือกที่ admin เลือกให้ชื่อที่ "ไม่รู้จัก" → รายการที่จะเขียนจริง

/**
 * @typedef {{kind:'member', memberId:string} | {kind:'guest', level:number} | {kind:'skip'}} Choice
 *
 * @param {ReturnType<import('./line-text.js').parseLineList>} items
 * @param {Record<number, Choice>} choices ตัวเลือกของ admin (key = index ใน items) — ชื่อที่จับคู่ได้แล้วไม่ต้องใส่
 * @param {Array<{id:string,name:string,level:number,active?:boolean}>} members
 * @param {Array<{id:string,status:string}>} existingEntries entries ของรอบนี้ที่มีอยู่แล้ว
 * @returns {{
 *   writes: Array<{index:number, memberId:string|null, name:string, level:number, isGuest:boolean, note:string}>,
 *   skipped: Array<{index:number, name:string, reason:string}>,
 *   unresolved: number[],
 * }} writes เรียงตามลำดับในข้อความ (ใช้เรียง signedAt), memberId = null → แขก
 */
export function planImport(items, choices, members, existingEntries) {
  const signed = new Set(existingEntries.filter((e) => e.status !== 'cancelled').map((e) => e.id));
  const used = new Set();
  const writes = [];
  const skipped = [];
  const unresolved = [];

  items.forEach((item, index) => {
    const choice = choices[index] ?? (item.memberId ? { kind: 'member', memberId: item.memberId } : null);
    if (!choice) { unresolved.push(index); return; }

    if (choice.kind === 'skip') {
      skipped.push({ index, name: item.name, reason: 'admin เลือกข้าม' });
      return;
    }
    if (choice.kind === 'guest') {
      writes.push({ index, memberId: null, name: item.name, level: Number(choice.level) || 2, isGuest: true, note: item.note });
      return;
    }

    const member = members.find((m) => m.id === choice.memberId);
    if (!member) { unresolved.push(index); return; }
    if (signed.has(member.id)) {
      skipped.push({ index, name: item.name, reason: 'ลงชื่อในแอปไว้แล้ว' });
      return;
    }
    if (used.has(member.id)) {
      skipped.push({ index, name: item.name, reason: `ซ้ำกับ "${member.name}" ด้านบน` });
      return;
    }
    used.add(member.id);
    writes.push({ index, memberId: member.id, name: member.name, level: member.level, isGuest: false, note: item.note });
  });

  return { writes, skipped, unresolved };
}
