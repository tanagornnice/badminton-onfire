# ตั้งค่าความปลอดภัยใน Console (ขั้นที่ 2)

ทำตามลำดับ ข้อไหนทำแล้วแอปเปิดไม่ได้ ให้ย้อนข้อนั้นกลับก่อน แล้วค่อยแจ้ง

## 1. สร้างคีย์ reCAPTCHA v3

1. เปิด https://www.google.com/recaptcha/admin/create (ใช้บัญชี Google ที่เป็นเจ้าของ Firebase project)
2. ใส่ค่า
   - Label: `ตบกัน`
   - reCAPTCHA type: **Score based (v3)**
   - Domains: `tanagornnice.github.io`
   - Google Cloud Platform: เลือก project `badminton-onfire` (ถ้าถาม)
3. กด Submit แล้วจะได้ 2 คีย์
   - **Site key**: ส่งให้ผมได้ (เปิดเผยได้ อยู่ในหน้าเว็บอยู่แล้ว)
   - **Secret key**: **ห้ามส่งให้ใคร** ใช้ในข้อ 2 เท่านั้น

## 2. ลงทะเบียน App Check ใน Firebase (ยังไม่บังคับ)

1. Firebase Console > project `badminton-onfire` > **App Check** (เมนู Build หรือ Security)
2. แท็บ **Apps** > เลือกเว็บแอป > **reCAPTCHA** (ไม่ใช่ reCAPTCHA Enterprise)
3. วาง **Secret key** จากข้อ 1
4. Token time to live: ตั้ง **1 วัน** (ช่วยประหยัดโควตาฟรีของ reCAPTCHA)
5. กด Save
6. **ยังไม่ต้องกด Enforce** รอผมใส่ Site key ในแอปแล้ว push ก่อน

## 3. ดูตัวเลขราว 1 สัปดาห์ แล้วค่อยบังคับ

1. App Check > แท็บ **APIs** > **Cloud Firestore**: ดูกราฟคำขอ
   - **Verified** = มาจากแอปเราจริง
   - **Unverified: outdated client** = เครื่องที่ยังเป็นเวอร์ชันเก่า (จะลดลงเรื่อย ๆ)
   - **Unverified: invalid requests** = ไม่ใช่แอปเรา
2. ถ้า Verified เกือบทั้งหมด (ราว 95% ขึ้นไป) และสมาชิกที่เปิดในแอป LINE ใช้ได้ปกติ ให้กด **Enforce** ที่ Cloud Firestore
3. หลังบังคับ ถ้ามีคนเข้าแอปไม่ได้ กด **Unenforce** ได้ทันที (มีผลภายใน 15 นาที)
4. ดูยอดใช้ reCAPTCHA ที่ https://www.google.com/recaptcha/admin ได้ฟรีเดือนละ 10,000 ครั้ง ถ้าใกล้เต็มให้แจ้งผม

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
