# Ota-onalarga login-parol kartalarini tarqatish

Direktorning **O‘quvchilar → Ota-onalar** sahifasi xodimlar bilan bir xil oqimdan foydalanadi:

1. **Ro‘yxat**da ota-onalarni tanlang va tanlov panelidagi **Login yaratish**ni bosing. Yuqoridagi **Login yaratish** tugmasi barcha mos ota-onalar uchun ishlaydi.
2. Oynada tanlov va o‘tkazib yuboriladigan yozuvlarni ko‘rib, yaratishni boshlang. Hisoblar 25 tadan atomar yaratiladi; tarmoq xatosidan so‘ng **Davom ettirish** ayni so‘rovni takrorlamasdan davom etadi.
3. **Login kartalari** oynasida maktab brendli namunalar va **PDF yuklab olish** bor. PDF A4ga 6 tadan, QR kod va kesish chiziqlari bilan chiqadi. Oynadagi namunada parol niqoblangan; haqiqiy vaqtinchalik parol faqat himoyalangan PDFga beriladi.
4. **Hisoblar (login)** tabida login va kabinetning **Yo‘q / Kutilmoqda / Faol / Bloklangan** holatini ko‘ring. Bitta ota-onaning **Parolni tiklash** tugmasi shu yaratish va karta oqimidan foydalanadi.

**Karta chop etish**ni tanlov panelidan, hisob satridan yoki yuqoridagi umumiy tugmadan ochish mumkin. Profil sahifasi ham shu komponentlardan foydalanadi. Telefon, shartnoma va boshqa ota-ona funksiyalari o‘z joyida qoladi.

- Yangi hisob logini ota-ona kodi (`par…`); to‘qnashuv bo‘lsa raqamli qo‘shimcha qo‘yiladi. Ishlatilmagan eski `parent_…` taklif hisobining logini saqlanadi.
- Har bir hisobga alohida 14 belgili tasodifiy vaqtinchalik parol beriladi. Birinchi kirishda ota-ona yangi parol o‘rnatadi.
- Yangi kabinet uchun direktorning ommaviy amali bazadagi amaldagi faol farzand bog‘lanishlarini bir marta tasdiqlaydi. Har bir ota-onaga alohida yashash tasdig‘ini bosish talab qilinmaydi. Yangi qarindoshlik yaratilmaydi; moliyaviy, shartnoma va xabarnoma huquqlari o‘zgarmaydi.
- Ishlayotgan yoki allaqachon vaqtinchalik parol berilgan hisoblar ommaviy qayta yaratishda saqlanadi. Bloklangan, faol bo‘lmagan va faol farzandsiz hisoblar o‘tkazib yuboriladi. Mavjud hisobda bekor qilingan farzandga kirish huquqi qayta berilmaydi.
- Tiklash faqat tanlangan hisobning parolini almashtiradi, eski sessiyalar, qurilmalar va takliflarni bekor qiladi. Boshqa ota-onalar o‘zgarmaydi.

## Yetkazish va xavfsizlik

Hisobdagi doimiy parol faqat Argon2id xeshi sifatida saqlanadi. Chop etiladigan vaqtinchalik parolning shifrlangan yetkazish nusxasi 24 soat saqlanadi; keyin fon vazifasi uni tozalaydi. Ochiq parol JSON javobi va auditga kiritilmaydi; brauzerning localStorage yoki sessionStorage xotirasiga yozilmaydi. PDF faqat uni yaratgan, vakolati amaldagi direktorga beriladi (`private, no-store`). Ota-ona parolini o‘zgartirgan yoki hisob tiklangan bo‘lsa eski karta qayta eksport qilinmaydi.

Eksport va tiklash sessiyaga hamda aynan so‘rovga bog‘langan qayta tasdiqdan o‘tadi. Foydalanuvchi talab qilgan ommaviy tarqatish uchun faqat `POST /parent-access/packages/export` va `PARENT_CARDS_EXPORTED` amali 10 000 tagacha kartani bitta direktor tasdig‘i bilan beradi. Boshqa eksportlarning 500 satrdan keyingi ikkinchi shaxs tasdig‘i, kunlik eksport limiti va audit saqlangan.

Har bir 25 talik qism, farzand kirish tasdig‘i, hisob va majburiy audit atomar. So‘rov kaliti bir xil bo‘lgan qayta urinish parolni yana almashtirmaydi. Tarmoq uzilganda **Davom ettirish** ishlatiladi; qayta kirilganda 24 soat ichida **Karta chop etish** orqali yaratilgan kartalarni olish mumkin.

## Yangilash

Oddiy loyiha yangilash oqimi yangi migratsiyani qo‘llashi kerak:

```sh
npm install
npm run db:generate
npm run db:migrate
npm run build
```

API va web jarayonlarini qayta ishga tushiring. Migratsiya mavjud ota-onalar yoki parollarni avtomatik o‘zgartirmaydi.
