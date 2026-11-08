# Axborotnoma

`Tizim va aloqa → Axborotnoma` ikki sahifadan iborat: **Xabarlar** va **E’lonlar**. `/dashboard/inbox` — foydalanuvchining shaxsiy lentasi. Asosiy API `/api/bulletin` ostida. Ko‘rsatkichlar bazadan hisoblanadi; namunadagi sonlar mahsulotga ko‘chirilmagan.

## Ekranlar

| №   | Ekran                     | Yo‘l / amal                                                  |
| --- | ------------------------- | ------------------------------------------------------------ |
| 1   | Yuborilganlar             | `/dashboard/messages`                                        |
| 2   | Rejalashtirilgan xabarlar | Rejalashtirilgan tabi                                        |
| 3   | Avtomatik                 | 11 hodisa, qoida va kanal sozlamalari                        |
| 4   | Shablonlar                | Toifa, til, tur va matn filtrlari                            |
| 5   | Yetkazilish hisoboti      | Kunlik chiziq, kanallar, xatolar va toifalar                 |
| 6   | Sozlamalar                | Faqat direktor; kanal, tinch soat, limit va SMS narxi        |
| 7   | Yangi xabar               | Auditoriya, kabinet/SMS ko‘rinishi, serverdagi xulosa        |
| 8   | Xabar tafsiloti           | Qabul qiluvchilar, o‘qilganlik, SMS holati va qayta yuborish |
| 9   | Shablon tahriri           | O‘zbek/rus matni va o‘zgarmas tahrirlar tarixi               |
| 10  | Faol e’lonlar             | `/dashboard/announcements`; qadash va banner ko‘rinishi      |
| 11  | Rejalashtirilgan e’lonlar | Boshlanish vaqti bo‘yicha                                    |
| 12  | Qoralama                  | Davom ettirish, tasdiqlash, rad etish va bekor qilish        |
| 13  | Arxiv                     | Muddati tugagan va bekor qilingan yozuvlar                   |
| 14  | Taqvim                    | Oy bo‘yicha haqiqiy tadbirlar; oy almashtirish               |
| 15  | Yangi e’lon               | Matn, auditoriya, muddat, tadbir, qadash, “O‘qidim”, ilova   |
| 16  | E’lon statistikasi        | Ko‘rdi va “O‘qidim” alohida; sinflar, ko‘rmaganlar, eslatma  |
| 17  | Shaxsiy kabinet           | Hammasi / Xabarlar / E’lonlar va shaxsiy sozlamalar          |

Uslub: Inter, ixcham filtr va jadvallar, oq kartalar, och fon, to‘q ko‘k matn va sariq asosiy tugma. Kichik ekran va yon menyu kamaytirgan kenglik ham hisobga olinadi. Dialoglar klaviatura bilan boshqariladi, yuborish davomida takroriy bosish bloklanadi.

## Bir tomonlama aloqa va kanallar

Javob yozish maydoni, tugmasi yoki endpointi yo‘q. Kabinetda sinf rahbariga murojaat qilish tushuntirilgan. Noma’lum `replies` kabi maydonlar serverda rad qilinadi.

Telegram hozir **ulanmagan**: kanal tanlash o‘chiq, ogohlantirish va ulash qadamlari ko‘rsatiladi. Interfeys bot tokenini yig‘maydi va ulanishni taqlid qilmaydi. Kabinet mavjud foydalanuvchi va amaldagi bog‘lanish orqali ishlaydi. SMS mavjud server provayderiga ulangan; provayder sozlanmaganda yuborilmaydi. Segment narxini direktor tasdiqlaydi. Mahalliy SMS segment limiti provayderdagi pul balansi deb ko‘rsatilmaydi.

SMS segmenti Unicode matni uchun 70/67 belgidan hisoblanadi. Oylik segment rezervi va xabar narxining nusxasi tranzaksiyada saqlanadi. `ACCEPTED` — provayder qabul qilgan, `DELIVERED` — yetkazilish tasdiqlangan; ular bir xil emas. Holatni yangilash raqam xeshi va provayder IDsi bilan bog‘lanadi.

## Ruxsat va yuborish

- Direktor: barcha vakolatlar va sozlamalar. Faol zavuch: maktab doirasida yuborish va tasdiqlash. Oddiy yordamchiga yuborish, tasdiqlash va eksport alohida beriladi; aniq yangi vakolat avvalgi umumiy xabar vakolatini almashtiradi.
- O‘qituvchi: hozir biriktirilgan sinf/guruh ota-onalari. Sinf rahbari o‘z sinfi uchun e’lon qoralamasi yaratadi. Buxgalter: faqat moliya toifasi va moliyaviy ruxsatli vasiylar. Kassir qo‘lda xabar yubormaydi.
- Ota-ona/o‘quvchi: faqat o‘z lentasi va sozlamalari. Ruxsatlar ro‘yxat, qidiruv, hisoblagich, diagramma, fayl va eksportdan oldin tekshiriladi.

Oldindan ko‘rish hech narsa yubormaydi. Xulosa haqiqiy qabul qiluvchi, telefonsizlar, segment, narx, surilgan va o‘chirilgan tanlovlarni ko‘rsatadi. HMAC xulosasi mazmun, auditoriya, manba va sozlamaga bog‘langan. Ular o‘zgarsa qayta ko‘rish talab qilinadi. Yuborish va qaror kalitlari takroriy so‘rovda dublikat yaratmaydi.

Standartlar: 50 dan ortiq qabul qiluvchiga qo‘lda yuborish tasdiq talab qiladi; oddiy xabarlar uchun 21:00–07:00 tinch soati, kuniga 3 ta limit va 1 soat takror bloki. Vaqt **Asia/Tashkent** bo‘yicha. Shoshilinch va majburiy xabarlar istisno. Sozlamalar direktorga versiya va sabab bilan beriladi. Eski umumiy aloqa APIlari ham yangi vakolat, tasdiq, tinch soat, sozlama va takror/kunlik limit chegaralarini chetlab o‘tolmaydi.

Bir vasiyning ruxsatli farzandlari bitta shaxsiy matnga birlashadi. Telefon faqat asosiy bazadagi raqamdan olinadi. Turli odamlar bitta raqamga da’vo qilsa SMS yuborilmaydi. Har bir farzandga huquq yuborish va o‘qishda qayta tekshiriladi; bitta bog‘lanish bekor qilinsa birlashtirilgan matn boshqa farzand orqali ochilmaydi. Ketgan o‘quvchilar chiqariladi.

Yuborilgan xabar matni o‘zgarmaydi va o‘chirilmaydi. Kelajakdagi yuborilmagan xabar yangi nusxa orqali tahrirlanadi. Faol e’lon tahriri qoralamaga o‘tib qayta tasdiqlanadi; oldingi nusxa tarixda qoladi. Arxiv holati sanadan hisoblanadi. Ko‘rish, o‘qish va “O‘qidim” uchta alohida qayd; “barchasini o‘qilgan” qilish muhim e’lonlarni tasdiqlamaydi.

Faqat aniq `FAILED` yoki urinilmagan `SKIPPED` SMS joriy raqam, ruxsat, sozlama, xulosa va rezerv tekshirilgach yangi yuborish nusxasini oladi. `SENDING`, `UNKNOWN` va `ACCEPTED` qayta yuborilmaydi. Ko‘rmaganlarga eslatma qayta tekshirilgan auditoriyadan yaratiladi; katta auditoriya tasdiqqa tushadi.

## Avtomatik hodisalar va integratsiya

Davomat, 55% dan past baho, yopilgan chorak natijasi, jarima/rag‘bat, e’tiroz natijasi, intizom chegarasi, to‘lovga 3 kun qolishi, 7/30/60 kunlik qarz, to‘lov kvitansiyasi, jadval/zamena hamda tug‘ilgan kun ishlatiladi. Ertangi imtihon eslatmasi jadval hodisasi ichida. Hodisalar haqiqiy domen yozuvlaridan, doirasi cheklangan fon vazifasi orqali olinadi; o‘zgarmas manba kaliti takrorni to‘xtatadi.

Oldingi ishlayotgan hodisalar dastlab o‘z oqimida qoladi. Direktor qoidani sozlaganda shu vaqtdan keyingi hodisalar yangi navbatga o‘tadi; eski kabinet/SMS oqimi ikkinchi nusxa yubormaydi. Yangi hodisalar direktor yoqmaguncha o‘chiq. SMS provayderi/narxi/segment rezervi yetishmasa avtomatik hodisaning kabinet nusxasi saqlanadi va sabab qayd qilinadi. HR Telegram xizmati bundan alohida.

Davomatdagi individual havola va moliyadagi eslatma Axborotnomada auditoriyani serverda qayta tekshiradi. Oldingi moliyaviy eslatma APIlari ham yangi o‘zgarmas yozuvlar yaratadi, umumiy vasiyni birlashtiradi va katta auditoriya tasdig‘ini tekshiradi. Eski xabar/davomat/zamena tarixi qayta yozilmasdan ro‘yxat va tafsilotda ko‘rsatiladi.

## Fayl, eksport va saqlash

Ilova faqat haqiqiy PDF, PNG, JPEG yoki WebP, 2 MB gacha; mavjud hujjat sanitayzeri orqali xavfsiz PDF/PNGga o‘tadi. Yopiq shifrlangan maydonda saqlanadi; ommaviy URL yo‘q. Yuklab olish qayta vakolat tekshiradi va `private, no-store`, `nosniff`, `attachment` bilan qaytadi. Bir soatda bir foydalanuvchiga 20 ta yuklash chegarasi bor.

Bir soat ichida hech bir yozuvga ulanmagan yuklamaning shifrlangan mazmuni fon vazifasida o‘chiriladi; metadata va audit qoladi. Xabar, e’lon, ilova bog‘lanishi, nusxalar va audit tarixi avtomatik yo‘q qilinmaydi. XLSX/PDF eksporti faqat vakolatdagi filtrni oladi; telefon eksport qilinmaydi, XLSX kataklari matn bo‘lib, formula yoki tashqi bog‘lanish yaratmaydi. XLSX 5 000, PDF 500 qatorgacha.

## O‘rnatish va tekshiruv

`202611080003_bulletin_session_utc` tuzatishi `bulletin_context_valid` ichidagi sessiya muddatlarini aniq UTC bilan solishtiradi. Avval `Asia/Tashkent` kabi ulanish vaqt zonasida amaldagi sessiya rad etilib, dastlabki shablon yaratish `BLT-INITIALIZE-INTERNAL-42501` bilan to‘xtashi mumkin edi. UTCdan g‘arbdagi vaqt zonasida esa eski solishtirish eskirgan sessiyani uzaytirishi mumkin edi. Yangi migratsiya ikkala holatni tuzatadi; bazaning vaqt zonasi, jadvallar, ma’lumot, mavjud ruxsat va audit/RLS himoyalari o‘zgartirilmaydi. Yangilanishni `npm run db:migrate` bilan qo‘llash kerak.

Pull yangilanishidan keyin ishlayotgan jarayonni to‘xtatib, loyiha ildizida `npm ci`, `npm run db:generate`, `npm run db:migrate` bajariladi va dastur qayta ishga tushiriladi. `npx prisma migrate status --config prisma.config.ts` migratsiya holatini tekshiradi; uning muvaffaqiyati barcha runtime so‘rovlar muvaffaqiyatli ekanini anglatmaydi.

Dastlabki katalog so‘rovi xatosida sahifa cheksiz yuklanish o‘rniga xato va “Qayta urinish” tugmasini ko‘rsatadi. `BLT-<bosqich>-<tur>[-<SQLSTATE>]` kodi sessiya, shablon yaratish, tanlov, o‘qish yoki commit bosqichini ajratadi. Javobga faqat oldindan belgilangan kodlar chiqadi; SQL, xato matni, ulanish manzili, shaxsiy ma’lumot va metadata chiqarilmaydi. Migratsiya joyida bo‘lsa, tekshiruv uchun shu kod yetarli; `.env`, cookie yoki to‘liq baza logi yuborilmaydi.

`202611080002_bulletin_studio` migratsiyasi yangi workflow, qoida, shablon, shaxsiy sozlama, fayl va hodisa jadvallarini, qo‘shma maktab FKlarini, sessiyaga bog‘langan RLS, o‘zgarmas nusxa va shu tranzaksiyadagi majburiy audit himoyalarini qo‘shadi. Release uchun mavjud migratsiya tartibida `npm run db:generate` va `npm run db:migrate` bajariladi. Migratsiya ushbu ish davomida faqat alohida localhost sinov bazasida tekshirildi.

Sinovlar: `tests/bulletin.test.ts` — autentifikatsiya, rol/sinf/farzand doirasi, ortiqcha maydon, tasdiq, vaqt, sozlama, qayta yuborish, provayder holati, eski API, xususiy fayl/eksport, shablon chegarasi, audit rollback va haqiqiy hodisa. Haqiqiy SMS o‘rniga sinov provayderi ishlatiladi. Brauzer tekshiruvi sun’iy ma’lumotli alohida sinov bazasi bilan ishlaydi; haqiqiy maktab ma’lumoti yoki tashqi xabar ishlatilmaydi.

Transport, server kalitlari, zaxira va infratuzilma himoyalari mavjud xavfsizlik siyosati bo‘yicha yuritiladi. Ushbu kod sinovlari production infratuzilmasi tekshirilganini yoki mutlaq himoyani anglatmaydi.
