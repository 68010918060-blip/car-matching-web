# AutoMatch TH — ระบบจับคู่รถยนต์อัจฉริยะ (Toyota • Honda • Mazda)

เว็บแอปพลิเคชันแบบ Static HTML + Tailwind CSS + JavaScript พร้อมรองรับการ Deploy บน **Vercel** และเก็บข้อมูลใน **Supabase (PostgreSQL)**

## โครงสร้างโปรเจกต์
- `index.html` — หน้าหลักของเว็บแอปพลิเคชัน (ใช้ Tailwind CSS + ฟอนต์ `Prompt`)
- `vercel.json` — ตั้งค่าสำหรับ Deploy บน Vercel
- `assets/css/styles.css` — สไตล์เพิ่มเติมสไตล์ Modern Automotive
- `assets/js/config.js` — ตั้งค่าโปรเจกต์และคีย์ Supabase (ถ้าต้องการฝังค่าเริ่มต้น)
- `assets/js/matching.js` — สูตรคำนวณค่างวด, เกณฑ์สถานะทางการเงิน (🟢/🟡/🔴) และคะแนน `match_score`
- `assets/js/db.js` — Data Layer รองรับทั้ง **Supabase** และ **Local Seed (`data/seed_data.json` + `localStorage`)**
- `assets/js/excel.js` — นำเข้า/ส่งออกไฟล์ `.xlsx` ฝั่งเบราว์เซอร์ด้วย SheetJS
- `assets/js/ui.js`, `assets/js/app.js` — UI Renderer และตัวควบคุมหลัก
- `scripts/import_excel.py` — สคริปต์แปลง `Car_Matching_Full_Database_v2.xlsx` (4 แท็บ) เป็น `data/seed_data.json` และ `supabase/seed.sql`
- `supabase/schema.sql` — SQL สร้างตาราง `users`, `user_preferences`, `cars`, `saved_matches` พร้อม Indexes และ RLS Policies
- `supabase/seed.sql` — SQL ข้อมูลเริ่มต้นทั้ง 4 ตาราง (8 สมาชิก, 8 โปรไฟล์, 35 รุ่นรถ, 15 รายการบันทึก)

## การเชื่อมต่อ Supabase ภายหลัง
1. เปิด **Supabase SQL Editor** แล้วรัน `supabase/schema.sql` ตามด้วย `supabase/seed.sql`
2. ใส่ **Project URL** และ **Publishable / Anon Key** ใน `assets/js/config.js` หรือกดปุ่ม **ตั้งค่า Supabase** บนแถบด้านบนของหน้าเว็บ
3. Deploy โฟลเดอร์นี้ขึ้น **Vercel** ได้ทันทีโดยไม่ต้องมี Build Step

## การรันทดสอบบนเครื่อง
```bash
python -m http.server 8080 --bind 127.0.0.1
```
จากนั้นเปิด `http://127.0.0.1:8080`
