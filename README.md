# MaktabCRM

Xususiy maktab CRM tizimi: TypeScript, Next.js/React, NestJS va PostgreSQL 18.

Tasdiqlangan [TZ v1.1](docs/TZ-v1.1.md), [navigatsiya](docs/NAVIGATSIYA-v1.1.md) va keyingi dizayn/texnologiya kelishuvlarini jamlagan [ishlab chiqish rejasi](docs/ISHLAB-CHIQISH-REJASI.md).

## Ishlab chiqish holati

Direktor uchun login/TOTP, himoyalangan sessiya, maktab nomi/shiori/rangi va o‘zgartirish/o‘chirish cheklangan audit ishlaydi. [O‘quv tuzilmasi](docs/OQUV-TUZILMASI.md)da yil, chorak, fan, xona va sinflar boshqariladi; foydalanilmagan fan/xona tasdiqlash va audit bilan o‘chiriladi. [Xodimlar](docs/XODIMLAR-TEKSHIRUV.md)da profil, fan biriktirish, arxivlash va o‘qituvchi Excel oqimi ulandi. Import qat’iy ZIP/XML worker tekshiruvidan o‘tgan matn qiymatlarini oladi; ClamAV yoki tashqi xizmat talab qilinmaydi. [Excel yo‘riqnomasi](docs/EXCEL-IMPORT-FOYDALANISH.md). O‘quvchi, jadval, davomat, baholar va moliya hali ulanmagan. Interfeys ularning o‘rnida sun’iy ma’lumot ko‘rsatmaydi.

Build, TypeScript, jami 67 ta test va brauzerda real lokal API bilan direktor amallari tekshirildi. Modullar lokal ishlab chiqish uchun; pilot/production infratuzilmasi hali tayyor emas. Dastlabki natijalar [tekshiruv qaydi](docs/DIREKTOR-TEKSHIRUV.md)da, yangi modul tekshiruvlari [o‘quv tuzilmasi qaydi](docs/OQUV-TUZILMASI.md) va [xodimlar qaydi](docs/XODIMLAR-TEKSHIRUV.md)da ajratiladi.

## Lokal ishga tushirish

Windows CMD bo‘yicha [bosqichma-bosqich yo‘riqnoma](docs/LOKAL-CMD.md).

```text
npm ci
npm run setup
npm run db:generate
npm run db:migrate
npm run director:create
npm run dev
```

`npm run setup` bazaga ulanish va yangi maxfiy kalitlarni Gitdan chiqarilgan `.env` fayliga yozadi. Mavjud `.env` qayta yaratilmaydi: kalitlarni yo‘qotish TOTP va audit tekshiruviga ta’sir qiladi.

## Majburiy qoidalar

Har bir kod o‘zgarishidan oldin [AGENTS.md](AGENTS.md) va [XAVFSIZLIK.md](docs/XAVFSIZLIK.md) o‘qiladi. Vazifaning xavfsizlik va maxfiylik tekshiruvlari bajarilmasdan uning tayyorligi tasdiqlanmaydi.

Production API `.env` faylini avtomatik o‘qimaydi; xavfsiz runtime konfiguratsiya, HTTPS origin, alohida migratsiya vakolati va infratuzilma tekshiruvi talab qilinadi. Lokal sozlashning o‘zi production xavfsizligini isbotlamaydi.

## Tekshiruvlar

- `npm run build`: Prisma client, API va web build.
- `npm run typecheck`: API va web turlari.
- `npm test`: faqat alohida lokal `maktabcrm_test` bazasi uchun integratsion/kriptografik tekshiruvlar. `TEST_DATABASE_URL` va `TEST_MIGRATION_DATABASE_URL` talab qilinadi; oddiy ilova bazasi tozalanmaydi.
- `npm run audit:verify`: audit HMAC zanjirini tekshirish; shaxsiy yozuvlar konsolga chiqarilmaydi.
