# Xodimlar: hisoblar va tug‘ilgan kunlar

> 2026-11-21: xodim hisoblarini yaratish va PDFda tarqatish bo‘yicha amaldagi yangi tartib [Avtomatik login/parol kartalari](XODIM-LOGIN-PAROL-KARTALARI.md)da. Quyidagi eski yaratish/paket muddatlari tarixiy oqimga tegishli; yangi kartalarni faqat direktor, o‘sha sessiyadagi 10 daqiqalik paket orqali oladi.


2026-11-06. `/dashboard/staff?tab=accounts` va `?tab=birthdays`. Eski `/dashboard/staff-access` manzili Hisoblar tabiga yo‘naltiriladi. Eski API boshqa integratsiyalar uchun saqlanadi; rollar matritsasi va butun tizim sessiyalari alohida qoladi.

## Vakolatlar

Direktor barcha amallarni boshqaradi. Yordamchiga `Xavfsizlik va Huquqlar → Foydalanuvchilar` profilida ko‘rish, parolsiz eksport va **kadrlar boshqaruvi** alohida beriladi. Kadrlar boshqaruvini yangi yoqish direktorning joriy paroli va yangi TOTP kodini talab qiladi. Eski ko‘rish/eksport huquqi boshqaruvga avtomatik aylantirilmaydi. Vakolat maktab, faol ish holati va jonli sessiya bilan har so‘rovda tekshiriladi.

Kadrlar hisob yaratishi, parolni tiklashi, bloklashi, sessiyalarni yopishi, maxfiy paketini olishi va tabrikni navbatga qo‘yishi mumkin. Yangi hisob roli mavjud xodim turidan olinadi; ixtiyoriy rol yuborish mumkin emas. Rol o‘zgartirish va avtomatik maktab sozlamalarini saqlash direktorga tegishli. Parolsiz hisobot uchun eksport huquqi ham kerak. Boshqaruv huquqi bo‘lmagan foydalanuvchiga tug‘ilgan sana/yosh berilmaydi.

## Hisob xavfsizligi

- 9 belgili tasodifiy vaqtinchalik parol, chalkash belgilar ishlatilmaydi; Argon2id xesh, birinchi kirishda majburiy almashtirish. Xodim tanlaydigan doimiy parolning avvalgi 14 belgili talabi saqlanadi.
- Vaqtinchalik parol 7 kun amal qiladi. Muddati tugagach kirish va qolgan sessiya bilan ishlash rad etiladi; yangi parolni administrator tiklaydi.
- Ketma-ket 5 noto‘g‘ri parol hisobni 15 daqiqaga to‘sadi. IP/login urinish cheklovi ham saqlanadi.
- Yangi va tiklangan parollar faqat egasining shifrlangan 24 soatlik paketida. Holat hisobotida parol yo‘q. Paket muddati, egasi va securityVersion qayta tekshiriladi; yangi parol, huquq o‘zgarishi yoki bloklash eski nusxani yaroqsiz qiladi.
- Ketgan xodim bloklanadi. Qaytishda faqat ish holati sababli qo‘yilgan blok tiklanadi, qo‘lda qo‘yilgan blok saqlanadi. Ta’til uchun standart hisob faol; direktor siyosatni o‘zgartirishi mumkin. Yangi siyosat keyingi ish holati o‘zgarishida qo‘llanadi.
- Muhim amallar va eksport auditga yoziladi. Ommaviy amallar requestKey orqali takrorlanishdan himoyalangan.

## Tug‘ilgan kun va maxfiylik

Yangi xodim formasida va **xodim v2 XLSX shablonining oxirgi ustunida** `Tug‘ilgan sana` ixtiyoriy. Sana matn: YYYY-MM-DD yoki DD.MM.YYYY, 1900-yildan bugungacha. Eski v1 fayldan qiymatlarni yangi shablonga ko‘chirish kerak; qat’iy ustun/shablon tekshiruvi saqlanadi. Import hech qanday rol yoki kabinet yaratmaydi.

Bugun, keyingi 7 kun, keyingi 30 kun, oylar, yil, yubiley va sanasi yo‘q ko‘rinishlar bor. 29-fevral tug‘ilgan kunlari kabisa bo‘lmagan yilda 28-fevralda hisoblanadi. Yosh faqat direktor/vakolatli kadrlarga beriladi. `/account/preferences` da xodim o‘z kunini yashiradi; administrator ham profilida yashirishi mumkin. Ikkala sozlamadan biri yoqilgan bo‘lsa, tabrik ro‘yxatidan chiqariladi. Xodimlar boshqa xodimning sozlamasini o‘zgartira olmaydi. Nafaqa eslatmasi standart o‘chirilgan, yosh chegarasi bo‘sh; faqat direktor ko‘radi.

## Xabarlar

Tabriklar SMS/Telegram yoki ikkala kanal uchun navbatga yoziladi. Shablonlar faqat `{ism}` va `{maktab}` o‘zgaruvchilarini oladi; standart shablonlarda yosh yo‘q. Rejalangan vaqt serverda Asia/Tashkent bo‘yicha tekshiriladi, o‘tgan sana va 1 yildan uzoq vaqt rad etiladi. Xabar mazmuni bazada shifrlangan.

Avtomatik tabrik standart o‘chirilgan. Yoqilganda ishchi har 30 soniyada bugungi tabriklarni rejalaydi; xodim/kun/kanal uchun bir marta. Jonli vakolat, ish holati, yashirish va kanal bog‘lanishi yuborishdan oldin qayta tekshiriladi. SMS oldindan oylik limitni atomar band qiladi. `ACCEPTED` — provayder qabul qilganini bildiradi, yetkazilganiga kafolat emas. `UNKNOWN` va `SENDING` qayta yuborilmaydi; 10 daqiqalik noaniq holat UNKNOWN bo‘ladi. Telefon yo‘q, limit yetarli emas yoki kanal sozlanmagan holatlar tarixda alohida ko‘rinadi.

Vaqtinchalik parol eslatmasi standart yoqilgan; 1, 3, 6 va 7-kun, 08:00 dan keyin, faqat SMS sozlangan va limit bor bo‘lsa yuboriladi. Xabarda parol yo‘q. Tug‘ilgan kunni yashirish xavfsizlik eslatmasini o‘chirmaydi.

**Telegram hozir ulanmagan.** UI va server bu holatni aniq ko‘rsatadi. Keyinchalik serverning maxfiy muhitida `STAFF_TELEGRAM_BOT_TOKEN` va ochiq bot nomi `STAFF_TELEGRAM_BOT_NAME` sozlanadi; token chatga/Gitga yozilmaydi. Bot long polling ishlatadi, boshqa polling/webhook bilan bir vaqtda ishlatilmasin. Xodim o‘z autentifikatsiyalangan kabinetidan 15 daqiqalik bir martalik havola oladi va shaxsiy chatda tasdiqlaydi. Chat identifikatori shifrlanadi. Ochiq Telegram username avtomatik chat identifikatori sifatida ishlatilmaydi. Bot ulanmaguncha Telegram xabarlari yuborilmaydi.

## Ishga tushirish va tekshiruv

`npm run db:migrate` yangi `202611060001_staff_accounts_birthdays` migratsiyasini qo‘llaydi. API qayta yig‘ilib/restart qilinadi. Migratsiya hisob metama’lumotlarini yaratadi, mavjud kabinetlarga boshqaruv ruxsatini avtomatik bermaydi.

`tests/staff-office.test.ts`: rol/egalik, maydon soxtalashtirish, vaqtinchalik parol muddati, 5 urinish, yashirish, HR kabinet yaratishi, maxfiy paket, ommaviy tiklash, rejalangan vaqt, yubiley/kabisa kuni, SMS limiti va noaniq holatni qayta yubormaslik. Provayderlar testlarda mock; haqiqiy SMS yoki Telegram yuborilmaydi.

### Bajarilgan tekshiruv dalili

- API TypeScript build va web TypeScript tekshiruvi o‘tdi; Next.js production webpack yig‘ilishi o‘tdi.
- To‘liq to‘plam: 44 fayl, 1017 test; 1016 tasi o‘tdi, bittasida doimiy test o‘qituvchisining yangi xavfsizlik metama’lumoti fixture resetda o‘chirilgan edi. Fixture ishlab chiqarishdagi boshlang‘ich yozuvga moslandi. Keyingi yo‘naltirilgan director tekshiruvida barcha 27 tanlangan test o‘tdi (482 tasi shu tor qayta tekshiruvda tanlanmagan). So‘ng yangi staff-office 19 testi va mavjud staff-hub 13 testi birga, jami 32/32 o‘tdi. To‘liq to‘plam bu oxirgi fixture tuzatishidan keyin yana boshidan bajarilmadi.
- Chromiumda sun’iy ma’lumotlar: 390, 768, 911, 1093, 1366 va 1920 px; 125% va 150% o‘lcham. Hisoblar, ommaviy tiklash, tug‘ilgan kunlar, tabrik va avtomatik sozlama bo‘yicha 34 tekshiruv. Sahifa/dialog chetga chiqishi, tugma matni kontrasti, o‘chirilgan avtomatika va ulanmagan Telegram holati tekshirildi; brauzer xatosi yo‘q.
- Haqiqiy SMS/Telegram yuborilmadi. Tashqi provayder bilan yetkazish hali sinovdan o‘tkazilmagan; Telegram boti hozir sozlanmagan.
