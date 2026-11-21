# Xodimlar: profil, hisoblar va chop etish

> 2026-11-21: xodim hisoblarini yaratish va PDFda tarqatish bo‘yicha amaldagi yangi tartib [Avtomatik login/parol kartalari](XODIM-LOGIN-PAROL-KARTALARI.md)da. Quyidagi eski yaratish/paket muddatlari tarixiy oqimga tegishli; yangi kartalarni faqat direktor, o‘sha sessiyadagi 10 daqiqalik paket orqali oladi.


`/dashboard/staff` direktor uchun xodimlar ro‘yxati, kabinet holati, tug‘ilgan kunlar, ommaviy amallar va shaxsiy profillarni birlashtiradi. Yangi ekranlarning o‘lchamlari `staff-hub.module.css` bilan faqat shu bo‘limga qo‘llanadi: h1 28 px, profil sarlavhasi 24 px, karta sarlavhasi 16 px, modal 20 px, oddiy boshqaruvlar 34 px / 12 px, jadval matni 11 px, yordamchi matn 10–11 px, satrlar odatda 42 px. Ko‘p matnli satr mazmuniga qarab o‘sadi; jadvalning skroli o‘z kartasi ichida qoladi.

## Hisoblar

- Login: xodim raqamidan `ustoz0001` yoki lotinga o‘girilgan `ism.familiya`; band bo‘lsa raqam qo‘shiladi. Bir paketda 500 tagacha hisob.
- Mavjud hisoblar, ketgan/faol bo‘lmagan va hali ish boshlamagan xodimlar o‘tkaziladi. Yaratish atomar va so‘rov kaliti bilan takroriy yaratishdan himoyalangan.
- Vaqtinchalik parol foydalanuvchi talabiga muvofiq 9 belgi: 4 tasodifiy belgi, tire, yana 4 belgi. Chalkash belgilar chiqarilgan, katta/kichik harf va raqam bor. Argon2id xeshi saqlanadi; birinchi kirishda shaxsiy parolga almashtirish shart. Shaxsiy parolning mavjud kamida 14 belgilik talabi saqlangan. Eski `/staff-access` oqimi ham o‘zgarmagan.
- Rol xaritasi: o‘qituvchi → TEACHER (Ustoz); O‘IBDO‘/MMIBDO‘ → ASSISTANT (Zavuch, jurnal o‘qish/tuzatish/eksport); buxgalter → ACCOUNTANT; kassir → ASSISTANT (Kassir, moliya o‘qish/yozish, eksport va yakuniy tasdiqsiz); boshqa → ASSISTANT (Cheklangan, qo‘shimcha akademik/moliyaviy vakolatsiz). Cheklangan hisob autentifikatsiyadan o‘ta oladi; yopiq modullar unga ochilmaydi.
- Direktor va buxgalterning TOTP talabi saqlanadi. Yordamchilar ham mavjud MFA oqimidan o‘tadi.
- Rolni o‘zgartirish/parol tiklash direktorning joriy paroli, bir martalik TOTP va sababni talab qiladi. Sessiyalar yopiladi; rol kamaytirilganda oldingi jurnal/moliya grantlari ham olib tashlanadi. Bloklash va sessiya yopish mavjud versiya/sabab himoyasidan foydalanadi.

## Maxfiy paketlar

Login varaqlari faqat yaratgan direktorning amaldagi sessiyasi bilan olinadi. Paket AES-256-GCM bilan shifrlangan holda ko‘pi bilan 24 soat turadi; muddat tugaganda API uni ochmaydi va fon tozalagichi har daqiqada o‘chiradi. Direktor xavfsizlik versiyasi o‘zgarsa paket ham ochilmaydi. Xodim parolini almashtirsa, bloklansa yoki xavfsizlik versiyasi o‘zgarsa, uning eski varag‘i paketdan chiqariladi. Parollar URL, QR, audit yoki brauzer localStorage’iga yozilmaydi.

PDF A4 da 2×3 ta kesiladigan karta, Excel esa haqiqiy `.xlsx` fayl. Login QR faqat `/login` manzilini saqlaydi. Har bir ko‘rish/yuklab olish va tiklash auditga yoziladi; parol yoki xesh auditga kiritilmaydi.

SMS mavjud `SmsProvider` va maktabning oylik `SmsBudget` limitidan foydalanadi. Har yuborish uchun segmentlar atomar band qilinadi. Qabul qilingani noma’lum bo‘lgan urinish avtomatik takrorlanmaydi. Provayder yoki limit sozlanmagan bo‘lsa, interfeys/server aniq xato qaytaradi. Ishlab chiqish sinovlarida haqiqiy SMS yuborilmaydi.

## Profil va ID kartalar

Profilning 6 tabi haqiqiy biriktirishlar, jadval, yo‘qlik, zamena, KPI, hujjatlar va kirish tarixini ko‘rsatadi. Kiritilmagan/yo‘q natija `—` bilan ko‘rsatiladi. Tug‘ilgan kunlar keyingi 30 kun uchun; yuklama, attestatsiya va tug‘ilgan kun eslatmalari profil ma’lumotlaridan olinadi. Jarima/rag‘bat ballari o‘zgarmas tarix yozuvi sifatida saqlanadi va ish haqiga avtomatik bog‘lanmaydi.

Diplom va boshqa hujjatlar PDF/PNG/JPEG, 2 MiBgacha; haqiqiy mazmun tekshiriladi va xavfsiz PDF/rasmga qayta ishlanadi. Profil rasmi PNG/JPEG/WebP, 1 MiBgacha. Fayllar shifrlangan xususiy maydonlarda, faqat direktor uchun; ochiq statik manzil yo‘q. Mavjud profil/hujjat tarixi bo‘lsa xodimni o‘chirish o‘rniga ish holati o‘zgartiriladi.

ID PDF old/orqa tomon, CR80 (54×86 mm ga yaqin 153×244 pt) yoki A4 da 6 ta karta bilan chiqariladi. A4 orqa bet ustunlari uzun chetdan ikki tomonlama chop etish uchun akslantiriladi. QR faqat tizimga kirishni talab qiladigan profil manzili; parol, telefon yoki boshqa maxfiy maydon kiritilmaydi. Maktab nomi/logo/ranglari mavjud sozlamalardan, manzil va telefon ID karta oynasidagi versiyali sozlamadan, amal yili faol o‘quv yilidan olinadi.

## Yangilash

Bu o‘zgarish `202611050001_staff_hub` migratsiyasini talab qiladi. Yangi API ishga tushishidan oldin odatiy `npm run db:migrate` bajariladi; so‘ng yangi API/web qayta ishga tushiriladi. Mavjud hisoblar va parollar avtomatik almashtirilmaydi.

Tekshiruvlar: `tests/staff-hub.test.ts` yangi oqimlarning ruxsatlari, CSRF, ortiqcha maydonlar, boshqa maktab/paket egasi, rollar, xeshlash, paket muddati, PDF/Excel, tiklash, sessiyalar, xususiy fayllar, SMS limiti va takroriy so‘rovlarni qamrab oladi. Brauzer ko‘rinish sinovlari sun’iy ma’lumotlar bilan bajariladi; ular haqiqiy API integratsiya testlarini almashtirmaydi.
