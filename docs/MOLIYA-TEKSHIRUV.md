# Moliya implementatsiyasi va tekshiruv qaydi

Sana: 2026-10-17. Ushbu qayd lokal tekshiruv dalillaridir; production infratuzilmasi, bank yoki fiskal integratsiya ishlayotganini bildirmaydi.

## Tayyorlangan qism

- Besh ichki menyu, moliyaviy hisobot, direktor/buxgalter/yordamchi kabineti va `financialAccess` asosidagi ota-ona ko‘rinishi.
- Xizmat, shu oyda ham yangi versiyasi yaratiladigan tarif, shartnoma shartlari versiyalari va shartnomada aniq tanlangan to‘lanadigan oylar.
- Bitta faol individual chegirma; hisob qatori yakunini 0,01 UZSgacha ROUND_HALF_UP bilan yaxlitlash; 100% bepul hisob.
- Qoralama va chiqarilgan hisob; stale pricing/version tekshiruvi; to‘liq, qisman, muddati o‘tgan holatlar.
- Tasdiqlangan/qoralama to‘lov, qo‘lda ko‘rib chiqiladigan taqsimlash, alohida qarz va avans; himoyalangan Unicode PDF kvitansiya.
- Direktor tasdiqlaydigan chegirma, hisob tuzatishi, bekor qilish, qarshi yozuv va haqiqiy pul qaytarish. Qaytarish tasdig‘i hamda hujjat bilan bajarilishi alohida bosqichlar.
- Soxta yangi tushum bo‘lmagan boshlang‘ich qoldiq; davr yopish/qayta ochish va yakuniy qoldiq nusxasi.
- 50 tadan sahifalangan ro‘yxatlar va ayni sahifa uchun ruxsatli XLSX eksporti. Hisob tayyorlash/chiqarish APIlari bir amalda 100 tagacha yozuv bilan cheklangan.

## Xavfsizlik va hisob invariantlari

Pul `NUMERIC(14,2)` / Prisma `Decimal` bilan, API miqdorlari satr bilan yuritiladi. UI taqsimlash arifmetikasi butun kopekdagi `BigInt` orqali bajariladi. Pul va audit bitta tranzaksiyada. Mutatsiyalar joriy actor/session, securityVersion, rol, permission, maktab va tegishli o‘quvchini qayta tekshiradi; keyin oldingi idempotent natijani qaytarishi mumkin.

Bir xil actor/kalit/mazmun bir xil natija beradi. Boshqa mazmun rad etiladi. Javob noaniq bo‘lsa forma yangi pul amalini bloklaydi va ayni payload/kalitni qayta yuboradi. Bu holatda ham tizimdan chiqish tugmasi mavjud. Doimiy brauzer omboriga moliyaviy so‘rov yoki parol yozilmaydi.

SQL compound foreign keylar maktab/o‘quvchi bog‘lanishlarini saqlaydi. Noyob indekslar dublikat hisob, boshlang‘ich qoldiq, qarshi yozuv va bank/terminal reference’ni ushlaydi. Runtime pul/taqsimlash/tarif/shartnoma-versiyasi yozuvlarini UPDATE/DELETE qila olmaydi. Deferred constraint triggerlar qarzning hisoblar qoldig‘iga, avansning taqsimlanmagan manbalarga tengligini va manfiy qoldiq yo‘qligini tekshiradi. Zarur moliyaviy audit yo‘q bo‘lsa tranzaksiya commit bo‘lmaydi.

Qaytarish bajarilishida joriy asl manba yana tekshiriladi. Tasdiqlangan ikki so‘rov ham qaytariladigan summadan oshib keta olmaydi. Hisobga to‘langan pul qaytarilsa tegishli qarz qayta ochiladi; hisobni kamaytirish alohida tasdiqdir.

Moliya uchun 20:00 cheklovi ishlatilmaydi. Muddati o‘tish Asia/Tashkent sanasi bilan aniqlanadi. Yopilgan oyga yoki keyingi yopiq oyning yakunini o‘zgartiradigan oldingi sanaga yozish bloklanadi.

Buxgalter yaratish funksiyasi qat’iy ACCOUNTANT rolini ishlatadi; login kichik harflarga keltiriladi, parol Argon2id, TOTP/sessiya himoyalari mavjud oqimda qoladi. Buxgalter bloklanganda sessiya/challenge’lar bekor qilinadi. Parol auditga yoki idempotent natijaga yozilmaydi; so‘rov mazmuni HMAC bilan taqqoslanadi.

## Haqiqatan bajarilgan tekshiruvlar

| Tekshiruv | Natija |
|---|---|
| `npm test` | **408 ta alohida test**, 11 ketma-ket bosqich; yakunda hech biri skipped qolmagan |
| Moliya APIlari | 25 ta real HTTP/PostgreSQL testi umumiy to‘plamga kiradi |
| Aniq pul/sana/PDF/idempotent UI buyruqlari | 8 ta alohida unit testi umumiy to‘plamga kiradi |
| Audit ko‘rinishi | 3 ta test, jumladan moliya permissionlari va shartnoma versiyasi |
| Mavjud hajm sinovlari | 5 000 o‘qituvchi profili, 5 000 o‘quvchi, 5 000 guruh taqsimoti, 720 dars nusxasi; mavjud vaqt va tranzaksiya chegaralari saqlangan |
| TypeScript | API build va web production build/typecheck o‘tgan; root `npm run typecheck` ham bajarilgan |
| Next.js production build | `npm run build -w @maktabcrm/web -- --webpack` o‘tgan |
| Standart Turbopack build | Ushbu cloud muhitida workerning port ochishi `EPERM` bilan bloklangan; o‘tdi deb ko‘rsatilmaydi. Repozitoriy default build buyrug‘i almashtirilmagan |
| `npm audit --audit-level=high` | Info/low/moderate/high/critical: **0**; paket o‘rnatilmagan yoki yangilanmagan |
| `git diff --check` | Whitespace xatosi yo‘q |
| Test baza to‘sig‘i | Ikkita noto‘g‘ri/mos kelmagan baza konfiguratsiyasi ilova importi va SQLdan oldin rad etilgan |

API sinovlari anonim/noto‘g‘ri rol, ota-ona yozuvi, begona farzand/maktab IDsi, CSRF, ortiqcha maydon, noto‘g‘ri summa, permission olib tashlanishi, MFAgacha sessiya yo‘qligi, PDF/eksport qamrovi, auditda sir yo‘qligi, bir xil va raqobatlashuvchi to‘lovlar, qaytarishlar, audit rollbacki, SQL mutatsiyasi rad etilishi, yopiq davr, shartnoma/chegirma dublikati va stale narxni qamraydi. Juda kichik summa va 100% bepul hisob real invoice chiqarish oqimida ham tekshirilgan.

## Haqiqiy brauzer tekshiruvi

Chromiumda 1440 px kompyuter va 390 px telefon ko‘rinishi sun’iy lokal test bazasi bilan tekshirildi. Xizmat/tarif yaratish, shartnomada to‘lovchi va oy tanlash, qoralama/chiqarilgan hisob, tasdiqlangan to‘lov va taqsimlash, direktor qarori, hujjatli qaytarish, himoyalangan PDF olish, buxgalter va ota-ona qamrovi o‘tgan. Sahifa/telefon dialogida gorizontal overflow va JavaScript runtime xatosi kuzatilmagan.

To‘lov commit bo‘lgach javob ataylab uzilgan: forma bloklangan, ayni so‘rov qayta yuborilgach faqat bitta to‘lov qolgan. Alohida, API javoblari brauzerda taqlid qilingan sinovda noaniq natija paytida tizimdan chiqish tugmasi faol qolishi va login sahifasiga chiqishi tekshirilgan. Ushbu oxirgi sinov real autentifikatsiya sinovi deb hisoblanmaydi; real auth/sessiya himoyalari umumiy API testlarida tekshirilgan.

Brauzerda ro‘yxat turini almashtirganda eski javob noto‘g‘ri jadvalda render bo‘lishi topilib tuzatildi: natija uning query kalitiga mos bo‘lsagina ko‘rsatiladi. Keyin oqimlar qayta tekshirilgan.

## Migratsiya va qamrov chegaralari

`202610170001_finance` qo‘shimcha migratsiya. Mavjud o‘quvchi/sinf/jurnal ma’lumotini ommaviy qayta yozmaydi. Testlarning reset/migratsiyalari **faqat maktabcrm_test** bazasida bajarilgan; asosiy ilova bazasiga migratsiya/reset qilinmagan.

Merge’dan keyin `npm run db:generate`, `npm run db:migrate`, so‘ng `npm run dev` bajariladi. SQL trigger/FKlar migratsiyaning muhim qismi; ularni chetlab o‘tuvchi `db push` yoki runtimega migrator huquqi berish qo‘llanmaydi. O‘rnatilgan ilovada API resurslari bilan birga litsenziyalangan `apps/api/resources/fonts` papkasi ham bo‘lishi kerak.

Imzolangan shartnoma fayli yuklash, Click/Payme, avtomatik bank operatsiyasi, fiskal chek, tashqi buxgalteriya integratsiyasi va production backup/tiklash ushbu ishda tayyor yoki tekshirilgan deb ko‘rsatilmaydi. Raqamli shartnoma shartlari/versiyalari saqlanadi. Qo‘llanma: [MOLIYA-QOLLANMA.md](MOLIYA-QOLLANMA.md).
