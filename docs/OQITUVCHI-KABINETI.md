# O‘qituvchi kabineti

O‘qituvchining barcha sahifalari yagona vertikal menyu bilan ochiladi. To‘q ko‘k yon panel, to‘q sariq faol band, ostki menyular va pastdagi haqiqiy foydalanuvchi va rol kartasi ishlatiladi. Moliya, kadrlar, qabulxona va huquqlar bandlari yo‘q. Boshqa rollarning mavjud kabinetlari alohida qoladi.

## Ixcham ko‘rinish

Asosiy matn 12 px, sarlavha 20–22 px, jadval va filtrlar odatda 10–12 px. Boshqaruvlar 28–34 px, karta ichki masofasi 12–16 px. Yon menyu 208 px; torroq kompyuterda 190 px. Telefonda menyu ochilib/yopiladi, keng jadvallar o‘z konteynerida aylanadi. Telefon kiritish maydonlari kattalashtirishni oldini olish uchun 16 px bo‘lishi mumkin. Uslublar o‘qituvchi kabineti bilan cheklangan. 2026-11-15 dagi yangi talab bo‘yicha menyu navigatsiyasi o‘z konteynerida aylanadi: `100dvh` panel, qimirlamaydigan brend/footer, `overscroll-behavior: contain`; skroll chizig‘i Firefox/Chromium/WebKit uchun yashiriladi. Menyu chegarasida asosiy sahifa aylanib ketmaydi; telefonda ochiq menyu fon sahifasini bloklaydi. Asosiy menyu bandlari 41 px, ostki bandlar 36 px balandlikda, direktor menyusi uslubida ko‘rsatiladi. Maktab nomi, shiori, logosi, menyu/faol band/tugma/logo fon ranglari bazadagi umumiy brendingdan olinadi. Pastki kartada faqat ism-familiya va rol bor. Dars jadvali, Hisobotlar, Axborotnoma va Profil va xavfsizlik ostki menyulari har sahifa ochilganda dastlab ochiq. Yuqori panel 70 px (telefonda 62 px): maktab nomi, faqat o‘z xabarnomalari hisoblagichi, sessiya belgisi va o‘z profiliga havola. Vertikal menyu kengligi avvalgidek 208/190 px, mobil menyu 225 px.

| Bo‘lim | Manzil | Ishlashi |
| --- | --- | --- |
| Bosh sahifa | `/dashboard` | Bugungi darslar, davomat/jurnal holati, vazifalar, e’lon va haqiqiy diagrammalar |
| Mening jadvalim | `/dashboard/schedule` | Hafta, bugun, ro‘yxat; faqat nashr etilgan shaxsiy jadval; chop etish/PDF |
| Zamena | `/dashboard/schedule/substitutions` | Tayinlangan darsga javob, o‘z so‘rovlari, tarix, dars almashtirish so‘rovi |
| Elektron jurnal | `/dashboard/journal` | Jurnal, mavzular va uy vazifasi, choraklik baholar |
| Davomat | `/dashboard/attendance` | O‘z darslari, tez rag‘bat/jarima, jonli xulosa, tarix |
| Imtihonlar | `/dashboard/exams` | Ro‘yxat, ball kiritish, fan/imtihon bo‘yicha tahlil |
| Sinflar va guruhlarim | `/dashboard/groups/list` | Butun sinf va guruhlar, to‘liq ro‘yxat, cheklangan o‘quvchi kartasi, daraja tavsiyasi |
| Jarima va rag‘bat | `/dashboard/points` | Mavjud mezon, yozuv va vakolatli ball berish oqimlari |
| Hisobotlar | `/dashboard/reports/grades`, `/attendance`, `/lessons` | Amaldagi o‘z fani/guruhi va sinf rahbarligi qamrovi bilan |
| Axborotnoma | `/dashboard/messages`, `/inbox`, `/announcements` | Xabarlar, kelgan xabarlar va e’lonlar; mavjud yuborish ruxsati/limitlari bilan |
| Mening KPI | `/dashboard/kpi/results` | Faqat shaxsiy e’lon qilingan natijalar va avtomatik ko‘rsatkichlar |
| Profil va xavfsizlik | `/dashboard/profile` | O‘z ma’lumotlari, o‘z sessiyalari va o‘z faoliyati |

Bosh sahifa namunaviy raqam ishlatmaydi. Guruh natijalari jurnalning server hisobidan olinadi. Jurnal vazifasi mavzu va baholanadigan o‘quvchilar bo‘yicha aniqlanadi; ochilmagan rejalashtirilgan dars ham hisobga olinadi. Bo‘sh va xato holatlar alohida ko‘rsatiladi.

## Jurnal, mavzu va davomat

O‘qituvchi jurnalida tanlangan oydagi haqiqiy dars sanalari ko‘rsatiladi. Ismdan keyingi 80 px ustunda tanlangan dars davomati bor: K — keldi, A — kelmadi. Har bosish serverga alohida saqlanadi, butun sinfni yashirin belgilamaydi; keyingi dars boshlanganda avtomatik tanlov o‘sha darsga o‘tadi. Davomat darsini sanasi/raqami bilan qo‘lda ham tanlash mumkin. Tasdiqlangan sababli yo‘qlik, yopilgan davr, tuzatish muddati, sabab va versiya nazorati saqlanadi. Sana ustuni **34 px**, barcha ruxsatli o‘quvchilar darhol ko‘rinadi. Bir bosishda katakka ball yoziladi. Enter, Tab va to‘rtta strelka bilan yurish hamda avtomatik saqlash saqlangan. Oddiy ochiq muddatdagi raqamli baho uchun modal/izoh talab qilinmaydi. Yopiq chorak, muddat, A/S, muallif va versiya tekshiruvlari serverda qoladi.

Mavzu/uy vazifasining alohida kichik oynasi baholar yoki davomatni yubormaydi. Mavjud ichki qayd o‘zgartirilmasdan saqlanadi. Zarur tuzatish sababi va dars versiyasi mavjud API bilan tekshiriladi. Xatoda foydalanuvchi yozgan matn yo‘qolmaydi.

Jurnaldagi “O‘rtacha” — joriy kunlik baholar o‘rtachasi. Direktorning “Joriy” ustuni ham shu qiymatni ko‘rsatadi; nazorat yoki imtihon hali bo‘lmasa ham ko‘rinadi. Chorak formulasida yetishmagan guruhlar o‘rniga baho o‘ylab topilmaydi. Chorak va yillik baholar mavjud server kalkulyatoridan olinadi, qo‘lda yakuniy ball o‘zgartirilmaydi. Barcha sahifalar to‘liq yig‘ilgach jadval e’lon qilinadi. Excel eksporti yana qamrovni tekshiradi va audit yozadi; amaldagi eksport sababi/tasdiq siyosati qo‘llanadi.

Davomat sahifasi joriy kunda dars boshlanishiga qarab avtomatik navbatdagi o‘z darsini tanlaydi. Qo‘lda tanlangan dars saqlanadi; “Joriy dars” avtomatik holatni qaytaradi. Saqlanmagan o‘zgarishlar paytida avtomatik almashish to‘xtaydi. Har yangi dars davomati belgilanmagan holatda boshlanadi (amaldagi rasmiy sababli yo‘qlik bundan mustasno). “Hammasi keldi” — aniq foydalanuvchi amali. Yakunlashdan oldin barcha o‘quvchilar belgilanishi kerak; o‘tgan kun sababi yetishmasa tugma orqali aniq xabar va sabab maydoniga fokus beriladi. Davomatning holatlari to‘liq yozilgan; holat almashganda qator balandligi o‘zgarmaydi, izoh alohida oynada ochiladi. Rag‘bat/jarima alohida ustunda, xulosa diagrammasi joriy tanlov bilan yangilanadi. Saqlash, avvalgi kun sababi, kechikish daqiqasi, rasmiy sababli yo‘qlik, muddat va xabarnoma qoidalari qayta ishlatiladi. Sinf rahbarining sababli yo‘qlik arizalari tarix bo‘limidan ochiladi.

## Zamena javobi

Yangi migratsiya: `202611140001_teacher_substitution_reply`.

- Oldingi tasdiqlangan zamenalar `ACCEPTED` bo‘lib qoladi.
- Yangi qo‘lda tasdiqlash interfeysi `teacherAcceptance: true` yuboradi. API eski mijozlar uchun avvalgi holatni saqlaydi.
- Rozilik so‘ralgan tayinlash `PENDING`: u qabul qilinmaguncha jadval, jurnal va davomat vakolati bermaydi.
- Faqat tayinlangan faol o‘qituvchi, dars boshlanishidan oldin, joriy versiya bilan javob beradi. Qabul qilishda bo‘sh vaqt va biriktirish qayta tekshiriladi.
- Rad etish sabab talab qiladi va yozuvni `CANCELLED / DECLINED` qiladi. Zavuchga qayta tayinlash uchun ichki xabar yoziladi. Takroriy yoki eskirgan javob rad etiladi.
- Javob, audit va ichki xabarlar bitta tranzaksiyada. O‘qituvchi javobi rahbarning SMS vakolatini meros olmaydi. Avtomatik yakunlovchi faqat qabul qilingan darslarni yakunlaydi.
- Baza himoyasida faqat ushbu tor javob o‘tishi qo‘shilgan; tasdiqlangan jadvalning boshqa maydonlari va audit o‘zgarmasligi saqlangan.

Almashtirish so‘rovi o‘qituvchining o‘z shaxsi/darsidan yaratiladi. O‘qituvchi nomi bo‘yicha ixtiyoriy tavsiya tayinlash hisoblanmaydi; haqiqiy bo‘sh vaqtni zavuch tekshiradi.

## Daraja tavsiyasi va profil

Daraja tavsiyasi faqat amaldagi o‘z daraja guruhi va shu guruhdagi amaldagi o‘quvchi uchun yuqori darajaga beriladi. U alohida yozuv, audit va direktor/zavuchga ichki xabar yaratadi; a’zolik yoki darajani o‘zgartirmaydi. So‘rov kaliti bir tavsiyani takror yaratmaydi. Jadvalga ilova foydalanuvchisining tahrir/o‘chirish huquqi berilmagan; majburiy audit baza triggerida ham tekshiriladi.

Cheklangan o‘quvchi kartasi allaqachon ruxsatli jurnal ma’lumotidan tuziladi. Ota-ona kontaktlari, moliya va hujjatlar qo‘shilmaydi. Profil API’si faqat faol o‘qituvchining o‘z ruxsatli maydonlarini qaytaradi. Sessiya API’si token/xesh bermaydi, faqat o‘z sessiyalarini ko‘rsatadi; boshqa foydalanuvchining yoki joriy sessiyaning yopilishi rad etiladi. Sessiya yopilishi va audit atomar.

## Imtihonlar

Ball kiritish maydoni markaziy huquqlar sozlamasidagi `exams.update` ruxsatiga ham bog‘langan. Faqat ko‘rish ruxsati bo‘lsa, maydon o‘rniga direktor tahrirlash ruxsatini berishi kerakligi tushuntiriladi; sahifa mavjud huquq sozlamalarini kengaytirmaydi. Qog‘ozdagi imtihon bali amaldagi variantning maksimal bali bilan tekshiriladi va mavjud API’da saqlanadi. Kompyuter testining avtomatik natijasi faqat ko‘rsatiladi; yozma javob navbati bo‘lsa, tekshirish amali ochiladi. Tasdiqlangan natijani tuzatish va e’lon qilishning avvalgi rahbar vakolatlari saqlangan. Tahlilda tanlangan fan/imtihonning taqsimoti va shu fanning guruhlari taqqoslanadi.

## Tekshiruv

To‘liq lokal `npm test`: **1216 ta alohida test, 13 navbatli bosqich, yakunda qolib ketgan test yo‘q**. API build, web TypeScript, production build va paket xavfsizligi tekshiruvi o‘tgan; `npm audit --audit-level=high`: 0 zaiflik. Yangi sinovlar o‘z profil/sessiya qamrovi, boshqa rol, soxta ID/maydon, zamena javobi, eski versiya, majburiy audit rollbacki, daraja tavsiyasi/a’zolik o‘zgarmasligi va chorak eksportini qamraydi.

Boshlang‘ich kabinet qabulida production build brauzerda 16 ta manzil va 1366, 1093, 911, 768, 390 px kengliklarda tekshirildi; sahifa tashqi tomonga chiqmagan, telefon menyusi ochilib/yopilgan. Haqiqiy API orqali inline baho saqlash, Enter/strelka, 17 o‘quvchili ro‘yxat, mavzu/uy vazifasi, sabab va qayta tasdiqli Excel yuklash, cheklangan karta, davomat saqlash/tarix, qog‘oz imtihoni bali, avtomatik natijaning faqat ko‘rilishi, shaxsiy sessiyani yopish va zamena so‘rovi tekshirildi. Imtihonning faqat ko‘rish ruxsatida ball maydoni ochilmasligi ham tekshirildi.

Brauzer sinovlari alohida sun’iy bazada bajariladi. Production bazaga namuna yozilmaydi. Yakuniy ekran/amallar dalillari PR tavsifida keltiriladi; lokal natijalar GitHub Actions ishga tushganini anglatmaydi.

2026-11-15 tuzatishlari: davomatning 21 ta integratsiya testi, kunlik o‘rtacha/to‘liq ro‘yxat/vaqt chegaralarining 19 ta testi va to‘liq 1216 ta test o‘tdi. Sun’iy bazada haqiqiy API bilan brending, jurnalning bitta o‘quvchi davomati, boshqa 16 o‘quvchining bo‘sh qolishi, direktor/o‘qituvchi kunlik o‘rtachasi, holat tanlashda o‘zgarmas qator, bugungi/o‘tgan kundagi yakunlash va sabab validatsiyasi tekshirildi. Asosiy 4 sahifa 390/768/1093/1366 px kengliklarda, menyu/footer 600 px ekran balandligida tekshirildi. Boshqariladigan brauzer soati bilan navbatdagi darsga avtomatik o‘tish va qo‘lda tanlashni saqlash ham tasdiqlandi. Yangi migratsiya yo‘q.

“Sababli” holati faqat tasdiqlangan sababli yo‘qlik arizasi tanlangan sana va darsni qoplasa qo‘llanadi. Davomat tahrirlash uchun ochiq bo‘lishi ham kerak. Tasdiq bo‘lmasa tugma o‘chiq va tushuntiruvchi sarlavhaga ega. Tasdiqlangan ariza S holatini avtomatik beradi; oddiy fan o‘qituvchisi tugma orqali ariza yoki tasdiq yaratmaydi. O‘z sinfining rahbari 1–3 kunlik arizani tasdiqlay oladi; uzoq muddat vakolatli O‘IBDO‘ yoki direktorni talab qiladi. Kasallik 3 kundan oshsa hujjat talab qilinadi. Sinf rahbari arizalarni Davomat → Tarix → Sababli yo‘qlik arizalari orqali ochadi.

2026-11-15 menyu tuzatishlari: to‘liq `npm test` 13 ketma-ket bosqichda 1216 ta alohida test bilan o‘tdi, yakunda o‘tkazib yuborilgan test qolmadi. Web TypeScript va production build o‘tdi; `npm audit --audit-level=high` 0 zaiflik topdi. Production build Chromium’da sun’iy API javoblari bilan Profil, Jurnal va Kelgan xabarlar sahifalarida, har biri 1366/1093/768/390 px kenglikda tekshirildi (12 holat). Menyu kengligi, 41/36 px bandlar, dastlab ochiq uch guruh, 70/62 px yuqori panel, aylantirishda panelning tepada qolishi, shaxsiy xabar/profil havolalari, mobil Escape/fokus, tashqi gorizontal aylanish va runtime xatolari yo‘qligi tasdiqlandi. Ushbu brauzer tekshiruvi haqiqiy API integratsiyasi sifatida hisoblanmaydi. Yangi migratsiya yoki dependency yo‘q.


## Qolgan sahifalar dizayni (2026-11-15)

- Sinflar va guruhlarim: ikki ustunli guruh kartalari, O‘quvchilar va Daraja guruhi tablari, to‘liq ruxsatli ro‘yxat, izlash, rangli o‘rtacha/progress, cheklangan o‘quvchi kartasi va yuqoriga tavsiya. Karta faqat tanlangan fan/guruh baholari, tanlangan fan/guruhning rasmiy davomat hisobotidan olingan foizi, oylik ball dinamikasi va o‘qituvchiga ko‘rinadigan intizom balansini ko‘rsatadi. Oylik grafik qo‘yilgan ballar arifmetik o‘rtachasi; karta/ro‘yxatdagi qiymat jurnaldagi kundalik baholar o‘rtachasiga mos. Yakuniy chorak natijasi jurnalda alohida qoladi. Davomat qo‘lda qayta hisoblanmaydi: kelajak, bekor qilingan dars, yakunlanmagan varaq va maktab topshirig‘idagi sababli yo‘qlikni hisoblash hisobotning mavjud qoidalarida qoladi. Excel shu ruxsatli o‘quvchilarning davomat ro‘yxatini eksport qiladi. Mavjud API bermaydigan kirish testi, sig‘im yoki rahbar ma’lumoti o‘ylab topilmaydi.
- Jarima va rag‘bat: Mening yozuvlarim / Mezonlar, to‘rtta xulosa kartasi, chorak/sinf/tur/qidiruv, katalogdagi cheklangan mezonlar qulfi va ixcham berish oynasi. `own=true` filtri server aniqlagan aktyor bilan ro‘yxat, jami, balans va eksportni toraytiradi; mijoz aktyor IDsi yubora olmaydi. Avvalgi rol/sinf/dars, og‘irlik, dalil, tasdiq, audit va idempotentlik qoidalari saqlanadi. Fan o‘qituvchisining ixcham formasida o‘z darsini tanlash majburiy; sinf rahbarining mavjud darsdan tashqari vakolati saqlanadi.
- Hisobotlar: o‘qituvchiga mos O‘zlashtirish, Davomat va Darslar va jurnal sahifalari. Chorak/guruh filtrlari, to‘rtta metrika, diagrammalar va tegishli tab jadvallari mavjud. Ma’lumot va Excel/PDF eksporti mavjud `/reports/studio` orqali qayta vakolat tekshiradi. Kabinet `teachingOnly=true` bilan o‘qituvchining server aniqlagan staff IDsiga bog‘langan darslarni so‘raydi; sinf rahbarligi doirasi yashirincha qo‘shilmaydi. Oddiy fan o‘qituvchisining Davomat hisoboti ham shu tor doirada ochiladi. Bayroq hech kimga ota-ona kontaktlari, begona dars, moliya yoki xodimlarni ko‘rish vakolati bermaydi; eksport/fon vazifasi va arxiv so‘rovida saqlanadi. Ball taqsimoti ma’lumoti yetarli fan-o‘quvchi yozuvlaridan hisoblanadi; yetishmagan natija nolga aylantirilmaydi.
- Axborotnoma: Yuborilganlar/Shablonlar va ixcham Yangi xabar; qabul qiluvchilar faqat o‘z guruhlari ota-onalari. Preview → qoralamani saqlash → ready → submit tartibi, fingerprint, serverdagi limit, tasdiq va qamrov tekshiruvlari saqlanadi. Ko‘rsatilgan kunlik limit har bir qabul qiluvchiga tegishli; o‘qituvchi uchun mavjud bo‘lmagan “bugun 2/3” hisoblagichi yaratilmaydi. E’lonlar shaxsiy `/bulletin/inbox?tab=announcements` lentasidan olinadi; tahrirlash/arxivlash/statistika vakolati berilmaydi. O‘qidim, xususiy ilova va e’lon qilingan sana bo‘yicha taqvim ishlatiladi; taqvim ayni sahifadagi e’lonlarni ko‘rsatadi.
- Mening KPI: shaxsiy `/kpi/studio/mine`, o‘z e’lon qilingan natijasining doira diagrammasi, mezon guruhlari, chorak dinamikasi, tafsilot, PDF va mavjud e’tiroz oqimi. Jonli avtomatik qiymatlar yakuniy umumiy ball sifatida ko‘rsatilmaydi, e’lon qilinmagan qo‘lda baholar olinmaydi.
- Profil: Shaxsiy ma’lumotlar / Sessiyalarim / Mening faoliyatim ostki menyulari; foydalanuvchi tanloviga ko‘ra takroriy ichki tablar olib tashlangan; o‘qish uchun maydonlar, haqiqiy shaxsiy grantlar, niqoblangan IP, sessiya boshlanishi/faolligi va o‘zgarmas shaxsiy faoliyat. Boshqa qurilmalardan chiqish barcha o‘z sahifalarini yig‘ib, faqat o‘zining joriy bo‘lmagan sessiyalarini mavjud versiya nazorati bilan tugatadi. Joriy sessiya ochiq qoladi. SMS/PIN yoki kirish shahri haqidagi mavjud bo‘lmagan ma’lumot ko‘rsatilmaydi.

Yangi bo‘limlarda sarlavha 22 px, matn 12 px, jadval/filtr/tugma 10–11 px, boshqaruv 30 px, karta ichki masofasi 13–16 px. Mobil maydonlar 16 px. Menyu kengligi 208/190/225 px saqlangan. Yangi migratsiya yoki dependency yo‘q.


Qolgan sahifalar yakuniy tekshiruvi: `npm test` 13 ketma-ket bosqichda **1218 ta alohida test** bilan o‘tdi; yakunda o‘tkazib yuborilgan test qolmadi. Yangi haqiqiy API/mahalliy DB sinovlari intizomdagi `own` filtri (ro‘yxat/jami/balans/Excel, aktyorni almashtirishga urinish) va hisobotdagi `teachingOnly` doirasi (oddiy fan o‘qituvchisi, sinf rahbarligidan mustaqillik, begona sinf/o‘qituvchi, ota-ona, yopiq bo‘lim, Excel)ni tekshirdi. Web production build va uning TypeScript tekshiruvi o‘tdi; `npm audit --audit-level=high` 0 zaiflik topdi.

Production build Chromium’da sun’iy API javoblari bilan 11 ta manzil × 4 kenglik (1366/1093/768/390 px), jami **44 ta sahifa/o‘lcham holati**da tekshirildi. Qo‘shimcha amallar: menyuning chegarada ham sahifaga o‘tmay aylanishi; o‘zgarmagan kenglik/footer; barcha 17 o‘quvchi; uchta guruh tabi va cheklangan karta; rasmiy hisobot foizini ishlatish; darajaga tavsiya; rag‘bat berish; xabar preview/saqlash/ready/submit va ko‘p qatorli matndan sarlavha; o‘z sessiyasini tugatish; e’lon taqvimi/O‘qidim; 390 px modal kengligi va 16 px maydon; mobil Escape/fokus va desktopga kengayganda fon blokini yechish; 403 da eski hisobot ko‘rinmasligi/eksport o‘chiqligi. Runtime yoki kutilmagan API so‘rovi xatosi qayd etilmadi. Brauzer sinovlari haqiqiy API integratsiyasi deb hisoblanmaydi; haqiqiy API vakolat tekshiruvlari yuqoridagi mahalliy DB testlarida bajarilgan.


2026-11-16 navigatsiya va o‘rtacha tuzatishi: menyu mustaqil aylanadi, chizig‘i ko‘rinmaydi; kengligi saqlangan. Profil guruhi barcha sahifalarda dastlab ochiq va boshqa sahifaga o‘tilganda avtomatik yopilmaydi. Profilning takroriy ichki tablari olib tashlangan; manzillar va brauzerning ortga/oldinga tarixi saqlanadi. Menyu asosiy bandlari direktor kabi 12 px, ostki bandlar 11 px, bo‘lim nomlari 9 px; qalinliklar ham bir xil (oddiy havola 400, guruh tugmasi 550, faol havola 650). Faol ostki band maktabning faol rangida turadi, umumiy hover qoidasi uni kulrang qilmaydi.

Guruh kartasi, daraja guruhi, o‘quvchilar ro‘yxati va cheklangan kartada kundalik o‘rtacha `dailyAverage` orqali server bergan CURRENT komponentidan olinadi. Nazorat/yakuniy baho yetishmasa ham mavjud kundalik ball ko‘rinadi; 0 yo‘qolmaydi, baholanmagan o‘quvchi hisobga 0 qilib qo‘shilmaydi. Guruh o‘rtachasi mavjud o‘quvchi kundalik o‘rtachalarining arifmetik o‘rtachasi. Chorakning `value`/statusi, baholash siyosati, API vakolatlari va yozish amallari o‘zgarmagan. Yangi migratsiya yoki dependency yo‘q.


2026-11-16 brauzer dalili: production Chromium, sun’iy API javoblari bilan 5 manzil × 4 kenglik (1366/1093/768/390), 20 holat o‘tdi. Scrollbar yashirilishi, navning o‘zida haqiqiy aylanishi va chegarada sahifa siljimasligi, saqlangan kenglik, to‘rtta guruhning dastlab ochiqligi, direktor global CSS klasslari bilan font-size/weight/family/line-height tengligi, faol rang oddiy/hover holatda, profilning yagona vertikal navigatsiyasi tasdiqlandi. Chorak `value=null` bo‘lganda kundalik 80/90/0 va 14 ta baholanmagan o‘quvchi 56.7% beradi; guruh/ro‘yxat/daraja/karta mos. Faqat nazorat bahosi bo‘lsa kundalik o‘rtacha bo‘sh qoladi. Profil havolalari va back/forward o‘tdi; runtime yoki kutilmagan API so‘rovi xatosi yo‘q. Brauzer dalili haqiqiy API integratsiyasi deb hisoblanmaydi.


2026-11-16 yakuniy tekshiruv: to‘liq `npm test` 13 bosqichda 1218 ta alohida test bilan o‘tdi, o‘tkazib yuborilgan test qolmadi. Web TypeScript va production build o‘tdi; `npm audit --audit-level=high` 0 zaiflik topdi. Qo‘shimcha uzun sahifa sinovida nav aylanishi/chegarasi sahifani siljitmasligi va asosiy qismning o‘zi hali erkin aylanishi tasdiqlandi. API/ruxsat va DB sxemasi o‘zgarmagan.
