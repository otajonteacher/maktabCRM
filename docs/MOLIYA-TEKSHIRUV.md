# Moliya: implementatsiya va tekshiruv dalillari

2026-11-07. Bu lokal tekshiruv qaydi; production deploy, bank/fiskal integratsiya yoki zaxira tiklash sinovi emas. Ekranlar: [18 ko‘rinish xaritasi](MOLIYA-DIZAYN.md). Ishlatish: [qo‘llanma](MOLIYA-QOLLANMA.md).

## Qamrov

Oltita asosiy menyu, moliyaviy karta, kiritish va qaror shakllari, qarzdorlik hisoboti, bo‘sh/qidiruv/yuklanish/xatolik/huquq holatlari va mobil ekranlar. Avvalgi hisob, shartnoma, taqsimlash, qaytarish va ota-ona kabineti saqlanadi; yangi kassa/bank, haqiqiy xarajatlar, budjet va yopiladigan ish haqi jarayoni ularga ulanadi.

Pul `NUMERIC`/Prisma `Decimal`, API summalari satr, brauzerdagi hisoblash namunalari `BigInt`. Audit va pul yozuvlari atomar. Yangi SQL cheklovlari maktabga tegishlilik, joriy sessiya/rol, o‘zgarmas pul tarixi, xarajat/ish haqi chiqimiga mos tasdiqlangan manba va muvozanatli ichki o‘tkazmani tekshiradi. Runtimega yangi jadvallar uchun minimal huquqlar ochiq belgilanadi; migrator vakolati berilmaydi.

## Bajarilgan avtomatik tekshiruvlar

- Prisma klient generatsiyasi, API TypeScript build, web typecheck va Next.js production webpack build bajarildi.
- Umumiy Vitest ishga tushirilishi: **46 fayl, 1084 test o‘tdi** (568,44 s). Shu paytdagi moliya testlari ham shu hisobda.
- Oxirgi moliya tekshiruvi: **42 test o‘tdi**. Umumiy yugurishdan keyingi qo‘shimcha ikki test va ro‘yxat/eksport optimallashtirishlari shu yugurishda tekshirildi. Sonlar qo‘shib ko‘rsatilmaydi.
- `git diff --check` bajarildi.

Sinovlar faqat himoyalangan, alohida **localhost maktabcrm_test** bazasida sun’iy shaxslar bilan ishladi. Mavjud ilova bazasiga reset, seed yoki migratsiya bajarilmadi. Test faylining o‘zi ham runtime va migrator manzili/roli/mahalliy test bazasi nomini tekshiradi.

Moliyaviy holatlar: 10% chegirma, to‘liq/qisman to‘lov, ortiqcha avans, yaxlitlash va nol hisob; shartnoma/chegirma dublikati va eskirgan tarif; ikki raqobatlashuvchi to‘lov/qaytarish/xarajat; bir xil kalitni takrorlash; audit yo‘q bo‘lsa rollback; davr yopish va orqa sanani cheklash; hisoblar o‘tkazmasining umumiy tushum/sarfga qo‘shilmasligi; tasdiqning o‘zi pul chiqimi emasligi.

Ruxsatlar: anonim, CSRF, ortiqcha maydon, boshqa maktab/shaxs/hujjat; ota-onaning begona farzandi; faol xodimning faqat o‘z xarajati; kassirning aniq hisobi, eski umumiy permission orqali aylanib o‘ta olmasligi va grant olib tashlangach eski kvitansiya ham yopilishi; ish haqining faqat direktor/buxgalterga ochiqligi.

Ish haqi: barcha stavkalar mavjudligi, o‘zgargan stavkada eskirgan hisob rad etilishi, direktor tasdig‘i, haqiqiy to‘lovning bir marta yozilishi, yopish/qayta ochish ikkinchi chiqim yaratmasligi; faqat qabul qilingan amaldagi KPI summasi, eski/qayta ochilgan KPI rad etilishi, bitta tavsiyaning ikki oyda ishlatilmasligi.

Fayllar va hisobot: sanitizatsiyalangan xususiy hujjat, haqiqiy tur va egasi, eski bog‘langan hujjatni tahrirda saqlash, huquqsiz olish/biriktirish; o‘zbekcha XLSX matni formula bo‘lib ketmasligi; to‘liq filtrlangan eksport, ish haqi qidiruvining eksportga mosligi; to‘lovchi ruxsati qaytarilganda avvalgi qarzdorlik eslatmasi ham inboxdan yashirilishi; eslatmani tayyorlash yubormasligi, yuborishda holat va ruxsat qayta tekshirilishi.

## Brauzer tekshiruvi

Chromiumda production buildning haqiqiy React sahifalari **sun’iy API javoblari** bilan tekshirildi. Bu UI tekshiruvi real bank yoki production bazasi sinovi deb ko‘rsatilmaydi. 01–18 ko‘rinishlar, ichki tablar, 1920 / 1366 / 1093 / 911 / 768 / 390 px kengliklar tekshirildi; hujjatning gorizontal kengayishi va JavaScript runtime xatosi kuzatilmadi. Telefonda keng ma’lumot jadvallari o‘z konteynerida aylantiriladi, pul ro‘yxati esa ixcham ko‘rinishga o‘tadi. Planshetda finance menyusi yig‘iladi, tugma matni harfma-harf siqilmaydi.

Brauzerda shakl buyruqlari ham tekshirildi: shartnoma tanlovlari, aniq to‘lov taqsimoti va javob uzilganda forma bloklanishi; qayta urinish bir xil kalit va bir xil mazmunni yubordi. Xarajat/ish haqi, shartnoma/hisob va kirim/chiqim/qaytarish tablari ketma-ket almashtirildi. Eski javob faqat o‘z sahifa/tab/filtr kalitida ko‘rsatiladi.

## Migratsiya va ishga tushirish

Yangi migratsiya: `202611070002_finance_desk`. Mavjud moliyaviy yozuvlar va o‘quvchilar tarixi saqlanadi. Eski to‘lovlarda yangi hisob maydoni bo‘sh qoladi; ular dashboardda “hisob biriktirilmagan” deb aniq ko‘rsatiladi. Yangi jadvallar haqiqiy ma’lumot kiritilmaguncha bo‘sh.

Merge’dan keyin: `npm ci`, `npm run db:generate`, `npm run db:migrate`, so‘ng ishlab chiqishda `npm run dev`; productionda odatdagi build/restart. `db push` SQL trigger/FK/audit himoyalarining o‘rnini bosmaydi. PDF uchun API bilan birga `apps/api/resources/fonts` ham saqlanadi. Hujjat sanitizatsiyasi amaldagi PDF/rasm utilitalaridan foydalanadi.

Cheklovlar: bir maktab/UZS; yakuniy tasdiq direktor vakolatida, ustma-ust chegirma berilmaydi. Bank orqali pulni avtomatik yuborish, Click/Payme, fiskal chek, imzolangan shartnoma fayli yoki ko‘p valyutali konsolidatsiya qo‘shilgani da’vo qilinmaydi. Kabinetga qarzdorlik eslatmasi tashqi SMS/Telegram emas. Productionga joylash va zaxira nusxasi infratuzilmasi ushbu lokal tekshiruvga kirmaydi.
