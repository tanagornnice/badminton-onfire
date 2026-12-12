// Firebase web config ของ project จริง (ไม่ใช่ secret — ความปลอดภัยอยู่ที่ firestore.rules)
// เปิดบน localhost จะใช้ emulator (project demo-badminton) แทนอัตโนมัติ — ใส่ ?prod ใน URL เพื่อใช้ project จริง
// ที่มา: Firebase Console → Project settings → Your apps → Web app
export const firebaseConfig = {
  apiKey: 'AIzaSyDMBJDEiDJnRMZ6XK3-LIa5MOgwftIvIyU',
  authDomain: 'badminton-onfire.firebaseapp.com',
  projectId: 'badminton-onfire',
  storageBucket: 'badminton-onfire.firebasestorage.app',
  messagingSenderId: '756779080889',
  appId: '1:756779080889:web:bbdcfa5e52c8c787e9cf68',
};
