# App_Emergency Equipment — Web App (Vercel + Google Sheets)

เว็บแอปพลิเคชันตรวจเช็กอุปกรณ์ฉุกเฉิน แปลงจาก Power Apps **`App_Emergency Equipment`** พร้อมใช้งานบน **Vercel** เชื่อมต่อ **Google Sheets** โดย **ไม่ต้องล็อกอิน**

## หมวดอุปกรณ์ทั้ง 9 หมวด + ทะเบียนหลัก
| # | หมวดอุปกรณ์ | ชื่อแท็บใน Google Sheet | ฟีเจอร์พิเศษ |
|---|---|---|---|
| 0 | ทะเบียนอุปกรณ์หลัก | `EMMaster_List` | ใช้ร่วมกับ Scan QR ดึงสถานที่อัตโนมัติ + พิมพ์ QR |
| 1 | Fire Exit (ป้ายทางออกฉุกเฉิน) | `EM02_Fire_Exit` | Scan QR, GPS, แนบรูป, Checklist 5 หัวข้อ |
| 2 | Emergency light (ไฟฉุกเฉิน) | `EM03_Emergency_Light_Logs` | Scan QR, GPS, แนบรูป, Checklist 5 หัวข้อ |
| 3 | Manual pull (สัญญาณแจ้งเหตุเพลิงไหม้) | `Manual Pull Station` | Scan QR, GPS, แนบรูป, Checklist 4 หัวข้อ |
| 4 | Fire Hose (ตู้สายฉีดน้ำดับเพลิง) | `Fire Hose` | Scan QR, GPS, แนบรูป, Checklist 8 หัวข้อ |
| 5 | Shower & Eye wash (ฝักบัว/อ่างล้างตา) | `Shower Eye wash` | Scan QR, GPS, แนบรูป, Checklist 4 หัวข้อ |
| 6 | วัสดุดูดซับ (ชุดดูดซับสารเคมี) | `Chemical Absorbance` | Scan QR, GPS, แนบรูป, Checklist 8 หัวข้อ |
| 7 | SCBA (เครื่องช่วยหายใจ) | `SCBA` | Scan QR, GPS, แนบรูป, Checklist 9 หัวข้อ |
| 8 | Fire Truck (รถดับเพลิง) | `Fire Tuck` | แนบรูปได้สูงสุด **4 รูป**, Checklist 3 หัวข้อ |
| 9 | ชุดดับเพลิง (FireFighting Suit) | `รายการตรวจชุดดับเพลิง` | นับจำนวนอุปกรณ์ 5 รายการ + แนบรูป + GPS |

---

## ขั้นตอนที่ 1: ตั้งค่า Google Sheets (ทำครั้งเดียว ~3 นาที)

1. สร้างไฟล์ **Google Sheet** ใหม่ใน Google Drive (เช่น ตั้งชื่อว่า `Emergency_Equipment_DB`)
2. ไปที่เมนู **ส่วนขยาย (Extensions) → Apps Script**
3. ลบโค้ดเดิมออก แล้วคัดลอกโค้ดทั้งหมดจากไฟล์ [`google-apps-script/Code.gs`](./google-apps-script/Code.gs) ไปวาง แล้วกด **บันทึก (Ctrl+S)**
4. ที่แถบด้านบน เลือกฟังก์ชัน **`setupSheets`** แล้วกด **เรียกใช้ (Run)**
   - กดอนุญาตสิทธิ์ (Authorize) ให้เรียบร้อย
   - ระบบจะสร้างครบทั้ง **10 แท็บ** พร้อมหัวคอลัมน์และข้อมูลตัวอย่างใน `EMMaster_List` อัตโนมัติ
5. กดปุ่ม **การทำให้ใช้งานได้ (Deploy) → การทำให้ใช้งานได้รายการใหม่ (New deployment)**
   - คลิกไอคอนฟันเฟือง เลือกประเภท: **เว็บแอป (Web app)**
   - **ดำเนินการในฐานะ (Execute as):** `ฉัน (Me)`
   - **ผู้ที่มีสิทธิ์เข้าถึง (Who has access):** `ทุกคน (Anyone)`
   - กด **Deploy** แล้วคัดลอก **Web App URL** (ลงท้ายด้วย `/exec`)

> **หมายเหตุเรื่องรูปถ่าย:** เมื่อผู้ตรวจถ่ายรูปจากมือถือ ระบบจะย่อขนาดรูปอัตโนมัติและ `Code.gs` จะบันทึกรูปลงโฟลเดอร์ `Emergency_Equipment_Photos` ใน Google Drive ของคุณ พร้อมเก็บลิงก์รูปลงในช่อง Google Sheet ให้อัตโนมัติ

---

## ขั้นตอนที่ 2: Deploy ขึ้น Vercel

### วิธี A: ผ่าน GitHub (แนะนำ)
1. อัปโหลดโฟลเดอร์โปรเจกต์นี้ขึ้น GitHub repository (ไฟล์ `.msapp` ถูกกันไว้ใน `.gitignore` แล้ว)
2. เข้า [vercel.com](https://vercel.com) → **Add New Project** → เลือก Repository นี้
3. (แนะนำ) ในส่วน **Environment Variables** ให้เพิ่มตัวแปร:
   - **Key:** `GOOGLE_SCRIPT_URL`
   - **Value:** วาง Web App URL ที่ได้จากขั้นตอนที่ 1 (`https://script.google.com/macros/s/.../exec`)
4. กด **Deploy** — เสร็จสิ้น! ทุกคนที่เปิดลิงก์ Vercel จะเชื่อมต่อกับ Google Sheet อัตโนมัติทันทีโดยไม่ต้องล็อกอินและไม่ต้องตั้งค่าเพิ่ม

### วิธี B: ตั้งค่า URL ผ่านหน้าเว็บโดยตรง
หากยังไม่ได้ใส่ `GOOGLE_SCRIPT_URL` บน Vercel สามารถเปิดหน้าเว็บแล้วกดปุ่ม **⚙️ Google Sheets** ที่มุมขวาบน เพื่อวาง Web App URL ทดสอบและใช้งานได้ทันทีเช่นกัน
