# MaktabCRM — ishlab chiqishni boshlash rejasi

**Sana:** 2026-10-08, Asia/Tashkent.

**Asos:** tasdiqlangan TZ v1.1, keyingi suhbatdagi dizayn/texnologiya qarorlari va majburiy xavfsizlik siyosati.

**Holat:** texnologiya, dizayn va xavfsizlik kelishilgan; quyidagi ketma-ketlik direktor rolidan boshlash bo‘yicha tavsiya. Bu hujjat ilova yoki himoyalar allaqachon amalga oshirilganini anglatmaydi.

## Kelishilgan texnik qarorlar

- TypeScript; Next.js/React interfeys; NestJS REST API.
- PostgreSQL, Prisma va versiyalangan migratsiyalar.
- Tailwind CSS/shadcn/ui komponentlari, Recharts diagrammalari.
- Dastlab bitta maktab; modullarga ajratilgan yagona ilova. Redis, mikroservis, SMS va pulli tashqi xizmat boshlang‘ich shart emas.
- Har bir foydalanuvchida bitta rol. Boshqa rollarning vakolat doirasi arxitektura va ma’lumot modelida boshidan hisobga olinadi.

Ushbu qarorlar TZ v1.1dagi hali taklif sifatida ko‘rsatilgan stack va dizayn holatidan keyin kelishilgan. TZdagi boshqa ochiq biznes tafsilotlari shu bilan avtomatik tasdiqlanmaydi.

## Yakuniy direktor bosh sahifasi talablari

- Tezkor amallar yuqorida; muhim vazifalar va bugungi darslar ustuvor.
- Ixcham umumiy ko‘rsatkichlar, ortiqcha takroriy kartalarsiz.
- 7 kunlik davomat diagrammasi. “Qatnashuv” yonida “Barcha sinflar” yoki alohida sinf filtri; tanlov diagrammaga ta’sir qiladi.
- Dars bo‘lmagan kun “Dars yo‘q” deb ko‘rsatiladi; belgilanmagan davomat yashirincha kelgan/kelmagan sifatida hisoblanmaydi.
- So‘nggi o‘zgarishlar: o‘qituvchi, buxgalter, admin va direktor amallari; muallif, vaqt, obyekt va tegishli oldingi/yangi qiymatlar. To‘liq tarix alohida vakolatli jurnalda.
- 9 ta ixcham bo‘lim kartasi. O‘quvchilar: jami, o‘g‘il va qizlar soni. Qolganlari o‘z moduliga tegishli haqiqiy ko‘rsatkichlarni beradi.
- Sinf filtri maktab bo‘yicha umumiy kartalar qiymatini o‘zgartirmaydi. Barcha ko‘rsatkichlar serverdagi ruxsat qamroviga mos hisoblanadi.
- Qabul va Xabarlar keyingi bosqichda; hozir ularning kartalarida “2-bosqich” va son o‘rniga “—”.
- Dizayn namunasidagi sonlar production ma’lumoti yoki doimiy statistika emas. Modul tayyor bo‘lmaganda yoki ma’lumot bo‘lmaganda UI holatni ochiq ko‘rsatadi.

## Tavsiya etilgan ketma-ketlik

| Bosqich | Amalga oshiriladigan ish | Ko‘rib chiqiladigan natija |
|---|---|---|
| 1. Xavfsiz asos va direktor | Loyiha tuzilishi; baza/migratsiya; nazoratli birinchi direktor yaratish; login/parol; TOTP; sessiya; CSRF; server permissionlari; audit; direktor navigatsiyasi va maktab brendi | Direktor xavfsiz kiradi, maktab nomi/rangini o‘zgartiradi; o‘zgarish bazada va auditda saqlanadi; huquqsiz kirish rad etiladi |
| 2. Asosiy ma’lumotlar | Xodimlar, akkauntlar va yordamchi huquqlari; o‘quv yili, fan/xona, sinflar; o‘quvchilar va vasiy bog‘lanishlari | Haqiqiy boshlang‘ich ma’lumotlarni kiritish va ruxsatli boshqarish ishlaydi |
| 3. O‘quv jarayoni | Aralash daraja guruhlari; jadval/to‘qnashuv; davomat; 7 kunlik diagramma; 100 ballik jurnal; 20:00 va qayta ochish | Direktor maktabning kundalik akademik holatini ko‘radi; keyin o‘qituvchi kabineti shu xizmatlardan foydalanadi |
| 4. Moliya va hisobotlar | Tarif, chegirma, shartnoma, hisob, to‘lov, qarz, tasdiqlar, tranzaksiya/idempotentlik va eksport | Direktor uchun moliyaviy nazorat ishlaydi; buxgalterga alohida cheklangan kabinet ulanadi |
| 5. Boshqa kabinetlar va pilot | Yordamchi, o‘qituvchi, buxgalter, ota-ona va o‘quvchi ekranlari; to‘liq workflow sinovlari; backup/restore va production tayyorgarligi | Bir maktabdagi cheklangan qamrov bilan nazoratli pilot |

Direktor bosh sahifasining karkasi 1-bosqichda yaratiladi. Real ko‘rsatkichlar tegishli ma’lumot moduli tayyor bo‘lganda ulanadi; faqat soxta kartalar bilan “ishchi bosh sahifa tayyor” deb hisoblanmaydi. Boshqa rollarning server vakolatlari 5-bosqichgacha kechiktirilmaydi.

## Birinchi bosqichning majburiy tekshiruvlari

- Ochiq ro‘yxatdan o‘tish va umumiy standart direktor paroli yo‘q.
- Parolning o‘zi bilan direktorning himoyalangan sessiyasi berilmaydi; TOTP tasdiqlanishi kerak.
- Login/MFA cheklovi, sessiyani bekor qilish va CSRF tekshiriladi.
- Tizimga kirmagan yoki direktor vakolati bo‘lmagan foydalanuvchi brend/huquq/audit boshqaruviga kira olmaydi.
- Maktab sozlamasini o‘zgartirish va audit atomar saqlanadi; auditdagi sirlar va ortiqcha maydonlar tekshiriladi.
- Parol, TOTP siri va sessiya tokeni API javobi, log yoki brauzer to‘plamiga sizmaydi.
- Mavjud build/typecheck va tegishli integratsion sinovlar bajariladi; natijalar hamda qolgan to‘siqlar ko‘rsatiladi.

Har bir bosqich [AGENTS.md](../AGENTS.md) va [XAVFSIZLIK.md](XAVFSIZLIK.md) talablariga bo‘ysunadi. Jiddiy tegishli zaiflik hal qilinmaguncha productionga chiqarilmaydi.
