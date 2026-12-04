// ตั้งค่าร้านและเมนู — แก้ไฟล์นี้ไฟล์เดียว
// ค่า firebaseConfig เป็นค่าสาธารณะ (ปลอดภัยด้วย firestore.rules) ไม่ใช่รหัสลับ
export const firebaseConfig = {
  apiKey: "AIzaSyBpUJA8z12oG14j2bILBQmfAussHeJ82JQ",
  authDomain: "my-restaurant-order-852a7.firebaseapp.com",
  projectId: "my-restaurant-order-852a7",
  appId: "1:902541198283:web:c2d1c34875fc48d64c6c4e",
};

// App Check (กันบอท/สแปม): ใส่ reCAPTCHA v3 site key จาก Firebase Console > App Check ถ้าเว้นว่างจะไม่เปิดใช้
export const APPCHECK_SITE_KEY = "";

// ชื่อร้านและเบอร์พร้อมเพย์ ตั้งในระบบตอนสมัครสมาชิก (แก้ภายหลังได้ที่หน้าร้าน > ตั้งค่า) ไม่ต้องแก้ในไฟล์นี้
//
// MENU ด้านล่างเป็นเมนูตัวอย่าง ใช้เมื่อร้านกดปุ่ม "นำเมนูตัวอย่างเข้า" ในหน้าจัดการเมนูเท่านั้น
// (หลังจากนั้นร้านแก้เมนูเองที่หน้าร้าน)
//
// รูปอาหาร: อัปโหลดจากหน้าจัดการเมนูได้เลย ไม่มีรูปจะแสดง emoji แทน
//
// ตัวเลือกเสริม opts: รายการกลุ่ม
//   name     ชื่อกลุ่ม
//   type     "one" = เลือกได้ 1 อย่าง, "many" = เลือกได้หลายอย่าง
//   required true = ต้องเลือก (ใช้กับ type "one")
//   max      จำนวนสูงสุดที่เลือกได้ (ใช้กับ type "many", ไม่ใส่ = ไม่จำกัด)
//   choices  [{ n: "ชื่อตัวเลือก", p: ราคาที่บวกเพิ่ม }]
export const MENU = [
  { cat: "จานหลัก", id: "m1", name: "ข้าวกะเพราหมูสับไข่ดาว", price: 60, emoji: "🍳",
    opts: [
      { name: "ระดับความเผ็ด", type: "one", required: true,
        choices: [{ n: "ไม่เผ็ด", p: 0 }, { n: "เผ็ดน้อย", p: 0 }, { n: "เผ็ดกลาง", p: 0 }, { n: "เผ็ดมาก", p: 0 }] },
      { name: "ขนาด", type: "one", required: true,
        choices: [{ n: "ธรรมดา", p: 0 }, { n: "พิเศษ", p: 15 }] },
      { name: "เพิ่มเติม", type: "many",
        choices: [{ n: "ไข่ดาวเพิ่ม", p: 10 }, { n: "ไข่เจียวเพิ่ม", p: 10 }] },
    ] },
  { cat: "จานหลัก", id: "m2", name: "ข้าวผัดกุ้ง", price: 70, emoji: "🍤",
    opts: [
      { name: "ขนาด", type: "one", required: true,
        choices: [{ n: "ธรรมดา", p: 0 }, { n: "พิเศษ", p: 15 }] },
      { name: "เพิ่มเติม", type: "many", choices: [{ n: "ไข่ดาว", p: 10 }] },
    ] },
  { cat: "จานหลัก", id: "m3", name: "ผัดไทยกุ้งสด", price: 80, emoji: "🍜",
    opts: [
      { name: "เส้น", type: "one", required: true,
        choices: [{ n: "เส้นจันท์", p: 0 }, { n: "เส้นเล็ก", p: 0 }, { n: "วุ้นเส้น", p: 0 }] },
      { name: "เพิ่มเติม", type: "many", choices: [{ n: "กุ้งเพิ่ม", p: 30 }] },
    ] },
  { cat: "ของทานเล่น", id: "s1", name: "เฟรนช์ฟรายส์", price: 45, emoji: "🍟",
    opts: [
      { name: "ผงปรุงรส", type: "one", required: true,
        choices: [{ n: "ธรรมดา", p: 0 }, { n: "ชีส", p: 5 }, { n: "บาร์บีคิว", p: 5 }] },
    ] },
  { cat: "ของทานเล่น", id: "s2", name: "ไก่ทอดน้ำปลา", price: 65, emoji: "🍗" },
  { cat: "เครื่องดื่ม", id: "d1", name: "ชาไทยเย็น", price: 35, emoji: "🧋",
    opts: [
      { name: "ความหวาน", type: "one", required: true,
        choices: [{ n: "หวานน้อย", p: 0 }, { n: "หวานปกติ", p: 0 }, { n: "หวานมาก", p: 0 }] },
      { name: "ท็อปปิง", type: "many", max: 2,
        choices: [{ n: "ไข่มุก", p: 10 }, { n: "วุ้นมะพร้าว", p: 10 }, { n: "ครีมชีส", p: 15 }] },
    ] },
  { cat: "เครื่องดื่ม", id: "d2", name: "น้ำเปล่า", price: 10, emoji: "💧" },
];

export const STATUS = {
  new: "ออเดอร์ใหม่",
  cooking: "กำลังทำ",
  ready: "พร้อมเสิร์ฟ",
  done: "เสร็จสิ้น",
  cancelled: "ออเดอร์ถูกยกเลิก",
};
