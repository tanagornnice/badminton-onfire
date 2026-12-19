# ตั้งค่าความปลอดภัยใน Console (ขั้นที่ 2)

ทำตามลำดับ ข้อไหนทำแล้วแอปเปิดไม่ได้ ให้ย้อนข้อนั้นกลับก่อน แล้วค่อยแจ้ง

## 1. คีย์ reCAPTCHA (Google Cloud Fraud Defense)

1. เปิด https://console.cloud.google.com/security/recaptcha?project=badminton-onfire
   - ถ้าให้เปิดใช้ reCAPTCHA Enterprise API ให้กด **Enable**
   - ถ้าบังคับให้ผูกบัตรหรือเปิด billing ให้หยุดแล้วแจ้งก่อน
2. ใช้คีย์ที่ขึ้นต้นด้วย `6LfxlUsu` (ตัวเดียวกับใน `js/app-check-config.js`)
   - ถ้าต้องสร้างใหม่: ชนิด **Web**, Domain `tanagornnice.github.io`, ไม่ติ๊ก "Use checkbox challenge" และไม่ใส่ localhost แล้วแจ้ง site key ใหม่ให้แก้ในแอป
3. แบบนี้ไม่ต้องใช้ secret key

## 2. ลงทะเบียน App Check ใน Firebase (ยังไม่บังคับ)

1. Firebase Console > project `badminton-onfire` > **Security** > **App Check**
2. แท็บ **Apps** > เลือกเว็บแอป > **Fraud Defense (formerly known as reCAPTCHA Enterprise)**
   - ไม่ใช้ช่อง **reCAPTCHA** ด้านล่าง (แบบเดิม Google เลิกแนะนำแล้ว)
3. วาง **Site key** จากข้อ 1
4. Token time to live: ตั้ง **1 วัน** (ช่วยประหยัดโควตาฟรีของ reCAPTCHA)
5. กด Save
6. **ยังไม่ต้องกด Enforce** รอแอปเวอร์ชันที่ใส่คีย์แล้วขึ้นจริงก่อน

## 3. ดูตัวเลขราว 1 สัปดาห์ แล้วค่อยบังคับ

1. App Check > แท็บ **APIs** > **Cloud Firestore**: ดูกราฟคำขอ
   - **Verified** = มาจากแอปเราจริง
   - **Unverified: outdated client** = เครื่องที่ยังเป็นเวอร์ชันเก่า (จะลดลงเรื่อย ๆ)
   - **Unverified: invalid requests** = ไม่ใช่แอปเรา
2. ถ้า Verified เกือบทั้งหมด (ราว 95% ขึ้นไป) และสมาชิกที่เปิดในแอป LINE ใช้ได้ปกติ ให้กด **Enforce** ที่ Cloud Firestore
   - เครื่องที่โหลด reCAPTCHA ไม่ได้ (เน็ตหรือตัวบล็อกโฆษณาบล็อก google.com) ตอนนี้ยังใช้ได้ แค่เปิดช้าลงราว 5 วินาที แต่**หลัง Enforce จะใช้ไม่ได้**
3. หลังบังคับ ถ้ามีคนเข้าแอปไม่ได้ กด **Unenforce** ได้ทันที (มีผลภายใน 15 นาที)
4. ดูยอดใช้ reCAPTCHA ที่ https://console.cloud.google.com/security/recaptcha?project=badminton-onfire ใช้ฟรีเดือนละ 10,000 ครั้ง ถ้าใกล้เต็มให้แจ้งผม

## 4. จำกัด API key

1. เปิด https://console.cloud.google.com/apis/credentials?project=badminton-onfire
2. ที่ API keys คลิกคีย์ที่ขึ้นต้นด้วย `AIzaSyDMBJ` (Browser key)
3. **Application restrictions** > **Websites** > เพิ่มทีละบรรทัด
   - `https://tanagornnice.github.io/*`
   - `https://badminton-onfire.firebaseapp.com/*` (หน้าล็อกอิน Google ของแอดมิน)
   - (ถ้าจะทดสอบกับ project จริงจากเครื่องตัวเอง) `http://localhost:5511/*`
4. **API restrictions** > **Restrict key** > ติ๊กเฉพาะ
   - Identity Toolkit API
   - Token Service API
   - Cloud Firestore API
   - Firebase App Check API
   - Firebase Installations API (ถ้ามีในรายการ)
5. กด Save (มีผลภายในไม่กี่นาที)
6. เปิดแอปจริงในแอป LINE และใน Safari แล้วลองลงชื่อ ถ้าเข้าไม่ได้ ให้กลับไปตั้ง API restrictions เป็น **Don't restrict key** ก่อน แล้วแจ้งผม

## 5. บัญชีแอดมิน

- เปิด **ยืนยันตัวตน 2 ขั้น** ในบัญชี Google ของแอดมินทุกคน: https://myaccount.google.com/signinoptions/twosv
- Firebase Console > **Authentication** > **Sign-in method**: เปิดไว้แค่ **Anonymous** กับ **Google** ที่เหลือปิด
- Authentication > **Settings** > **Authorized domains**: เหลือ `tanagornnice.github.io`, `badminton-onfire.firebaseapp.com` และ `localhost` (ถ้ายังใช้ทดสอบ)
