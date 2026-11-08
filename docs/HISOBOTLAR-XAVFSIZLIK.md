# Hisobotlar: xavfsizlik va tekshiruv dalillari

## Arxitektura

Yangi kabinet `/api/reports/studio` ostida: katalog, ma’lumot, qayta hisoblash, eksport/vazifalar, saqlangan tanlov/ulashish va xabar preview/send. Avvalgi `/reports/*` manbalari va boshqa kabinet/KPI chaqiruvlari mosligi saqlanadi.

Har endpoint mavjud autentifikatsiya va sessiya nazorati bilan yopiq; yozuvchi amallar POST + CSRF. Hisob `JournalService.transaction` orqali User → Session → School tartibida qayta tekshiriladi. O‘qishlar School share lock, xabar yuborish write lock ishlatadi. Ulashish qabul qiluvchilarining User qulflari tartiblangan. Tranzaksiya byudjeti oshirilmagan.

## Qamrov va maxfiylik

- Direktor — barcha sahifa, buxgalter — moliya. Akademik yordamchi jurnal huquqi bilan, ota-onalar tabi esa tegishli lavozim bilan. Xodimning faol holati va ish davri tekshiriladi.
- Sinf rahbari — o‘z sinflari; o‘qituvchi — o‘z fan/biriktiruvlari va jurnalini to‘ldirish tabi. Kassir — faqat berilgan kassadagi tushum. Qarz, xarajat va ish haqi Moliya sahifasidagi direktor/buxgalter chegarasini ishlatadi.
- Ota-ona/o‘quvchi faqat amaldagi bog‘langan/o‘zining kartasini oladi. Sinf o‘rtachasi anonim hisob; sinfdoshlarning ismi, IDsi, alohida bahosi chiqarilmaydi.
- Katalog, tafsilot, diagramma, taqqoslash, nusxa va eksport bir xil server qamrovi bilan ishlaydi. Begona maktab/sinf/farzand/kassa/imtihon IDsi URL orqali berilganda ham cheklanadi. HTTPdan actor/school/rol qabul qilinmaydi.
- Noma’lum DTO maydoni, xato UUID/sana/bo‘lim-tab birikmasi rad etiladi. SQL qiymatlari parametrli; dinamik raw aliaslar faqat ichki kod konstantasi.
- Telefon ekranda niqoblangan. Eksportda telefon va ota-ona ismlarini niqoblash standart yoqilgan. Ochiq eksport ham vakolatli maydonlargagina. Login, parol/MFA, ichki qaror matnlari va baholash javoblari chiqarilmaydi.
- Pul numeric/Decimal, interfeysda matn/BigInt. Diagrammaning sonli koordinatalari faqat vizual masshtab; aniq pul matni alohida saqlanadi.

## Nusxa, ulashish va fon eksporti

`202611080001_report_studio` migratsiyasi to‘rtta yordamchi jadval yaratadi. Ular amaldagi biznes ma’lumotlarini ko‘chirmaydi/o‘zgartirmaydi. Maktab/foydalanuvchi compound FKlari, owner RLS, sessiya konteksti, scope hash va zarur audit triggerlari bor. Runtime roli arxiv va saqlangan tanlovni yangilay/o‘chira olmaydi. Ulashish faqat bekor qilinishi, eksport esa belgilangan holat maydonlarida yangilanishi mumkin. Manba himoyalari yumshatilmagan.

Yopiq davr nusxasi va fon fayli mavjud kriptografiya yordamchilari bilan shifrlanadi. Shifrlangan mazmun maqsad va yozuv IDsiga bog‘lanadi; nusxa manba xeshi orqali eskirgani aniqlanadi. Birinchi olingan haqiqiy vaqt ko‘rsatiladi, davr yopilgan vaqtdagi tarixiy ko‘rinish deb da’vo qilinmaydi. Qayta hisoblash yangi tahrir + sabab + audit yaratadi.

Saqlangan tanlov biznes raqamlarining ochiq nusxasi emas, filtr ta’rifi. Ulashish alohida autentifikatsiyali xodimga, 1–168 soat; serverda token xeshi, havolada fragment. Qabul qiluvchi o‘z ruxsati bilan qayta hisoblaydi. Huquqsiz qabul qiluvchi, begona token va bekor qilingan havola ochilmaydi. Ulashish tashqi xabar yubormaydi: xodim havolani o‘zi nusxalaydi.

Fon eksportida asl actor/session/securityVersion/qamrov qayta tekshiriladi. Worker faqat tor `SECURITY DEFINER report_pending_jobs()` orqali navbat IDlarini oladi; payload owner RLS ostida. Yuklab olishda huquqlar yana tekshiriladi. Sessiya o‘chsa vazifa cascade bilan yo‘qoladi. Fayl bir soat amal qiladi; foydalanuvchi vazifalar ro‘yxati so‘ralganda muddati tugagan shifrlangan fayllar tozalanadi. Eksport ochiq disk/static katalogga yozilmaydi.

## Eksport va xabarlar

XLSX — explicit text, formulasiz/tashqi bog‘lanishsiz. PDF paketlangan font bilan tuziladi. Sobit xavfsiz nom, private/no-store/nosniff, 12 MiB, 5 000 XLSX yoki 1 000 PDF qator chegarasi. Limit oshganda yashirin kesish yo‘q. Fon vazifasi foydalanuvchiga bir vaqtda bitta, soatiga o‘nta; cheksiz eksport emas.

Fayl faqat audit tranzaksiyasi muvaffaqiyatli tugagach beriladi. Audit hisobotning barcha shaxsiy satrlarini yoki havola tokenini nusxalamaydi: actor, amal, obyekt, bo‘lim/tab, davr/format/niqoblash, qator soni, zarur sabab va holat saqlanadi.

Xabar previewsi yubormaydi. Tasdiqlashda amaldagi vasiylik/rozilik, joriy mas’ul, manba va fingerprint yana tekshiriladi. Davomat existing `AttendanceNotice`/SMS rozilik oqimi, xavf xabari joriy sinf rahbarining mavjud inboxi, qarz xabari `FinanceDeskRead.sendReminder` orqali. So‘rov kaliti va audit fingerprint qayta yuborishni to‘xtatadi. Moliya xabari va audit bitta tranzaksiyada: audit rad etilsa xabar ham rollback bo‘ladi.

## Tekshiruv holati

2026-11-08 ishlari uchun haqiqiy lokal HTTP/PostgreSQL sinovlari `tests/reports.test.ts`ga qo‘shilgan. Ushbu kabinet uchun 12 yangi test o‘tgan:

- 27 tab va eski manbalar mosligi;
- anonim/noto‘g‘ri rol/ortiqcha maydon/noto‘g‘ri tab, boshqa sinf/farzand va kassaga kirishni rad etish;
- yopiq nusxa, tuzatishdan keyingi stale, yangi tahrir va DB immutable himoyasi;
- niqoblangan/ochiq XLSX, PDF, CSRF va audit xatosida faylni bermaslik;
- saqlash, aniq qabul qiluvchiga ulashish, token xeshi va bekor qilish;
- shifrlangan fon eksporti, ro‘yxatni tiklash, begona owner va bekor qilingan eksport huquqi;
- haqiqiy tushum/taqsimlash/chegirma/xarajat/ish haqi/o‘tkazma/kassa qoldig‘ining aniq yarashuvi;
- bolaning shaxsiy kartasi va anonim sinf o‘rtachasining alohida hisoblanishi;
- davomat roziligini qayta tekshirish va parallel qayta so‘rovda bitta bildirishnoma;
- joriy sinf rahbari xabari va biriktiruv bekor bo‘lganda inboxdan yashirish;
- moliya xabarida audit rollback va idempotent qayta urinish.

Reset va migratsiyalar faqat ikkala ulanish URLi oldindan tekshirilgan **localhost `maktabcrm_test`** bazasida bajariladi. Asosiy ilova bazasiga ushbu ishda migratsiya/demo ma’lumot kiritilmagan. API va web typecheck hamda webpack production build o‘tgan. To‘liq `npm test`: **1 146 ta alohida test, 13 ketma-ket bosqich; yakunda skipped yo‘q**. Bosqich ichidagi skipped yozuvlari qolgan izolyatsiyalangan bosqichlarda bajarilgan.

Chromium production interfeysida 27 tab **1366, 1093, 911, 768 va 390 px** kengliklarda — **135 ta tab/ekran tekshiruvi** — o‘tgan: shriftlar, ixcham filtrlar, import tugmasi yo‘qligi, sahifa gorizontal toshmasligi va runtime xatolari yo‘qligi. Bu UI tekshiruvi haqiqiy sun’iy HTTP test javoblarini brauzerga uzatadi; server vakolatlari yuqoridagi haqiqiy HTTP/PostgreSQL testlarida alohida tekshirilgan.

`npm audit --audit-level=high`: **0 zaiflik**. Dependency/lockfile o‘zgarmagan. Commitga kiruvchi 34 fayl credential/private-key va scratch yo‘l naqshlari bilan tekshirilgan; moslik topilmagan. `.env`, test sessiyalari, loglar va ekran rasmlari commitga kiritilmagan.

## Amaliy chegaralar

Mavjud manbada tarixiy sig‘im yoki umuman ochilmagan/o‘chirilgan jadval yozuvi bo‘lmasa tiklanmaydi. Yakuniy attestatsiya bahosi tasdiqlangan manbasiz yaratilmaydi. Yopiq hisobotning ilk nusxasi ilk ochilish vaqtidagi manbadan olinadi. Eski payroll nusxasida xodim turi bo‘lmasa amaldagi profilga tayanadi. Moliya natijasi pul oqimi; fiskal/buxgalteriya foydasi emas.

Production TLS, backup, monitoring va server administratori himoyasi lokal test bilan tasdiqlanmaydi. Chiqarish tartibi va umumiy siyosat [XAVFSIZLIK.md](XAVFSIZLIK.md)da. Qo‘llanma: [HISOBOTLAR.md](HISOBOTLAR.md).
