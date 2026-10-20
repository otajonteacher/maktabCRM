# Windows CMD — direktor modulini lokal ishga tushirish

Node.js 24, npm 11+, Git va PostgreSQL 18 kerak. `maktabcrm`, `maktabcrm_migrator`, `maktabcrm_app` pgAdmin orqali yaratilgan bo‘lishi kerak. Bu yo‘riqnoma build va xavfsizlik sinovlari o‘tgach lokal tekshirish uchun; production deploy emas.

## 1. Loyihani yuklash

CMD’da buyruqlarni bittadan bajaring:

```cmd
if not exist C:\Projects mkdir C:\Projects
cd /d C:\Projects
git clone --branch codex/director-foundation https://github.com/otajonteacher/maktabCRM.git
cd maktabCRM
```

GitHub kirishni so‘rasa, Git Credential Manager ochgan ishonchli brauzer oynasidan kiring. Token/parolni chatga yubormang. Shu papka oldin mavjud bo‘lsa, uning fayllarini o‘chirmang; mavjud checkoutni tekshiring.

## 2. Paketlarni o‘rnatish

```cmd
npm ci
```

Prisma o‘z rasmiy fayllarini `binaries.prisma.sh`dan oladi. TLS yoki checksum tekshiruvini o‘chirmang. Xato chiqsa, maxfiy qiymatlarsiz xato matnini yuboring.

## 3. Maxfiy lokal konfiguratsiya

```cmd
npm run setup
```

Savollarga javoblar:

| Savol | Javob |
|---|---|
| PostgreSQL manzili | O‘zgartirmagan bo‘lsangiz Enter — `localhost` |
| PostgreSQL porti | O‘zgartirmagan bo‘lsangiz Enter — `5432` |
| maktabcrm_migrator paroli | pgAdmin’da shu rol uchun belgilagan parol |
| maktabcrm_app paroli | pgAdmin’da shu rol uchun belgilagan boshqa parol |

Parol yozilganda ekranda ko‘rinmaydi. Bu normal holat. Sozlash `.env`ni yaratadi; bu fayl Gitga kiritilmaydi. Uni chatga yubormang. Skript mavjud konfiguratsiyani qayta yozmaydi.

Savollar ko‘rinmasa yoki eski umumiy “Sozlash bajarilmadi” xabari chiqsa, shu loyiha papkasida `git pull --ff-only`, keyin `npm run setup` bajaring. Tuzatilgan skript sababni maxfiy qiymatlarni chiqarmasdan tushuntiradi. Setup hali PostgreSQLga ulanmaydi: uning xatosi bazadagi parol noto‘g‘riligini isbotlamaydi.

“Paroli bir xil” xabari chiqsa, pgAdmin → Login/Group Roles → tegishli rol → Properties → Definition → Password orqali ikki rolga turli parollar belgilang, har birini Save qiling. Keyin setupga shu parollarni kiriting. “Paroli bo‘sh” xabarida o‘sha parolni klaviaturadan yozib, Enter bosing.

## 4. Baza jadvallarini yaratish

```cmd
npm run db:generate
npm run db:migrate
```

Migratsiya `maktabcrm_migrator` orqali ishlaydi. Kundalik API esa `maktabcrm_app`dan foydalanadi. Prisma `migrate deploy` tayyor migratsiyani qo‘llaydi; bu bosqichda shadow database yoki rolga `Create databases` vakolati kerak emas.

### Sinov bazasi resetidan keyingi sxema ruxsati

Reset sxema ruxsatlarini ham qayta yaratadi. Migratsiyalar runtime akkauntiga
`public` sxemasida faqat `USAGE` beradi; jadval yaratish, auditni tahrirlash/o‘chirish
vakolatini bermaydi. Oldin reset qilingan bazada kirish ruxsati yo‘qolgan bo‘lsa,
yangilanishni olgach `npm run db:migrate`, so‘ng `npm run audit:verify` bajaring.
Bu tuzatish mavjud ma’lumotlar va audit yozuvlarini o‘zgartirmaydi.

Audit tekshiruvi xatolarni ajratadi:

- `AUDIT_SCHEMA_USAGE`: sxemaga kirish ruxsati yo‘q; migratsiyalarni qo‘llang.
- `AUDIT_CHAIN_MISMATCH`: yozuvlarning oldingi imzoga bog‘lanishi mos kelmadi.
- `AUDIT_HASH_MISMATCH`: audit imzosi mos kelmadi; kalit yoki yozuv yaxlitligini tekshirish kerak.
- `AUDIT_VERIFY_FAILED`: ulanish, boshqa baza ruxsatlari yoki konfiguratsiya tekshiriladi.

Texnik kodlar parol, kalit, baza URLi yoki audit mazmunini chiqarmaydi.
Xatoni yo‘qotish uchun auditni qayta imzolash, `.env` kalitlarini almashtirish yoki
bazani yana reset qilish kerak emas. To‘liq reset faqat alohida tasdiqlangan sinov
ma’lumotlari uchun ishlatiladi; u foydalanuvchilar va tarixni ham o‘chiradi.

## 5. Birinchi direktor

```cmd
npm run director:create
```

Login, ko‘rinadigan ism va kamida 12 belgili kuchli parolni kiriting. Parolni takrorlang. Bazada faol direktor mavjud bo‘lsa, skript yangi direktor yaratmaydi. Umumiy standart admin paroli yo‘q.

## 6. Lokal dasturni ishga tushirish

```cmd
npm run dev
```

CMD oynasi ochiq qolsin. Brauzer manziliga `http://localhost:3000` kiriting. Dastur faqat lokal interfeysda tinglaydi; baza portini internetga ochish kerak emas.

`npm run dev` avval `predev` orqali Prisma clientni avtomatik tayyorlaydi. `npm ci`dan keyin ham shu buyruq yetarli; bu tayyorlash migratsiya qilmaydi va bazadagi ma’lumotlarni o‘zgartirmaydi.

Eski versiyada `@prisma/client has no exported member`, `PrismaClient` yoki `Property ... does not exist on type Database` kabi ko‘p TypeScript xatolari chiqsa, CMD’da Ctrl+C, keyin loyiha ildizida `npm run db:generate` va `npm run dev` bajaring. `.env`, baza yoki direktor hisobini qayta yaratmang. Generatsiya bajarilmasa, uning xatosini avval hal qiling; xavfsizlik/typecheck tekshiruvini o‘chirmang.

Direktor logini/paroli bilan kiring. Birinchi kirishda Authenticator ilovasi bilan QRni skanerlang, 6 xonali kodni tasdiqlang. Bir martalik zaxira kodlarini xavfsiz joyda saqlang; ular qayta ko‘rsatilmaydi. QR, TOTP siri va zaxira kodlarini ulashmang.

Shundan keyin maktab nomi, qisqa nomi, shiori va rangini saqlab ko‘ring; o‘zgarish auditda ko‘rinadi.

## To‘xtatish va qayta ishga tushirish

To‘xtatish: CMD’da `Ctrl + C`. Keyingi ishga tushirishda shu loyiha papkasida `npm run dev` yetarli; `.env` va direktor qayta yaratilmaydi.

O‘quv yili, chorak, fan/xona va sinflarni boshqarish ulandi. Mavjud ilovani yangilash va moduldan foydalanish: [O‘quv tuzilmasi](OQUV-TUZILMASI.md). Yangi migratsiya uchun `npm run db:migrate` kerak; bazani, `.env` yoki direktorni qayta yaratmang.

Logo/fayl yuklash, akkauntlarni boshqarish, o‘quvchi kartalari, jadval/davomat/baholar, moliya va production infratuzilmasi keyingi ishlar. Hali ulanmagan modullarning kartalari son o‘rniga `—` ko‘rsatadi.


## Xodimlar moduliga yangilash

GitHubdagi yangi o‘zgarish main’ga birlashtirilgach, ishlayotgan CMD’da Ctrl+C. D:\maktabCRM papkasida:

```cmd
git pull --ff-only
npm ci
npm run db:generate
npm run db:migrate
npm run dev
```

**Xodimlar** menyusi orqali qo‘shish, tahrirlash, fanlarga biriktirish, arxivlash/tiklash ishlaydi. `.env`, bazani va direktorni qayta yaratmang. Dastur startupda API JavaScriptini ham tayyorlaydi; Excel worker TypeScript yuklovchisini xotira limitida ishga tushirmaydi.

Excel importi uchun alohida antivirus o‘rnatish talab qilinmaydi. Server fayl tuzilishi va kataklarni cheklangan workerda tekshiradi. [Excel import yo‘riqnomasi](EXCEL-IMPORT-FOYDALANISH.md).

## 2026-10-09: toza install’dan keyingi startup tekshiruvi

`npm ci`dan keyin API buildida 74 ta Prisma/types xatosi qayta hosil qilindi. Root `predev` hook qo‘shilgach, qo‘lda db:generate bajarmasdan `npm run dev` clientni generatsiya qildi, API/web ishga tushdi. Ikkala yo‘l orqali minimal health, anonim staff/audit/import shablon uchun 401 va login HTML tekshirildi. Paket versiyasi, lockfile, schema, migratsiya, maxfiy konfiguratsiya va kirish siyosati o‘zgartirilmadi. Bu Linux cloud sinovi; foydalanuvchining Windows CMD kompyuterida buyruqlarni o‘zi bajaradi.
