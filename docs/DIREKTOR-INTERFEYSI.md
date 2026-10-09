# Direktor interfeysi va o‘zgarishlar tarixi

## Ko‘rinish

Oq fon, yumshoq binafsha aksent, rangli belgilar, ixcham kartalar va o‘qilishi osonroq matn ishlatiladi. Direktor tanlagan maktab rangi asosiy tugmalar va brend belgisiga qo‘llanadi. Tugma matni kontrastga qarab oq yoki qora bo‘ladi. Inter Variable (`@fontsource-variable/inter` 5.3.0, OFL-1.1) loyiha orqali, o‘z domenidan yuklanadi; brauzer tashqi shrift xizmatiga so‘rov yubormaydi.

Tezkor amallar tepada. Ko‘rsatkichlar, muhim vazifalar, 7 kunlik davomat va 9 ta bo‘lim kartasi bosh sahifada qoladi. Akademik va moliyaviy modullar hali ishlab chiqilmagan: ularning hisoblagichlari va diagrammasi sun’iy sonlar bilan to‘ldirilmaydi. Modul ishga tushganda haqiqiy ma’lumot ulanadi.

## Sahifalar

- `/dashboard`: bosh sahifa, so‘nggi **5 tagacha** audit yozuvi.
- `/dashboard/audit`: to‘liq tarix, har sahifada **20 tagacha** yozuv; sana, foydalanuvchi va amal filtrlari. Jadval ichida skroll va ketma-ket sahifalash bor.
- `/dashboard/settings`: maktab nomi, qisqa nomi, shiori va brend rangi.

Uzun o‘zgarish matni jadvalda ikki qatorda qisqartiriladi. «Batafsil» oynasi oldingi/yangi qiymatlarni to‘liq ko‘rsatadi; Escape bilan yopiladi. Tarix sanalari va vaqtlari `Asia/Tashkent` bo‘yicha ko‘rsatiladi, yil ham yoziladi. Sana filtrida ikkala chegara kuni ham kiradi. Sahifani yangilash yoki manzilni qayta ochish tanlangan bo‘limda qoladi; filtrlar hozircha manzilga yozilmaydi.

## Xavfsizlik

`GET /api/audit` va `GET /api/audit/actors` faqat autentifikatsiyadan o‘tgan direktorga ochiq. Server limit, cursor, foydalanuvchi IDsi, amal va sanalarni tekshiradi; ortiqcha query maydonlarini rad etadi. Tarix javobi mavjud ruxsatli maydonlar bilan cheklangan. Foydalanuvchi filtri uchun auditda uchragan so‘nggi 200 tagacha turli xodimning faqat IDsi va nomi beriladi; parol, TOTP, sessiya yoki ichki xavfsizlik maydonlari qaytmaydi. Foydalanuvchilar PostgreSQL ichida ajratiladi, to‘liq tarix ilova xotirasiga yuklanmaydi.

Audit yozish, xesh zanjiri va bazadagi o‘zgartirish/o‘chirish cheklovlari saqlanadi. Filtrlash va sahifalash parametrli Prisma so‘rovlari bilan bajariladi. Matn React orqali ekranga chiqariladi; HTML sifatida bajarilmaydi. Fon yangilanishi faqat maktab brendini va bosh sahifadagi oxirgi yozuvlarni yangilaydi, tarixning ko‘rilayotgan sahifasini qaytarmaydi va sessiya faoliyat muddatini sun’iy uzaytirmaydi.

Kelajakdagi menyu va sahifalar alohida modullar sifatida qo‘shiladi. Har bir yangi API o‘z server ruxsat tekshiruviga ega bo‘lishi shart; menyuning ko‘rinishi ruxsat o‘rnini bosmaydi.

## Lokal kodni yangilash (Windows CMD)

O‘zgarishlar GitHubdagi ishlatilayotgan branchga kelgach, ishlayotgan `npm run dev`ni **Ctrl+C** bilan to‘xtating va bajaring:

```cmd
cd /d D:\maktabCRM
git pull --ff-only
npm ci
npm run db:generate
npm run dev
```

Bu yangilanish uchun yangi baza, direktor akkaunti yoki migratsiya kerak emas. Mavjud `.env` va parollar saqlanadi; `npm run setup`ni takrorlash talab qilinmaydi. `npm ci` yangi shrift paketini o‘rnatadi; undan keyingi `db:generate` Prisma klientini qayta yaratadi.

## 2026-10-09 dagi tekshiruvlar

- API va web build hamda TypeScript tekshiruvlari muvaffaqiyatli bajarildi.
- Alohida sinov bazasida 21 ta test o‘tdi: autentifikatsiya, TOTP/tiklash, CSRF, rol cheklovlari, sozlamalar tranzaksiyasi, audit yaxlitligi, sana/foydalanuvchi/amal filtrlari, cursor bilan sahifalash va noto‘g‘ri querylar.
- Chromiumda haqiqiy lokal API va sun’iy ma’lumot bilan tekshirildi: bosh sahifada 5 ta yozuv, uzun matnning qisqartirilishi/to‘liq oynasi, 20 ta yozuvli sahifalar, oldinga/orqaga o‘tish, uchala filtr, bo‘sh natija, sahifani qayta yuklash va to‘g‘ridan-to‘g‘ri manzil.
- 1440, 390 va 320 piksel kengliklarda tekshirildi. Telefon menyusi ochilib/yopildi; sahifa yon tomonga chiqib ketmadi, katta jadval o‘z ichida skroll qilindi.
- Brauzerda tashqi tarmoq so‘rovi yoki JavaScript/konsol xatosi aniqlanmadi. Inter fayllari o‘z domenidan yuklandi. Auditdagi HTMLga o‘xshash sun’iy matn bajarilmadi.
- Tizimga kirmagan brauzerning audit va audit foydalanuvchilarini o‘qish so‘rovlari 401 bilan rad etildi; noto‘g‘ri rol 403 holati API sinovida tekshirildi.
- Lokal audit zanjiri tekshiruvi o‘tdi; `npm audit --omit=dev` o‘rnatilgan runtime paketlarda ma’lum zaiflik qaytarmadi.

Bu lokal/cloud ishlab chiqish tekshiruvi. Foydalanuvchining Windows kompyuteridagi yangi ko‘rinish va GitHub Actions natijasi ushbu yozuv bilan tekshirilgan deb hisoblanmaydi. Production infratuzilmasi alohida tekshiriladi.
