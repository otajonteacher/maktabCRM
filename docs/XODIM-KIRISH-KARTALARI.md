# Xodimlarning kirish ma’lumotlari

> 2026-11-21: xodim hisoblarini yaratish va PDFda tarqatish bo‘yicha amaldagi yangi tartib [Avtomatik login/parol kartalari](XODIM-LOGIN-PAROL-KARTALARI.md)da. Quyidagi eski yaratish/paket muddatlari tarixiy oqimga tegishli; yangi kartalarni faqat direktor, o‘sha sessiyadagi 10 daqiqalik paket orqali oladi.


Direktor menyusidagi shu sahifa o‘qituvchi, yordamchi va buxgalter akkauntlarining loginini va holatini ko‘rsatadi. Akkaunt egasining shaxsiy parolini qayta ochib ko‘rsatmaydi.

## O‘qituvchilarni tanlab yaratish

Foydalanuvchilar → **O‘qituvchilarni tanlab yaratish** yoki kartalar sahifasidagi **O‘qituvchilarga akkaunt**ni bosing. Barcha o‘qituvchilar sahifalab ko‘rsatiladi; ism, familiya yoki ichki raqam bilan qidirish mumkin. Akkaunti bor va faol bo‘lmagan profillar belgilanadi, ularga qayta akkaunt ochilmaydi. Bir amalda 25 tagacha akkauntsiz faol o‘qituvchini tanlang. Tanlov sahifalar orasida saqlanadi.

Rol shu oqimda **O‘qituvchi**. Login ismdan hosil bo‘ladi: `shohijahonteacher`; band bo‘lsa birinchi bo‘sh `shohijahonteacher1`, keyin `2` va hokazo. Kirill harflari lotinga o‘tkaziladi; apostrof va login uchun yaroqsiz belgilar olib tashlanadi. Har bir yangi akkauntga mustaqil, tasodifiy **14 belgili** parol yaratiladi: katta-kichik harflar, raqam va maxsus belgi bilan.

Yaratish sababini kiriting. Saqlash va audit bitta tranzaksiyada bajariladi; xato bo‘lsa shu to‘plam to‘liq qaytariladi. Takror yuborish mavjud akkaunt parolini yangilamaydi. Yangi xodim uchun bittalab **Foydalanuvchi qo‘shish** oynasi ham qolgan. Unda ham tasodifiy 14 belgili parol oldindan to‘ldiriladi; **Yangi tasodifiy parol** bilan yangilash, ko‘zcha bilan ko‘rsatish/yashirish va zarur bo‘lsa qo‘lda tahrirlash mumkin. O‘qituvchi, yordamchi yoki buxgalter yaratilgach, alohida PDF kartasi beriladi.

## Vaqtinchalik parolli PDF

Yaratilgach vaqtinchalik kartalar oynasi ochiladi. Parol odatda yashirin, ko‘zcha orqali ko‘rinadi. **Kartalarni PDF yuklash** A4da o‘ntagacha ixcham karta va kesish chiziqlari bo‘lgan faylni yuklaydi. Uzun yozuvlar uchun kattaroq karta tanlanadi. Kartada xodim ismi, rol, login, vaqtinchalik parol va kirish manzili bor. Uni tegishli xodimga shaxsan yetkazing.

Parolning qayta ochiladigan nusxasi bazada saqlanmaydi. Oyna yopilganda, sahifadan chiqilganda yoki o‘n daqiqalik oyna tugaganda brauzerdagi tarqatish nusxasi tozalanadi. Zarur PDFni oldin yuklang. Yuklangan/chop etilgan fayl tarqatish nusxasi hisoblanadi; xodim parolni almashtirsa, fayl avtomatik yangilanmaydi, undagi eski parol yaroqsiz bo‘ladi. Eksport oldidan akkaunt versiyasi va parolni almashtirish holati yana tekshiriladi.

Oyna yo‘qolsa yoki parol unutilsa, direktor kartadagi **Yangi vaqtinchalik parol**ni bosadi. O‘z joriy paroli, yangi bir martalik autentifikator kodi va sabab bilan tasdiqlaydi. Yangi tasodifiy parol beriladi, xodimning eski sessiyalari bekor qilinadi. Yangi karta yana birinchi ko‘rsatish oynasida beriladi.

## Sahifa yopilgandan keyin o‘qituvchilar PDFsi

**Foydalanuvchilar** va **Xodimlarning kirish ma’lumotlari** sahifalarida doimiy **O‘qituvchilar kartalari PDF** tugmasi bor. Faqat faol profilga bog‘langan, faol va boshlang‘ich parolini hali almashtirmagan o‘qituvchilar ko‘rsatiladi. Yordamchi, buxgalter va shaxsiy parolini allaqachon almashtirgan o‘qituvchilar bu eksportga kirmaydi.

Bir amalda 25 tagacha o‘qituvchini tanlang; qidiruv va sahifalash mavjud. Direktor joriy paroli, hali ishlatilmagan autentifikator kodi va sabab bilan tasdiqlaydi. Tizim eski parolni qayta o‘qimaydi: **yangi tasodifiy 14 belgili vaqtinchalik parollar yaratadi**, tanlanganlarning eski vaqtinchalik parollari va sessiyalarini bekor qiladi. Tayyor oynada **Kartalarni PDF yuklash**ni bosing. Oldingi tarqatilmagan kartalar endi yaroqsiz; xodimlarga yangi nusxani bering.

Tanlashdan keyin parolini almashtirgan o‘qituvchi saqlash paytida ham eksportdan chiqariladi. Boshqa direktor parolni yangilagan bo‘lsa, eski tanlov rad etiladi: ro‘yxatni qayta oching. Parol o‘zgarishlari, audit va PDF tayyorlash bitta tranzaksiyada; xatoda hech kimning paroli qisman yangilanmaydi. Tayyor oynada keyinchalik parol o‘zgarsa eski PDF yuklanishi bloklanadi. Kartalar nusxasi yana faqat shu qisqa tarqatish oynasida mavjud bo‘ladi.

## Yordamchi vakolati va oddiy kartalar

Kartalarni tanlab **Login kartalari PDF** orqali parolsiz ro‘yxat yuklanadi. Unda shaxsiy yoki avval berilgan vaqtinchalik parol bo‘lmaydi.

Direktor Foydalanuvchilar → Huquqlar → yordamchini tanlash orqali **Xodimlarning kirish ma’lumotlari** qismida ikkita huquq beradi: ko‘rish va parolsiz PDFga chiqarish. Eksport ko‘rish huquqisiz berilmaydi. Huquq kamaytirilsa eski sessiyalar bekor qilinadi. Akkaunt yaratish va yangi vaqtinchalik parol berish faqat direktorda. Jurnal/moliya vakolatlari mustaqil.

## O‘qituvchining kirishi

O‘qituvchi login-parol bilan kiradi; Google Authenticator talab qilinmaydi. Boshlang‘ich parolni birinchi kirishda almashtirish majburiy: almashtirmaguncha jurnal va ish bo‘limlari ochilmaydi. Birinchi majburiy almashtirishda hozirgina login bilan tasdiqlangan joriy parol qayta so‘ralmaydi: faqat yangi parol va uning takrori kiritiladi. Server bu yengillikni aynan majburiy almashtirish holatidagi o‘qituvchi sessiyasiga beradi; boshqa rollarda yoki oddiy keyingi almashtirishda berilmaydi. Parol yangilangach qayta kiradi. Keyingi parol almashtirishda ham o‘qituvchidan TOTP so‘ralmaydi, joriy paroli tekshiriladi. Boshqa rollarning amaldagi MFA talabi saqlangan.

## Yangilash — CMD

PR main’ga merge qilingach dasturni `Ctrl+C` bilan to‘xtating va loyiha papkasida bajaring:

```cmd
git checkout main
git pull --ff-only origin main
npm run db:generate
npm run db:migrate
npm run dev
```

`202610180003_staff_access` migratsiyasi yordamchi vakolati jadvali va tor SQL funksiyasini qo‘shadi. Akkauntlarni yoki parollarni qayta yaratish kerak emas. `.env` va paketlar o‘zgarmagan.
