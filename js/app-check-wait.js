// App Check: reCAPTCHA โหลดไม่ได้ (เน็ตบล็อก / ตัวบล็อกโฆษณา / เน็ตแย่) → SDK รอไม่มีวันจบ และ Firestore ค้างตาม
// จำกัดเวลารอ: เกินเวลา = error → SDK ส่งคำขอต่อโดยไม่มี token จริง (ใช้ได้ตราบที่ยังไม่ Enforce)
export const APP_CHECK_WAIT_MS = 5000;

/**
 * @param {() => Promise<object>} getToken ตัวขอ token เดิมของ provider
 * @returns {() => Promise<object>} ครั้งแรกที่ค้างรอไม่เกิน ms; ระหว่างที่ยังค้างอยู่ ครั้งต่อไปไม่ต้องรออีก
 */
export function limitWait(getToken, ms = APP_CHECK_WAIT_MS) {
  let stuck = null;
  return () => {
    const job = stuck ?? getToken();
    const wait = stuck ? 0 : ms;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        stuck = job;
        reject(new Error('App Check ไม่ตอบกลับในเวลาที่กำหนด'));
      }, wait);
      const done = (fn) => (value) => {
        clearTimeout(timer);
        if (stuck === job) stuck = null;
        fn(value);
      };
      job.then(done(resolve), done(reject));
    });
  };
}
