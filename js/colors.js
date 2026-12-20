// สีจากชุดกลางใน css/app.css (:root) — ใช้ตอนวาดรูปและตอนเคลื่อนไหว ที่อ้าง var(--…) ตรง ๆ ไม่ได้
export const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
