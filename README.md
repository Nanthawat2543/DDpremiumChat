# 🚀 DDShopChat — คู่มือติดตั้งทีละขั้นตอน

## ไฟล์ในโปรเจกต์นี้
```
chathub/
├── server.js          ← ระบบหลัก (Backend)
├── package.json       ← รายการ Library
├── railway.json       ← ตั้งค่า Railway
├── .env.example       ← ตัวอย่าง Environment Variables
└── public/
    └── index.html     ← หน้าเว็บ Dashboard
```

---

## ขั้นตอนที่ 1 — อัปโหลดขึ้น GitHub

1. เปิด [github.com](https://github.com) → สมัครหรือ Login
2. กด **"New repository"** → ตั้งชื่อ `ddshopchat` → กด **"Create repository"**
3. อัปโหลดไฟล์ทั้งหมดจากโฟลเดอร์นี้

---

## ขั้นตอนที่ 2 — Deploy บน Railway

1. เปิด [railway.app](https://railway.app) → Login with GitHub
2. กด **"New Project"** → **"Deploy from GitHub repo"**
3. เลือก repo `ddshopchat`
4. กด **"Deploy Now"**

---

## ขั้นตอนที่ 3 — ใส่ Token (สำคัญมาก!)

ใน Railway → กดที่ Project → แท็บ **"Variables"** → เพิ่ม:

```
FB_PAGE_TOKEN   = (Facebook Page Token ของคุณ)
FB_VERIFY_TOKEN = ddshopchat2024
LINE_TOKEN      = (LINE Channel Access Token ของคุณ)
```

---

## ขั้นตอนที่ 4 — เอา URL มาใส่ Facebook

1. ใน Railway → แท็บ **"Settings"** → **"Networking"** → คัดลอก URL เช่น `https://ddshopchat.railway.app`
2. เปิด Facebook Developer → การตั้งค่า Messenger API
3. ใส่ใน **"URL การเรียกกลับ"**: `https://ddshopchat.railway.app/webhook/facebook`
4. ใส่ใน **"ตรวจสอบยืนยันโทเค็น"**: `ddshopchat2024`
5. กด **"ตรวจสอบยืนยันและบันทึก"**

---

## ขั้นตอนที่ 5 — เอา URL มาใส่ LINE

1. เปิด LINE Developers → Messaging API → Webhook settings
2. ใส่ **"Webhook URL"**: `https://ddshopchat.railway.app/webhook/line`
3. กด **"Verify"** → กด **"Save"**
4. เปิด **"Use webhook"** เป็น ON

---

## ✅ เสร็จแล้ว!

เปิดเว็บ `https://ddshopchat.railway.app` แล้วจะเห็น Dashboard พร้อมใช้งาน!
