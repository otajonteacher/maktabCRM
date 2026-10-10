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

## Keyingi qism — 2026-10-09

Direktorning kirish/TOTP, maktab brendi, sayqallangan bosh sahifa va filtrli audit tarixi amalga oshirildi; foydalanuvchi ko‘rinishni ma’qulladi. [O‘quv tuzilmasi](OQUV-TUZILMASI.md): yil/chorak, fan/xona va sinflar direktor uchun API, interfeys, migratsiya, audit va sinovlari bilan ulandi. [Xodimlar](XODIMLAR-TEKSHIRUV.md) va [o‘quvchilar](OQUVCHILAR-TEKSHIRUV.md) profillari, sinf tarixi/vasiy tasdiqlari va ikkala Excel importi amalga oshirildi. Akkaunt berish va yordamchi vakolatlari alohida keyingi ish; profil yaratish avtomatik login yoki huquq bermaydi. Guruh/jadval, davomat, baholar va moliya hali amalga oshirilmagan.

Keyingi qism 2-bosqichdagi asosiy ma’lumotlar bo‘ladi:

1. O‘quv yili/choraklar, sinflar, fanlar va xonalar — amalga oshirildi; keyingi import va jadval uchun ma’lumot asoslari.
2. Xodim/o‘qituvchi kartalari va fan biriktirish — amalga oshirildi. Profil bilan login akkaunti ajratilgan; akkaunt berish va yordamchi vakolatlari hali ulanmagan.
3. O‘quvchi kartalari, sinfga sana bilan qabul, vasiy bog‘lanishlari va o‘quvchi hisoblagichlari — amalga oshirildi. Vasiyga login kirishi alohida keyingi nazoratli amal.
4. Shu kartalar uchun `.xlsx` shablon → tekshirish → oldindan ko‘rish → tasdiqlash importi — amalga oshirildi; qo‘lda kiritish ham ishlaydi. Qat’iy worker, vakolat, preview va atomar yozish himoyalari sinovdan o‘tkazildi.
5. 3-bosqichdagi guruh/jadval moduli tayyor bo‘lganda jadval Excel importi ulanadi; to‘qnashuvlar tekshirilib, qoralama yaratiladi, e’lon qilish alohida amal.

Foydalanuvchining faqat Excel qabul qilish va zararli faylni API orqali ham rad etish talabi [EXCEL-IMPORT.md](EXCEL-IMPORT.md), TZ 24.1 va majburiy xavfsizlik siyosatiga qo‘shildi. Saqlangan v0.1 namunalar qoralama; amaldagi o‘quvchi/o‘qituvchi v1 shablonlari ilovadan olinadi. Keyingi o‘quv jarayoni qismi — aralash daraja guruhlari va dars jadvali; yangi kod ham majburiy xavfsizlik tekshiruvlaridan o‘tadi.


## Guruhlar — 2026-10-10

[Guruhlar va fan rejasi](GURUHLAR-TEKSHIRUV.md) direktor uchun ulandi: butun sinf, bir sinf ichidagi guruh va bir nechta sinfdan daraja guruhi; o‘qituvchi/a’zolik tarixi, sig‘im, qo‘lda biriktirish/ko‘chirish/yakunlash va himoyalangan Excel taqsimlash. O‘quvchining doimiy raqami va asosiy sinfi guruh taqsimlashida o‘zgarmaydi. Sinf qabuli/fan rejasi yopilsa bog‘liq a’zoliklar yakunlanadi. Guruh ro‘yxatiga vasiy kontaktlari yoki tug‘ilgan sana chiqarilmaydi.

Keyingi qism — **dars jadvali**: butun sinf va guruhlarning fan/o‘qituvchi davrlariga tayangan qoralama, xona/sinf/guruh/o‘qituvchi vaqt to‘qnashuvlari, tekshirilgan Excel orqali jadval qoralamasi va alohida e’lon qilish. Hozirgi guruh moduli jadval to‘qnashuvlari tekshirildi degani emas. Davomat, baholar/jurnal, login berish va moliya keyingi qismlar bo‘lib qoladi.
