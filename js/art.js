// ภาพประกอบ (img/court/<ชุด>/) — เป็นของเสริม: ยังไม่มาหรือโหลดไม่ได้ หน้าต้องใช้ได้ครบเหมือนเดิม
// เครื่องผู้ใช้เก็บภาพไว้ถาวร (sw.js) → เปลี่ยนภาพต้องขึ้นเลขชุดใหม่ทั้งที่นี่และ ART_SET ใน sw.js

export const ART = 'img/court/1/';
export const artUrl = (name) => `${ART}${name}.webp`;

/** @param {(url: string) => Promise<unknown>} fetchImage โหลดและถอดรหัสภาพ พลาด = reject */
export function createArt(fetchImage) {
  const jobs = new Map();   // ชื่อ → งานที่กำลังโหลด หรือ true = พร้อมแสดง
  const one = (name) => {
    if (!jobs.has(name)) {
      jobs.set(name, fetchImage(artUrl(name)).then(
        () => { jobs.set(name, true); return true; },
        () => { jobs.delete(name); return false; }));   // ลองใหม่ได้
    }
    return jobs.get(name);
  };
  return {
    /** พร้อมแสดงทันทีโดยไม่ต้องรอ */
    ready: (names) => names.every((n) => jobs.get(n) === true),
    /** ครบทุกภาพ = true, พลาดแม้ภาพเดียว = false */
    load: async (names) => (await Promise.all(names.map(one))).every(Boolean),
  };
}

const kept = [];   // ถือภาพไว้ เบราว์เซอร์จะได้ไม่ทิ้งแล้วกะพริบตอนวาดหน้าใหม่
export const art = createArt(async (url) => {
  const img = new Image();
  img.src = url;
  await img.decode();
  kept.push(img);
});
