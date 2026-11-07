# Moliya: implementatsiya va tekshiruv dalillari

2026-11-07. Bu lokal tekshiruv qaydi; production deploy, bank/fiskal integratsiya yoki zaxira tiklash sinovi emas. Ekranlar: [18 ko‘rinish xaritasi](MOLIYA-DIZAYN.md). Ishlatish: [qo‘llanma](MOLIYA-QOLLANMA.md). Yangi imkoniyat: [Excel importlari va doimiy stavkalar](MOLIYA-IMPORT.md).

## Qamrov

Oltita asosiy menyu, moliyaviy karta, kiritish va qaror shakllari, qarzdorlik hisoboti, bo‘sh/qidiruv/yuklanish/xatolik/huquq holatlari va mobil ekranlar. Avvalgi hisob, shartnoma, taqsimlash, qaytarish va ota-ona kabineti saqlanadi; yangi kassa/bank, haqiqiy xarajatlar, budjet va yopiladigan ish haqi jarayoni ularga ulanadi.

Pul `NUMERIC`/Prisma `Decimal`, API summalari satr, brauzerdagi hisoblash namunalari `BigInt`. Audit va pul yozuvlari atomar. Yangi SQL cheklovlari maktabga tegishlilik, joriy sessiya/rol, o‘zgarmas pul tarixi, xarajat/ish haqi chiqimiga mos tasdiqlangan manba va muvozanatli ichki o‘tkazmani tekshiradi. Runtimega yangi jadvallar uchun minimal huquqlar ochiq belgilanadi; migrator vakolati berilmaydi.

## Bajarilgan avtomatik tekshiruvlar

- Prisma klient generatsiyasi, API TypeScript build, web typecheck va Next.js production webpack build bajarildi.
- Yakuniy umumiy Vitest yugurishi: **47 fayl, 1134 test o‘tdi** (668,19 s). Yangi moliya importi, arifmetika, eski importlar va huquq/sessiya testlari shu hisobda.
- Excel importi, arifmetika va foydalanuvchi vakolatlari bo‘yicha yakuniy maqsadli yugurish: **3 fayl, 108 test o‘tdi** (52,07 s). Moliya/arifmetika — 90, huquq/sessiya — 18. Sana-soatga ega chiqim ro‘yxati va naqd usuli shu yugurishda tekshirildi; sonlar umumiy yugurishga qo‘shib ko‘rsatilmaydi.
- `git diff --check` bajarildi.

Sinovlar faqat himoyalangan, alohida **localhost maktabcrm_test** bazasida sun’iy shaxslar bilan ishladi. Mavjud ilova bazasiga reset, seed yoki migratsiya bajarilmadi. Test faylining o‘zi ham runtime va migrator manzili/roli/mahalliy test bazasi nomini tekshiradi.

Moliyaviy holatlar: 10% chegirma, to‘liq/qisman to‘lov, ortiqcha avans, yaxlitlash va nol hisob; shartnoma/chegirma dublikati va eskirgan tarif; ikki raqobatlashuvchi to‘lov/qaytarish/xarajat; bir xil kalitni takrorlash; audit yo‘q bo‘lsa rollback; davr yopish va orqa sanani cheklash; hisoblar o‘tkazmasining umumiy tushum/sarfga qo‘shilmasligi; tasdiqning o‘zi pul chiqimi emasligi.

Ruxsatlar: anonim, CSRF, ortiqcha maydon, boshqa maktab/shaxs/hujjat; ota-onaning begona farzandi; faol xodimning faqat o‘z xarajati; kassirning aniq hisobi, eski umumiy permission orqali aylanib o‘ta olmasligi va grant olib tashlangach eski kvitansiya ham yopilishi; ish haqining faqat direktor/buxgalterga ochiqligi.

Ish haqi: barcha stavkalar mavjudligi, o‘zgargan stavkada eskirgan hisob rad etilishi, direktor tasdig‘i, haqiqiy to‘lovning bir marta yozilishi, yopish/qayta ochish ikkinchi chiqim yaratmasligi; faqat qabul qilingan amaldagi KPI summasi, eski/qayta ochilgan KPI rad etilishi, bitta tavsiyaning ikki oyda ishlatilmasligi.

Fayllar va hisobot: sanitizatsiyalangan xususiy hujjat, haqiqiy tur va egasi, eski bog‘langan hujjatni tahrirda saqlash, huquqsiz olish/biriktirish; o‘zbekcha XLSX matni formula bo‘lib ketmasligi; to‘liq filtrlangan eksport, ish haqi qidiruvining eksportga mosligi; to‘lovchi ruxsati qaytarilganda avvalgi qarzdorlik eslatmasi ham inboxdan yashirilishi; eslatmani tayyorlash yubormasligi, yuborishda holat va ruxsat qayta tekshirilishi.

## Brauzer tekshiruvi

Chromiumda production buildning haqiqiy React sahifalari **sun’iy API javoblari** bilan tekshirildi. Bu UI tekshiruvi real bank yoki production bazasi sinovi deb ko‘rsatilmaydi. 01–18 ko‘rinishlar, ichki tablar, 1920 / 1366 / 1093 / 911 / 768 / 390 px kengliklar tekshirildi; hujjatning gorizontal kengayishi va JavaScript runtime xatosi kuzatilmadi. Telefonda keng ma’lumot jadvallari o‘z konteynerida aylantiriladi, pul ro‘yxati esa ixcham ko‘rinishga o‘tadi. Planshetda finance menyusi yig‘iladi, tugma matni harfma-harf siqilmaydi.

Brauzerda shakl buyruqlari ham tekshirildi: shartnoma tanlovlari, aniq to‘lov taqsimoti va javob uzilganda forma bloklanishi; qayta urinish bir xil kalit va bir xil mazmunni yubordi. Xarajat/ish haqi, shartnoma/hisob va kirim/chiqim/qaytarish tablari ketma-ket almashtirildi. Eski javob faqat o‘z sahifa/tab/filtr kalitida ko‘rsatiladi.

## Excel importi va doimiy stavkalar tekshiruvi

Moliya uchun 16 import turi qo‘shildi. Qo‘shimcha tekshiruvlarda real API va alohida test bazasi bilan quyidagilar tekshirildi: ko‘rib chiqishda biznes yozuvlari saqlanmasligi; takroriy haqiqiy xarajat va importni qayta bosishning farqi; bank operatsiyasi raqamining qo‘lda va importda takrorlanmasligi; xodim/oy dublikati; doimiy asosiy haqning keyingi oylarga o‘tishi, oylik qo‘shimcha va ushlanmalarning o‘tmasligi; tasdiqlangan butun ish haqi to‘plamining bir marta to‘lanishi; tasdiqsiz chiqimning rad etilishi.

100 qatorli fayl atomar saqlandi, 101-qator rad etildi. Yopiq davr, eskirgan qoldiq/manba, tugagan tekshiruv muddati, begona import egasi, bekor qilingan kassa ruxsati va CSRF tekshirildi. Import SAVEPOINT ichidagi audit majburiyligi va oldingi tranzaksiyaning auditini qayta ishlatib bo‘lmasligi sinovdan o‘tdi. Audit joriy bazadagi tranzaksiya holati bilan tekshiriladi; ilova va DB soatlarini solishtirishga tayanmaydi. Huquqni kamaytirish eski sessiyani bekor qilishi haqidagi mavjud ikki test ham o‘tdi. Hisoblarga taqsimlash va avans, qoralama hisob, direktor tasdig‘iga yuboriladigan tarif/chegirma/qaytarish ham tekshirildi.

Cheklangan arifmetik parser bir xil qatordagi oddiy sonlarni Decimal bilan hisoblaydi; soxta Excel cached natijasi hisobga olinmadi. Funksiya, boshqa qator/varaq, zanjirli formula, nolga bo‘lish, chuqurlik/hajm/qiymat chegaralari rad etildi. Oldingi xodim parserining formulalarni rad etishi saqlandi. O‘zbekcha to‘rt varaqli namuna, vakolatga mos kodlar va bajarilmaydigan xato XLSX eksporti tekshirildi.

Chromiumda yakuniy production build **sun’iy API javoblari** bilan tekshirildi: barcha asosiy sahifa va ichki tabdan import sahifa pastida ochilib skroll bo‘ldi, dialog ochilmadi; 16 tur tanlandi; namuna/xato fayli yuklandi; to‘rtta qator holati va formula natijasi ko‘rsatildi; xatoli fayl saqlanmadi; takroriy operatsiya tanlovi talab qilindi. Javob uzilganda forma bloklandi, qayta urinish bir xil kalit va mazmun yubordi. Kvitansiya Toshkent vaqtida ko‘rsatildi; xuddi shu faylni qayta tanlash ishladi. Doimiy stavka shakli ham ochildi.

1366 / 1093 / 768 / 390 px kengliklarda gorizontal sahifa kengayishi va JavaScript runtime xatosi kuzatilmadi. Desktopda fayl yuklash qatori 150 px dan pastligi ham tekshirildi; mobil jadval o‘z konteynerida skroll qiladi.

## Migratsiya va ishga tushirish

Migratsiyalar: avvalgi `202611070002_finance_desk` va yangi `202611070003_finance_import`. Yangi migratsiya hisob kodlari, o‘zgarmas stavka versiyalari, shifrlangan import tekshiruvi/kvitansiyasi va SAVEPOINTga mos atomar moliyaviy auditni qo‘shadi. Eng so‘nggi eski asosiy haq doimiy stavka sifatida olinadi, oylik qo‘shimcha/ushlanma ko‘chirilmaydi va eski oylik yozuvlari qayta yozilmaydi. Mavjud moliyaviy yozuvlar va o‘quvchilar tarixi saqlanadi. Eski to‘lovlarda yangi hisob maydoni bo‘sh qoladi; ular dashboardda “hisob biriktirilmagan” deb aniq ko‘rsatiladi. Yangi jadvallar haqiqiy ma’lumot kiritilmaguncha bo‘sh.

Merge’dan keyin: `npm ci`, `npm run db:generate`, `npm run db:migrate`, so‘ng ishlab chiqishda `npm run dev`; productionda odatdagi build/restart. `db push` SQL trigger/FK/audit himoyalarining o‘rnini bosmaydi. PDF uchun API bilan birga `apps/api/resources/fonts` ham saqlanadi. Hujjat sanitizatsiyasi amaldagi PDF/rasm utilitalaridan foydalanadi.

Cheklovlar: bir maktab/UZS; yakuniy tasdiq direktor vakolatida, ustma-ust chegirma berilmaydi. Bank orqali pulni avtomatik yuborish, Click/Payme, fiskal chek, imzolangan shartnoma fayli yoki ko‘p valyutali konsolidatsiya qo‘shilgani da’vo qilinmaydi. Kabinetga qarzdorlik eslatmasi tashqi SMS/Telegram emas. Productionga joylash va zaxira nusxasi infratuzilmasi ushbu lokal tekshiruvga kirmaydi.
