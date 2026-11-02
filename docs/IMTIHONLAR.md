# Imtihonlar bo‘limi

## Sahifalar va bog‘lanish

`/dashboard/exams` — imtihonlar ro‘yxati va kalendar; `/dashboard/exams/questions` — savollar banki; `/dashboard/exams/results` — natijalar. Imtihon yaratish va savol qo‘shish katta oynada, natijaning batafsil ko‘rinishi ro‘yxatdan ochiladi. Oltita namuna asosidagi ranglar, kartalar, jadvallar, fanlar daraxti va baholash paneli shu bo‘limning CSS moduli bilan berilgan. Bosh sahifa dizayni o‘zgarmaydi. Rasmlardagi sonlar ishlab chiqarish bazasiga yozilmaydi.

Oqim: **Savollar banki → Imtihonlar → Natijalar → Elektron jurnal**.

## Vakolatlar

- Direktor va hozir ishlayotgan O‘IBDO zavuch savollarni tasdiqlaydi, imtihonni nashr etadi va natijani jurnalga o‘tkazadi. Boshqa yordamchi/buxgalter avtomatik vakolat olmaydi.
- O‘qituvchi o‘ziga biriktirilgan fan uchun savol yozadi, o‘z sinf/guruhlarida qoralama yaratadi va tegishli javoblarni baholaydi. Nazoratchilik boshqa sinf natijasini baholash huquqini bermaydi.
- Bank sozlamalarida amaldagi fan biriktiruvidan fan rahbari tanlanadi. U o‘z fanining savollarini tasdiqlaydi. Tasdiqlash qadami o‘chirilsa “Tasdiqlash uchun yuborish” darhol tasdiqlaydi.
- O‘quvchi o‘z urinishini, ota-ona amaldagi bog‘lanish bo‘yicha o‘z farzandining jadvali va ruxsat etilgan natijasini ko‘radi. Bank, javob kaliti, umumiy tahlil va boshqa o‘quvchilarning natijalari berilmaydi.

Barcha yo‘llar serverda maktab, joriy rol, faol xodim/biriktiruv, sessiya va securityVersion bilan tekshiriladi. CSRF, versiya va maktab tranzaksiya qulfi saqlangan. Fayl yuklashdagi xodim vakolati multipart qayta ishlanishidan oldin tekshiriladi.

## Savollar banki

Kod saqlashda avtomatik beriladi (`q00001`…), katta raqamlarda ham kesilmaydi. Yangi savol oynasida kod berilguncha `q•••••` ko‘rinadi; mijoz kod tayinlamaydi. Fan → sinf → mavzu daraxtida sonlar, qidirish va tur/qiyinlik/holat filtrlari bor. «+ Mavzu qo‘shish» fan va sinf uchun savolsiz mavzu yaratadi; bunday mavzu bankda 0 bilan ko‘rinadi, imtihonga savol tanlashda taklif qilinmaydi. Mavzuni yangi savol bilan birga ham kiritish mumkin. Qator ochilganda variantlar, to‘g‘ri javob, tushuntirish, ishlatilgan imtihonlar va to‘g‘ri javob foizi ko‘rinadi. O‘qituvchi statistikasi o‘z qamrovidagi qatnashchilar bilan cheklangan; direktor va amaldagi O‘IBDO‘ maktab statistikasini ko‘radi. Foiz 30 dan past yoki 95 dan yuqori bo‘lsa, qiyinlikni tekshirish belgisi chiqadi.

Bitta javob, ko‘p javob, to‘g‘ri/noto‘g‘ri, son/matnli qisqa javob va qo‘lda baholanadigan ochiq savol qo‘llanadi. Ko‘p javobda tanlovlar to‘plami aniq teng bo‘lishi kerak; qisman ball berilmaydi. Son javoblari vergul/nuqta, boshlang‘ich va oxirgi nollarni bir xil deb oladi. Asboblar paneli qalin/kursiv matn, daraja, indeks, yig‘indi, ildiz, rasm va oddiy jadval kiritadi. Matn va jadval React orqali HTML bajarmasdan ko‘rsatiladi. PNG/JPEG/WebP rasm qayta kodlanib saqlanadi; SVG/HTML bajarilmaydi.

Holatlar: qoralama, tasdiqlash kutilmoqda, tasdiqlangan, arxiv. O‘qituvchi tasdiqlangan savolini o‘zgartirsa qayta tekshirishga tushadi. O‘xshash matnlar haqida ogohlantirish beriladi. Savol jismonan o‘chirilmaydi; alohida yoki belgilangani bilan arxivlanadi. Imtihon nusxasidagi eski matn, javob va ball o‘zgarmaydi.

## Excel import va xususiy eksport

Import faqat `.xlsx`: bankdan Excel shablonini yuklab, undagi ustunlarni saqlang. Word fayli hamda nomi `.xlsx`ga almashtirilgan Word fayli serverda rad etiladi. Fan kodi, sinf, mavzu, tur, savol, A–F variantlar, kalit, qiyinlik, ball va tushuntirish mavjud. Sonli qisqa javob faylda `SHORT_NUMBER`, matnli qisqa javob `SHORT` deb belgilanadi. Faqat `Malumotlar` varag‘i import qilinadi. Bu matnli bank almashinuvi; joylangan rasm yoki murakkab Office formulasi import qilinmaydi. Ruxsat tekshiriladigan mavjud Excel/Word eksporti saqlangan.

Tekshiruvda yashil — yangi, sariq — mavjud/takror, qizil — xato. Xatoli fayl saqlanmaydi; mavjud savollar almashtirilmaydi. Yangi savollar qoralama bo‘ladi. Oldindan ko‘rish foydalanuvchi/sessiyaga bog‘langan, shifrlangan va 15 daqiqa amal qiladi; qayta tasdiq yangi savol yaratmaydi. Importlar 500 qator va 2 MiB bilan cheklangan. ZIP/XML tuzilishi, hajm, CRC, ustunlar va kalit tekshiriladi; makros, tashqi havola, bajariladigan obyekt va Excel formulasi rad etiladi. Parser alohida xotira/vaqt cheklangan workerda ishlaydi, bir paytning o‘zida ikkita importgacha.

## Imtihon yaratish

Bitta oynada besh bo‘lim: asosiy, kimlar uchun, vaqt va shakl, savollar, sozlamalar. Nomi avtomatik taklif qilinadi. Nazorat ishi, chorak imtihoni, yakuniy, mashq va daraja testi tanlanadi. Sinf, sinf guruhi yoki daraja guruhi mavjud fan rejasidan olinadi; o‘quvchilar soni serverda hisoblanadi.

Savollar bankdan mavzu × qiyinlik × soni jadvali bilan tasodifiy olinadi, qo‘lda tanlanadi yoki qog‘oz imtihoni savollarsiz yaratiladi. Savollarsiz shaklning jami bali 100. Boshqa shakllarda har bir savol bali tanlanadi; jurnalga 0–100 foiz yoziladi. Savollar va variantlar har bir urinish uchun barqaror aralashtiriladi. Kechikib kirish chegarasi ham serverda tekshiriladi.

Tekshiruv: ochiq chorak va sana, amaldagi sinf/guruh biriktiruvi, savollar yetarliligi, sinfning shu kundagi boshqa nazorat ishi, o‘quvchi/mas’ul/xona bo‘yicha imtihon va qayta topshirish to‘qnashuvi. Amaldagi dars jadvali (almashtirish/bekor qilish va yopiq kunlar bilan) to‘qnashsa sariq ogohlantirish va kelishuv sababi talab qilinadi. Darslar avtomatik bekor qilinmaydi.

Qoralama tahrirlanadi; nashr etilgach savollar va qatnashchilar nusxasi o‘zgarmaydi. Nashrda o‘quvchi, bildirishnomaga ruxsatli ota-ona va kuzatuvchining **platformadagi Xabarlar** bo‘limiga xabar yoziladi. Bu oqim tashqi SMS yubormaydi.

## Topshirish va natijalar

Onlayn vaqt chegarasi `min(boshlangan vaqt + davomiylik, ruxsat oynasi tugashi)`. Oynani yopish vaqtni to‘xtatmaydi. Javob avtomatik saqlanadi, tarmoq xatosida qayta saqlash mumkin. Vaqt tugagach yangi javob qabul qilinmaydi. Boshqa oynaga o‘tishni qayd etish yoqilsa, sahifa yashirilishi auditga yoziladi va natijada bayroq/son ko‘rinadi; bu qayd avtomatik jazo bermaydi.

Zavuch/direktor baholashni ochganda tugagan faol urinishlar yakunlanadi; yangi onlayn imtihonda boshlamaganlar nol ball qo‘yilmasdan “qatnashmadi” deb ajratiladi. Qog‘oz natijasi katakka kiritiladi. Ochiq javoblar navbatida savol, o‘quvchi javobi va ball tugmalari bor; “Saqlash va keyingi” avvalgi qo‘lda qo‘yilgan ballarni asraydi.

Ro‘yxat va batafsil natijada qatnashish, o‘rtacha, yuqori/past ball, 56 dan o‘tganlar foizi, besh oraliq taqsimot, sinflar taqqoslash va savollar tahlili ko‘rinadi. Umumiy kartalar barcha filtrlangan natijalardan hisoblanadi. Natijalar ro‘yxati Excelga, alohida imtihon PDF/Excelga chiqariladi. Savollar, javob varaqasi va kalit PDF ham mavjud; kalit faqat boshqaruv vakolatiga beriladi.

Natija sozlamasi: darhol, e’londan keyin yoki ko‘rsatilmasin. “Ko‘rsatilmasin” shaxsiy kabinet va shaxsiy eksportga ham tatbiq etiladi. E’lon qilingan eski nusxa tuzatish paytida qayta yozilmaydi.

## Elektron jurnal, tuzatish va qayta topshirish

Baholanmagan ochiq javob yoki tugallanmagan urinish bo‘lsa jurnalga o‘tkazilmaydi. Yangi interfeysdagi o‘tkazish tasdiq, jurnal baholari, e’lon va xabarni bitta tranzaksiyada bajaradi. Xato bo‘lsa barchasi qaytadi. Takroriy so‘rov dublikat baho yaratmaydi. Mos jurnal darsi amaldagi nashr etilgan jadvaldan olinadi; dars/chorak yoki baholash siyosati mos kelmasa amal bajarilmaydi. Chorak va yakuniy imtihon `FINAL / CI` guruhida, standart baholashdagi vazni 25%; nazorat ishi `CONTROL / NI` sifatida tushadi.

O‘z imtihonining yagona tekshiruvchisi bo‘lgan o‘qituvchi 3 kun ichida sabab bilan tuzatish uchun qayta ochishi mumkin. Keyin zavuch/direktor qayta ochadi. Yangi baholash sabab talab qiladi; boshqaruvchi qayta tasdiqlamaguncha jurnalning oldingi bahosi va e’lon nusxasi saqlanadi. Jurnalning yopiq chorak, vaqt va vakolat cheklovlari chetlab o‘tilmaydi. Imtihon bahosi oddiy jurnal muharririda o‘zgartirilmaydi.

Tasdiqlangan sababli yo‘qlik qayta topshirish huquqini avtomatik belgilaydi; sababsiz yo‘qlik zavuch qarori bilan. Alohida topshirish sanasi/vaqtini boshqaruvchi belgilaydi; o‘quvchiga tasodifiy yangi vaqt tayinlanmaydi. Eski urinishlar saqlanadi va BEST/LAST qoidasi ishlaydi. Daraja testi baholangan natijalari mavjud daraja guruhlarining import oldindan ko‘rishiga bevosita uzatiladi; taqsimot ko‘rib chiqilib shu oqimda saqlanadi.

Yakunlangan imtihon arxivlanadi. Bekor qilish alohida sababli amal bo‘lib, jurnal bahosini tarixni o‘chirmasdan VOIDED qiladi; yopiq jurnal buni bloklashi mumkin.

## Migratsiya va chegaralar

`202611010002_exam_studio` mavjud savollarga avtomatik kod beradi, versiyasini oshiradi, faol bo‘lmaganini arxivlaydi va eski javob/variantlarni asraydi. Eski kechiktirilgan auditlar `ALTER TABLE`dan oldin tekshirib yakunlanadi; himoyalar o‘chirilmaydi. Bo‘sh variant faqat `PAPER + NONE + 100 ball` uchun bazada ham ruxsat etiladi. Savol, imtihon, qatnashchi, qaror, bank siyosati/importi va jurnalning audit/o‘zgarmas tarix himoyalari saqlanadi.

`202611010003_exam_bank_topics` savolsiz mavzular uchun jadval qo‘shadi. Fan/sinf/mavzu kaliti yagona; takroriy so‘rov mavjud mavzuni qaytaradi. Yaratish va `EXAM_TOPIC_CREATED` auditi bitta tranzaksiyada bajariladi. App roliga faqat o‘qish/qo‘shish berilgan, auditi yoki vakolatli aktyori bo‘lmagan bevosita qo‘shish baza triggerida rad etiladi. Yangilash `migrate deploy` bilan bajariladi; mavjud savollar o‘chirilmaydi.

Bitta imtihon: 5000 o‘quvchi, 100 qamrov, variantda 100 savol, davomiylik 5–360 daqiqa, 1–5 urinish. Ro‘yxatlar 25 tadan. Bank sahifalanadi; eksport va o‘xshashlik tekshiruvi 5000 savolgacha, mavzular daraxti 10000 mavzugacha, imtihon davri 500 imtihongacha. Imtihon savollari va rasmlari jami 3 MiBgacha. Katta eksportni fan bo‘yicha bo‘lib olish talab qilinadi. Javoblar va kalitlar oddiy log/auditga ko‘chirilmaydi, fayllar autentifikatsiyalangan `private/no-store` javobda beriladi.

Katta ro‘yxat rejalashtirishida mavjud bitta parametrli roster SQL va JSONdan ommaviy insert ishlaydi; 10 soniyalik tranzaksiya cheklovi oshirilmagan. 5000 qatnashchi, 5001 ni rad etish va audit xatosida rollback regressiya sinovlarida qolgan.

## Yakuniy tekshiruv — 2026-11-01

- To‘liq to‘plam: 39 faylda 946 test muvaffaqiyatli o‘tdi. Keyingi kalendar, yakuniy baho va Office mosligi tuzatishlaridan so‘ng imtihon/migratsiya to‘plamining 52 testi ham o‘tdi.
- API va web production build, workspace typecheck, `git diff --check` bajarildi.
- Production web brauzer sinovi sun’iy API ma’lumotlari bilan 1900, 1366 va 390 px da olti ko‘rinish, kalendar/qidiruv, qoralama yaratish, savol saqlash, tasdiqlash sozlamasi, navbatdagi baholash, sinf filtri, o‘qituvchi/ota-ona ko‘rinishi va o‘quvchining besh savol turiga javob berib topshirishini tekshirdi. JavaScript xatosi aniqlanmadi. Haqiqiy API sinovlari alohida mahalliy test bazasida bajarildi; tashqi SMS yuborilmadi.

Yangilashda dev serverni to‘xtatib, `main`ni oling, `npm run db:migrate`, so‘ng `npm run dev` bajaring. `predev` Prisma mijozini yangilaydi va yetishmayotgan migratsiyalarni `migrate deploy` orqali qo‘llaydi. Eski sessiya sahifasini brauzerda yangilang.

## Ro‘yxat va yaratish oynasi rekonstruksiyasi — 2026-11-01

Ro‘yxat va «Imtihon yaratish» oynasi ikki yangi namuna bo‘yicha qayta joylashtirildi. Direktor, amaldagi O‘IBDO‘ va o‘qituvchi bir xil interfeysdan foydalanadi; o‘qituvchi o‘z qamrovida qoralama yaratadi, nashr etish serverdagi boshqaruv vakolatini talab qiladi. Ota-ona va o‘quvchining shaxsiy imtihon ko‘rinishi saqlanadi. Ro‘yxatning kengligi boshqa dashboard sahifalariga ta’sir qilmaydi.

Ro‘yxat va kalendarda `listState` besh holatni ajratadi. `PLANNED` yozuvi boshlanishidan oldin rejalashtirilgan, boshlanishidan tugashigacha davom etayotgan, tugagach baholash kutilayotgan sifatida ko‘rinadi. Ichki `APPROVED` yozuvi e’lon qilinguncha kutilayotgan guruhda qoladi. Bu bazadagi holatni o‘zgartirmaydi, baholash/tasdiqlash/nashr etish himoyalarini chetlab o‘tmaydi. Hisoblagichlar qamrov va asosiy filtrlarga mos, tezkor holat tugmasidan mustaqil. Dastlab sahifadagi 7 yozuv ko‘rsatiladi; «yana» tugmasi shu 25 talik sahifaning qolgan yozuvlarini ochadi.

Yaratish oynasi besh bo‘limda qoladi: asosiy ma’lumotlar, sinf/guruhlar, vaqt va shakl, savollar, sozlamalar. Savol bali avtomatik tanlash jami qatorida tahrirlanadi; alohida ortiqcha jurnal sozlamasi olib tashlandi. Katalogdagi tarkib soni hozirgi faol o‘quvchilarni bildiradi; imtihon sanasidagi aniq tarkib server tekshiruvida qayta hisoblanadi. O‘qituvchining muddati tugagan yoki kelajakdagi biriktiruvi uchun hozirgi tarkib soni berilmaydi. Misoldagi sonlar production kodiga yozilmagan.

Ushbu bosqich tekshiruvlari: imtihon, migratsiya va vaqt chegaralari to‘plamidagi 56 test; keyingi qamrov tekshiruvi tuzatishlaridan so‘ng tegishli 2 holat qayta tekshirildi. API build, web production build (`--webpack`), ikkala workspace typecheck va `git diff --check` o‘tdi. Chromium’da sun’iy API bilan 2304/1900/1366/390 px, uchala xodim roli, shaxsiy kabinet cheklovlari, ro‘yxatni kengaytirish, holat filtri, qoralama va nashr etish tekshirildi. Jurnalning print selektorlari CSS Modules talabiga mos lokal klassga bog‘landi; jurnal/PDF brauzer regressiyasi ham o‘tdi. `npm audit --audit-level=high`: 0 zaiflik.

Mahalliy standart Turbopack build yordamchi port ochishda muhitning `Operation not permitted` chekloviga uchradi; web build Webpack orqali tekshirildi. Bu bosqichda butun regressiya to‘plami qayta ishga tushirilmadi. Mavjud GitHub workflow barcha push va pull_request hodisalarida to‘liq build/typecheck/test/auditni bajarishga sozlangan. GitHub API so‘rovi ushbu muhitda `Forbidden` bilan bloklangani sabab masofadagi CI natijasi tasdiqlanmagan. Ish feature branchda, `main`ga merge foydalanuvchiga qoldiriladi.

## Xato, modal va maydon tuzatishlari — 2026-11-01

Eski baza sxemasida imtihonning `settings` yoki savolning `code` ustuni bo‘lmasa ro‘yxat/bank so‘rovi umumiy HTTP 500 xatosiga tushishi qayta hosil qilindi. Endi ma’lum sxema nomuvofiqligi HTTP 503 va `EXAM_STORAGE_UPGRADE_REQUIRED` kodi bilan, SQL, ORM yoki ulanish tafsilotlarisiz qaytadi. Ruxsat va boshqa server xatolari bu xabarga yashirilmaydi. `npm run dev` oldidan Prisma mijozi hamda yetishmayotgan migratsiyalar yangilanadi; production migratsiyasi alohida qoladi. Qo‘lda yangilash: serverni to‘xtatib `npm run db:migrate`, so‘ng `npm run dev`. `reset` ishlatilmaydi. Mahalliy eski bazada yangi `predev` amalda sinovdan o‘tdi; takroriy deploy yangi migratsiya topmadi.

Modalga aniq `position: fixed`, `inset: 0`, `margin: auto` berildi: Tailwind resetidan qat’i nazar ekran markazida turadi. Son maydonlari tahrir paytida bo‘sh matnni saqlaydi, `05`ni `5`ga keltiradi. Bo‘sh ixtiyoriy savol sonlari payload va hisobda 0 bo‘ladi; majburiy vaqt/ball maydonlarining native tekshiruvi saqlanadi. Savollar tanlanmaganda saqlash API so‘rovisiz tushunarli xabar beradi.

Yaratish oynasi `forExam=true` orqali faqat tasdiqlangan va faol savollarni hamda ularning mavzu/sonlarini oladi. Umumiy bank daraxtining odatiy qamrovi saqlanadi. Bank yuklanishi, xatosi va bo‘shligi alohida ko‘rsatiladi, qayta yuklash tugmasi bor. Ro‘yxatdagi xatoda ham qayta urinish katalog va ro‘yxatni yangilaydi. Asosiy maydonlari yoki savol tanlovi bo‘sh formaga preflight yuborilmaydi va eski tekshiruv indikatori qolib ketmaydi.

Savol va variant tartibi yoqilganda serverdagi urinishga bog‘langan barqaror aralashtirish ishlaydi; ko‘rsatilgan variantlar original javob indeksiga ulanadi. O‘chirilganda original tartib saqlanadi. Boshqa oynaga o‘tish `blur` va `visibilitychange` orqali bitta chiqish davrida bir marta qayd etiladi. Sozlama o‘chiq, urinish tugagan yoki foydalanuvchi egasi bo‘lmasa server qaydni rad etadi. O‘qituvchi uchun avvalgi kichik bayroq o‘rnida `Oyna: N` belgisi ko‘rinadi.

Tekshiruvlar: imtihonlar, sxema xatosining maxfiyligi, migratsiya, vaqt holatlari va startup konfiguratsiyasi bo‘yicha 69 test; API production build, web production build (`--webpack`), ikkala workspace typecheck, `git diff --check`; `npm audit --audit-level=high` — 0 zaiflik. Production brauzerda sun’iy API bilan xato/qayta urinish, bo‘sh bank, 0 savol, sonlarni o‘chirish/yozish, uchala sozlamaning saqlanishi, oynadan chiqish takrorlanmasligi, o‘quvchi javoblari va xodim belgisi tekshirildi. Modal markazi va sig‘ishi 1900/1366/1272/943/390 px da o‘lchandi; JavaScript xatosi aniqlanmadi. Barcha loyiha testlari bu bosqichda qayta bajarilmadi. GitHub CI holati alohida masofaviy tekshiruvni talab qiladi; merge foydalanuvchiga qoldiriladi.

## Savollar banki va savol oynasi — 2026-11-01

Bank va modal yangi ikkita namuna bo‘yicha qayta joylashtirildi: fan daraxti, filtrlar, kod/tur/qiyinlik/ball/ishlatilgan/holat ustunlari, ochiladigan javoblar va statistika, qo‘shimcha maydonlar, o‘xshashlik ogohlantirishi hamda saqlash tugmalari. Tor ekranda jadval ichida gorizontal aylantirish ishlaydi. Fan/sinf daraxtida native `details` bilan React bir marta bosishni ikki marta almashtirib yubormasligi tuzatildi.

Yangi savol «Qoralama» yoki «Tasdiqlash uchun yuborish» bilan saqlanadi. Ikkinchisi odatiy siyosatda REVIEW holatiga o‘tkazadi va savol faol bo‘lmaydi; vakolatli direktor/O‘IBDO‘/fan rahbari tasdiqlagach imtihonda tanlanadi. Bank sozlamasida tasdiqlash talabi o‘chirilgan bo‘lsa, yuborish savolni darhol tasdiqlab faollashtiradi; modal bu farqni tushuntiradi. «Saqlash va yana qo‘shish» to‘g‘ri/noto‘g‘ri turida ikki variantni asraydi.

Tekshiruv: 6 fayldagi 88 test (imtihonlar, migratsiya, XLSX parseri, konfiguratsiya, sxema xatosi, vaqt holatlari) o‘tdi. Yangi holatlar mavzu uchun rol/qamrov, ortiqcha maydonlar, parallel takroriy yaratish va majburiy audit, tasdiqlash/faollik hamda umumiy imtihonda o‘qituvchi statistikasi ajratilishini tekshiradi. API build, web production build (`--webpack`), workspace typecheck, migratsiya deploy, audit zanjiri tekshiruvi, `git diff --check` o‘tdi; npm audit 0 zaiflik qaytardi. Chromium’da sun’iy API bilan 2304/1900/1366/1272/390 px, modal markazi/sig‘ishi, rol ko‘rinishlari, kod payloadga kirmasligi, REVIEW saqlash, takroriy qo‘shish, jadval asbobi, HTML bajarilmasligi, Excel-only picker va yangi bo‘sh mavzu tekshirildi. JavaScript xatosi aniqlanmadi. Butun loyiha regressiyasi qayta bajarilmadi; GitHub API `Forbidden` qaytargani sabab masofaviy CI tasdiqlanmagan. Merge foydalanuvchiga qoldiriladi.

## CI test bazasini tozalash tuzatishi — 2026-11-02

PR #92 dagi direktor testlari yangi `ExamBankTopic` jadvali umumiy fixture tozalash ro‘yxatiga kiritilmagani uchun yiqildi. PostgreSQL `Subject`ga bog‘langan jadval bo‘sh bo‘lsa ham uni ayni `TRUNCATE` ro‘yxatida talab qiladi. Xato alohida mahalliy test bazasida qayta hosil qilindi; jadval aniq ro‘yxatga qo‘shildi. Ilova kodi, migratsiya, audit triggerlari va rol/ruxsat himoyalari o‘zgartirilmadi. `CASCADE` bilan tozalash doirasi kengaytirilmadi.

Tuzatishdan keyin to‘liq `npm test` 13 ketma-ket bosqichda 966 ta alohida testning barchasini muvaffaqiyatli bajardi; yakuniy qamrov tekshiruvida chetda qolgan test yo‘q. Buyruq Prisma generate va API buildni ham bajardi. Ikkala workspace typecheck, `git diff --check` va npm audit (0 zaiflik) o‘tdi. Faqat test fixture/hujjat o‘zgargani uchun web build va brauzer sinovi takrorlanmadi. GitHub Actions logini API orqali olish `Forbidden` bilan bloklandi; masofaviy yangi CI natijasi mahalliy test natijasi bilan tenglashtirilmaydi.

## Bir nechta savol kiritish va Excel’da joylashuv — 2026-11-02

«Savol qo‘shish» oynasida fan/sinf/mavzu bir marta tanlanadi. «+ Yana savol» 50 tagacha savolni bitta to‘plamga yig‘adi; raqamli tugmalar orqali oldingi savolga qaytish va joriy savolni olib tashlash mumkin. Har bir savolning turi, variant/kaliti, qiyinligi, bali, rasmi va tushuntirishi alohida; holat butun to‘plam uchun tanlanadi. «Barchasini saqlash» hammasini yuboradi, «Saqlash va yana qo‘shish» esa muvaffaqiyatli saqlangach yangi to‘plamni boshlaydi. Xatoli savol raqami ko‘rsatiladi va uning maydonlari ochiladi; tarmoq/server xatosida kiritilgan savollar oynada qoladi. Mavjud savolni tahrirlash avvalgidek alohida, versiya bilan bajariladi.

`POST /exam-studio/questions/batch` 1–50 savol, umumiy fan/sinf/mavzu va faqat DRAFT/REVIEW holatini oladi. Savollar va rasmlar jami 3 MiBgacha; kattalashtirilgan JSON chegarasi faqat shu yo‘lga tegishli. Ichki maydon, maktab/egasi/kod/status kiritish, fan ruxsati, sessiya/CSRF va tasdiqlash siyosati serverda tekshiriladi. Rasmlar avvalgi xavfsiz qayta kodlashdan o‘tadi. Har bir savol hamda umumiy audit bitta tranzaksiyada: keyingi savol yoki yakuniy audit xatosida barcha yozuvlar qaytadi. Maktab yozuv qulfi va foydalanuvchiga bog‘langan requestKey bilan parallel/takroriy so‘rov avvalgi natijani qaytaradi; shu kalit bilan boshqa mazmun 409 oladi. Imzolangan yakuniy audit kvitansiyada maktab, mazmunning HMAC izi va savol ID/kod/holati bor; savol matni yoki javob kaliti ko‘chirilmaydi. Qayta yuborishda ham joriy vakolat tekshiriladi. Yangi migratsiya talab qilinmaydi.

Excel importi faqat `.xlsx`. Shablonning Yoriqnoma varag‘ida ayni foydalanuvchiga ruxsatli faol fan kodlari, Namuna varag‘ida ikki mavzu misoli beriladi. Faqat Malumotlar import qilinadi. Har qatorning Fan kodi + Sinf + Mavzu qiymati bankdagi manzilini belgilaydi; bitta faylda turli fan/sinf/mavzular bo‘lishi mumkin. Tekshiruv jadvali fan nomi, sinf, mavzu va «Yangi mavzu» belgisini ko‘rsatadi. Mavjud mavzu registr, Unicode NFKC va ortiqcha bo‘shliqlar bo‘yicha moslanib, saqlangan nom bilan olinadi. Yangi mavzu savol bilan birga daraxtda paydo bo‘ladi. Xatoli qator bo‘lsa butun faylni saqlash bloklanadi; yangi savollar DRAFT va faol emas. Tasdiqlash vaqtida ruxsat va takroriy savol qayta tekshiriladi, mavjud savol almashtirilmaydi.

Yakuniy tekshiruv: to‘liq `npm test` 13 bosqichda 974 ta alohida testning barchasini bajardi, yakuniy qamrovda chetda qolgan test yo‘q. Yangi 8 API holati besh savol turi, umumiy manzil/holat, noto‘g‘ri rol/fan/CSRF/ichki maydonlar, qisman yozuv va audit xatosida rollback, parallel retry, vakolat bekor qilinishi, takroriy matn/xavfli rasm/3 MiB/50 savol chegaralari, Excel manzili va faqat ruxsatli fan kodlarini tekshirdi. API build, web production build (`--webpack`), ikkala workspace typecheck va `git diff --check` o‘tdi; npm audit 0 zaiflik qaytardi. Chromium’da sun’iy API bilan 2304/1900/1366/1272/390 px, barcha besh tur, mustaqil ball/kalit, navigatsiya/o‘chirish, xatoda saqlanib qolish va bir xil retry kaliti, saqlash/yana qo‘shish, alohida tahrir, Excel manzillari va xatoli fayl tugmasi tekshirildi. Yakuniy mobil ko‘rinishda tanlangan savol tugmasi va «+ Yana savol» ko‘rinib turadi; JavaScript xatosi aniqlanmadi. GitHub API cheklovi sabab masofaviy CI holati tasdiqlanmagan, merge foydalanuvchiga qoldiriladi.

## Savol qo‘shish tugmasining joyi — 2026-11-02

«+ Yana savol», raqamli savollar va olib tashlash boshqaruvi savol matnidan yuqoridan javoblar bo‘limining ostiga ko‘chirildi: tanlovli savolda A–D (yoki qo‘shimcha E/F) variantlaridan keyin, qisqa/ochiq savolda tegishli javob maydonidan keyin turadi. Web production build (`--webpack`), web typecheck va `git diff --check` o‘tdi. Chromium’da tugmaning D variantidan pastda ekanligi o‘lchandi; 2304/1900/1366/1272/390 px, savollarni almashtirish/qo‘shish/o‘chirish, maydonlar saqlanishi, xatoli savolga qaytish, retry, tahrirlash, import va xodim/shaxsiy rollar sun’iy API bilan qayta tekshirildi. JavaScript xatosi aniqlanmadi. API yoki saqlash oqimi o‘zgarmagani uchun to‘liq server regressiyasi takrorlanmadi; GitHub API cheklovi sabab masofaviy CI tasdiqlanmagan. Merge foydalanuvchiga qoldiriladi.

## Natijalar ro‘yxati va batafsil natija — 2026-11-02

Ikki yangi namuna asosida natijalar ro‘yxati va batafsil sahifa qayta joylashtirildi. Ro‘yxatda to‘rtta karta, qidirish, Fan/Sinf/Tur/Chorak filtrlari, besh oraliq taqsimot, jurnal holati va 25 talik sahifalash bor. Dastlab joriy ochiq chorak tanlanadi; foydalanuvchi boshqa davr yoki barcha davrlarni tanlashi mumkin. Umumiy kartalar sahifadagi yozuvlardan emas, barcha filtrlangan imtihonlardan hisoblanadi. “Sababsiz” tasdiqlangan va yakunlangan sababli yo‘qliklarning sana hamda dars ordinali qamrovini hisobga oladi.

Batafsil sahifada beshta karta, ball taqsimoti, sinflar taqqoslash, eng qiyin uchta va eng oson ikkita savol, qo‘lda baholash paneli hamda o‘quvchilar jadvali bor. Savol raqami imtihon variantining saqlangan nusxasidan olinadi; turli variantlarda raqami farq qilsa yagona raqam chiqarilmaydi. O‘qituvchi faqat o‘z qatnashchilariga yoki ularning urinishlariga tegishli variantlarni tahlil qiladi. Fan biriktiruvi bekor qilinsa, kuzatuvchi roli natijalar va javoblar/navbatni ko‘rishga yoki ball qo‘yishga huquq bermaydi; umumiy kartalar ham shu ruxsatni tekshiradi. O‘z qoralamasini yaratayotgan o‘qituvchining savol tanlovi qatnashchilar hali yaratilmagan bo‘lsa ham saqlanadi. O‘rtacha ball verguldan keyin bitta raqam bilan beriladi.

Qo‘lda baholash uchun ko‘rib chiqish navbati va hali baholanmagan javoblar soni alohida saqlanadi. “Saqlash va keyingi” keyingi javobga o‘tadi; “Oldingi” avval saqlangan ballni ochadi. `GRADING` holatida joriy yakunlangan urinishdagi ochiq javobni versiya bilan tuzatish mumkin, boshqa savollarning ballari saqlanadi. Yangiroq urinish bo‘lsa eski urinishni tahrirlash rad etiladi. Tasdiqdan keyin qayta ochish va tuzatish sababi talab qilinadi. Audit javob matni va kalitni ko‘chirmasdan avvalgi/yangi ball, holat va versiyani saqlaydi. Baholanmagan javob yoki tugallanmagan urinish jurnalga o‘tkazishni bloklaydi.

O‘quvchilar jadvali dastlab sakkizta yozuvni ko‘rsatadi; qolganini ochish, sinf va holat bo‘yicha filtrlash mumkin. Vaqt tugashi va boshqa oynaga o‘tish qaydlari ko‘rinadi. Sababli yo‘qlik izohida tibbiy hujjat yoki xususiy sabab ko‘rsatilmaydi. Eksportlar va jurnalga o‘tkazish server vakolatlari bilan ishlaydi. Arxivlash, bekor qilish, bahoni qayta ochish va daraja guruhlariga uzatish sarlavhadagi amallar menyusida qolgan. Ota-ona va o‘quvchining shaxsiy imtihon ko‘rinishi o‘zgarmaydi. Ushbu o‘zgarish uchun yangi migratsiya kerak emas.

Production web brauzer sinovi sun’iy API bilan 2304/1900/1366/390 px da ro‘yxat va batafsil ko‘rinishni, filtrlar, sahifalash, eksportlar, sakkizta o‘quvchini kengaytirish, baholash navbati, oldingi ballni yuklash, versiyali tuzatish, sabab maydoni, jurnalni bloklash, uchta xodim roli, shaxsiy kabinet, xato/qayta urinish va bo‘sh natijani tekshirdi. JavaScript xatosi aniqlanmadi. API sinovlari alohida mahalliy test bazasida ishlaydi; production va tashqi SMS ishlatilmaydi.

Tekshiruv: to‘liq `npm test` — 977 test, 13 ketma-ket bosqich, yakunda o‘tkazilmagan test qolmagan. Oxirgi fan ruxsati tuzatishidan so‘ng barcha 71 imtihon testi yana o‘tdi. API build, web production build (`--webpack`), ikkala workspace typecheck va `git diff --check` o‘tdi. `npm audit --audit-level=high`: 0 zaiflik. Masofadagi GitHub API bu muhitda `Forbidden` bilan cheklangan; CI holati tasdiqlanmagan. Ish feature branchda, `main`ga merge foydalanuvchiga qoldiriladi.
