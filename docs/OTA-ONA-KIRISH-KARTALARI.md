# Ota-onalarga login-parol kartalarini tarqatish

Direktor: **O‘quvchilar → Ota-onalar → Login-parollar**. Tanlov bo‘lmasa barcha ota-onalar, tanlov bo‘lsa faqat tanlanganlar tekshiriladi. Bitta tugma mos hisoblarni 25 tadan yaratadi va yakunda bitta kesish chiziqli PDF beradi. Kartalar o‘qituvchilarnikidek maktab brendi va kirish QR kodi bilan shakllanadi. Jadvalda ota-ona yoki kodi bo‘yicha qidirish va alohida **Parolni tiklash** mavjud. Ota-ona profilidan ham shu oynaga kiriladi.

- Yangi hisob logini ota-ona kodi (`par…`); to‘qnashuv bo‘lsa raqamli qo‘shimcha qo‘yiladi. Ishlatilmagan eski `parent_…` taklif hisobining logini saqlanadi.
- Har bir hisobga alohida 14 belgili tasodifiy vaqtinchalik parol beriladi. Birinchi kirishda ota-ona yangi parol o‘rnatadi.
- Yangi kabinet uchun direktorning ommaviy amali bazadagi amaldagi faol farzand bog‘lanishlarini bir marta tasdiqlaydi. Har bir ota-onaga alohida yashash tasdig‘ini bosish talab qilinmaydi. Yangi qarindoshlik yaratilmaydi; moliyaviy, shartnoma va xabarnoma huquqlari o‘zgarmaydi.
- Ishlayotgan yoki allaqachon vaqtinchalik parol berilgan hisoblar ommaviy qayta yaratishda saqlanadi. Bloklangan, faol bo‘lmagan va faol farzandsiz hisoblar o‘tkazib yuboriladi. Mavjud hisobda bekor qilingan farzandga kirish huquqi qayta berilmaydi.
- Tiklash faqat tanlangan hisobning parolini almashtiradi, eski sessiyalar, qurilmalar va takliflarni bekor qiladi. Boshqa ota-onalar o‘zgarmaydi.

## Yetkazish va xavfsizlik

Hisobdagi doimiy parol faqat Argon2id xeshi sifatida saqlanadi. Chop etiladigan vaqtinchalik parolning shifrlangan yetkazish nusxasi 24 soat saqlanadi; keyin fon vazifasi uni tozalaydi. Ochiq parol JSON javobi va auditga kiritilmaydi; brauzerning localStorage yoki sessionStorage xotirasiga yozilmaydi. PDF faqat uni yaratgan, vakolati amaldagi direktorga beriladi (`private, no-store`). Ota-ona parolini o‘zgartirgan yoki hisob tiklangan bo‘lsa eski karta qayta eksport qilinmaydi.

Eksport va tiklash sessiyaga hamda aynan so‘rovga bog‘langan qayta tasdiqdan o‘tadi. Foydalanuvchi talab qilgan ommaviy tarqatish uchun faqat `POST /parent-access/packages/export` va `PARENT_CARDS_EXPORTED` amali 10 000 tagacha kartani bitta direktor tasdig‘i bilan beradi. Boshqa eksportlarning 500 satrdan keyingi ikkinchi shaxs tasdig‘i, kunlik eksport limiti va audit saqlangan.

Har bir 25 talik qism, farzand kirish tasdig‘i, hisob va majburiy audit atomar. So‘rov kaliti bir xil bo‘lgan qayta urinish parolni yana almashtirmaydi. Tarmoq uzilganda **Davom ettirish** ishlatiladi; qayta kirilganda 24 soatlik **Tayyor kartalar PDF** orqali yaratilgan kartalarni olish mumkin.

## Yangilash

Oddiy loyiha yangilash oqimi yangi migratsiyani qo‘llashi kerak:

```sh
npm install
npm run db:generate
npm run db:migrate
npm run build
```

API va web jarayonlarini qayta ishga tushiring. Migratsiya mavjud ota-onalar yoki parollarni avtomatik o‘zgartirmaydi.
