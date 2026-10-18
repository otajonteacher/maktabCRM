# MaktabCRM

Xususiy maktab CRM tizimi: TypeScript, Next.js/React, NestJS va PostgreSQL 18.

Tasdiqlangan [TZ v1.1](docs/TZ-v1.1.md), [navigatsiya](docs/NAVIGATSIYA-v1.1.md) va keyingi dizayn/texnologiya kelishuvlarini jamlagan [ishlab chiqish rejasi](docs/ISHLAB-CHIQISH-REJASI.md).

## Ishlab chiqish holati

Direktor uchun login/TOTP, himoyalangan sessiya, maktab nomi/shiori/rangi va o‘zgartirish/o‘chirish cheklangan audit ishlaydi. [O‘quv tuzilmasi](docs/OQUV-TUZILMASI.md)da yil, chorak, fan, xona va sinflar boshqariladi; foydalanilmagan fan/xona tasdiqlash va audit bilan o‘chiriladi. [Xodimlar](docs/XODIMLAR-TEKSHIRUV.md)da profil, fan biriktirish, arxivlash va o‘qituvchi Excel oqimi ulandi. [O‘quvchilar](docs/OQUVCHILAR-TEKSHIRUV.md)da profil, sinfga qabul/o‘tkazish tarixi, vasiy tasdiqlari, bitta ota-ona/vasiy bilan birgalikda yaratish va qo‘lda qo‘shishning o‘zida sinfni tanlab qabul qilish, Excel v3 yangi/importni to‘ldirish rejimlari, doimiy avtomatik ichki raqam, sinf va ichki raqamning son qismi bo‘yicha tartib va haqiqiy bosh sahifa sonlari ishlaydi. Mavjud o‘quvchilarni takror yaratmasdan vasiy bilan to‘ldirish mumkin. Importlar qat’iy ZIP/XML worker tekshiruvidan o‘tgan matn qiymatlarini oladi; ClamAV yoki tashqi xizmat talab qilinmaydi. [Excel yo‘riqnomasi](docs/EXCEL-IMPORT-FOYDALANISH.md). [Guruhlar va fan rejasi](docs/GURUHLAR-TEKSHIRUV.md): butun sinf, sinf ichidagi guruh va aralash daraja guruhlari, o‘qituvchi/a’zolik tarixi, sinf ichidagi guruhlar uchun haqiqiy o‘quvchi soniga mos jami sig‘im va takror o‘qituvchi cheklovi, auditli foydalanilmagan guruhni o‘chirish, alohida tarkib jadvallari va F.I.Sh./guruh davri tekshiriladigan Excel v2 taqsimlash ishlaydi. Sinf/daraja guruhlari alohida menyularda; tarkib jadvallari 8 qator bilan ochiladi va kengaytiriladi. Importga mos, faqat sxema o‘quvchilarini chiqaradigan auditli Excel eksporti bor. [Dars jadvali](docs/DARS-JADVALI.md): choraklik odatiy hafta, chorak chegaralari va yopilgan tarix, oldingi chorakdan tekshirib nusxalash, faqat fan nomlari bilan himoyalangan Excel import/eksport, bir smenadagi sinflar uchun tanaffus/ovqatlanish navbatlari, kunlararo vaqtlarni chekboks bilan sinxronlash, 5/6 kunlik hafta, har kun uchun alohida dars va tanaffus vaqtlari, smenalar, sinflarga alohida vaqt tartibi, qo‘lda tahrirlanadigan tanaffusdan keyingi vaqtlarni avtomatik hisoblash, sanali tarix, sinf/o‘qituvchi/xona ko‘rinishlari va guruhli darslar ulandi. Haqiqiy vaqt bo‘yicha o‘qituvchi/xona/o‘quvchi to‘qnashuvlari server hamda bazada tekshiriladi; o‘zgarishlar atomar audit bilan saqlanadi. Kompyuterda haftalik, telefonda kunlik jadval bor. [Elektron jurnal va baholar](docs/ELEKTRON-JURNAL.md): sanali dars va tarixiy tarkib, 100 ballik joriy/nazorat natijalari, qayta topshirish, yagona dars davomati, tasdiqlanadigan formula versiyalari, avtomatik chorak/yil, 20:00 cheklovi, vaqtli ruxsat va atomar audit qo‘shildi. Kompyuterda to‘liq kenglikdagi ixcham jurnal va katakda avtomatik saqlanadigan joriy baholar, telefonda kunlik ko‘rinish bor. O‘qituvchi o‘zining shu kungi faol raqamli bahosini 20:00 gacha izohsiz tuzatadi; har bir qiymat auditda qoladi. Baholash siyosatida qalam orqali yangi versiya sifatida tahrirlash va misollar bilan 7 betlik PDF qo‘llanma bor. Elektron jurnal ichida Jurnal/Baholash siyosati menyulari, fan va sinf/guruhga mos nazorat hamda alohida maktab choragini yakunlash mavjud; direktor yaratgan profilga bog‘langan akademik akkauntlar va ota-ona/o‘quvchi uchun cheklangan natijalar mavjud. Minimal baholar soni maktab tomonidan siyosatda belgilanmaguncha yakunlash bloklanadi. Moliya hali ulanmagan; bo‘sh bo‘limlar sun’iy maktab ma’lumotlari bilan to‘ldirilmaydi.

Direktor **Qidirish** yonidagi Excel/yuklash belgisi orqali barcha o‘quvchilarni amaldagi vasiy kontaktlari bilan [Excelga eksport qiladi](docs/OQUVCHILAR-EKSPORT.md). Filtrlar va ro‘yxat sahifasi eksportni cheklamaydi. Eksport va amaldagi o‘quvchi/o‘qituvchi import namunalarida ko‘k sarlavha, matn kataklari, mos ustun kengliklari, chegaralar va qotirilgan birinchi qator bor.

API/web build va TypeScript tekshiruvi o‘tdi. 2026-10-16 dagi umumiy `npm test` **362 ta testni 11 ketma-ket bosqichda to‘liq bajardi; bajarilmagan test qolmadi**. 5 000 o‘qituvchi, 5 000 yangi o‘quvchi/200 qabul, 5 000 guruh biriktiruvi va 720 darsli chorak nusxalash hajm sinovlari ham shu buyruq ichida o‘tdi. O‘quvchini tasdiqlash so‘rovi 2 853 ms, guruh biriktiruvi 2 667 ms bo‘ldi. Parser, tranzaksiya, fayl va test limitlari oshirilmadi; ruxsat, manba, sig‘im, to‘qnashuv, audit va rollback tekshiruvlari saqlangan. `npm audit --audit-level=high`: 0 zaiflik. Tuzatishlar va jurnalning 1440/390 px brauzer tekshiruvi [elektron jurnal qaydi](docs/ELEKTRON-JURNAL.md)da; avvalgi import ishlari [unumdorlik hisobotida](docs/GURUH-IMPORT-UNUMDORLIGI.md) saqlangan. Lokal natijalar production kafolati emas; GitHub Actions natijasi alohida tekshiriladi. Pilot/production infratuzilmasi hali tayyor emas.

## Lokal ishga tushirish

2026-10-18: **Foydalanuvchilar va huquqlar** bo‘limi Foydalanuvchilar / Huquqlar / Sessiyalar ichki menyulariga ajratildi. Direktor profillarga akkaunt ochadi, yordamchining jurnal/moliya vakolatlarini mustaqil sozlaydi, kirishni bloklaydi/tiklaydi va sessiyalarni yakunlaydi. Yangi akkauntga birinchi kirishda MFA va boshlang‘ich parolni almashtirish talab qilinadi. Parol/MFA reseti direktor paroli va yangi TOTP bilan; huquq pasaysa eski sessiyalar darhol bekor qilinadi. Yangi `202610180001_user_administration` migratsiyasi kerak. [Foydalanish](docs/FOYDALANUVCHILAR.md) · [Xavfsizlik va sinovlar](docs/FOYDALANUVCHILAR-XAVFSIZLIK.md).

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

## Login va maktab izolyatsiyasi

Hozir bitta maktab; kelajakdagi filiallar alohida baza va ilova nusxasida ishlaydi. [Qaror va production ingress shartnomasi](docs/MAKTAB-IZOLYATSIYASI.md). Lokal ishga tushirish o‘zgarmaydi. Production API uchun `LOGIN_PROXY_MODE=loopback` va `/api/`ni bevosita APIga uzatuvchi ishonchli HTTPS ingress talab qilinadi; [Nginx andozasi](deploy/nginx-school.conf.example) deploydan oldin moslashtiriladi va tekshiriladi. Buxgalter MFA bilan kirgach, tayyorlanayotgan kabinet sahifasini ko‘radi; direktor APIlariga huquq berilmaydi.
