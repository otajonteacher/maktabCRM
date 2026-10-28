# O‘quvchilar — faol yil bo‘yicha boshqaruv

## Ro‘yxat va kartalar

`/dashboard/students` faol yil va uning faol sinflarini ko‘rsatadi. Sinflar bosqich va belgi bo‘yicha, raqamli bosqich tartibida keladi: 1A, 1B, 2A … 11A. Bir sinfning barcha o‘quvchisi bir sahifada; oldingi/keyingi va sinf tanlash mavjud. “Barcha sinflar”, matnli qidiruv yoki tug‘ilgan sana filtri natijalarni 50 tadan ko‘rsatadi. Ism, familiya, otasining ismi, kod yoki vasiy telefoni orqali qidirish, bir nechta so‘zni birga kiritish mumkin. Qidiruvdagi tug‘ilgan sana `kk.oo.yyyy` yoki `yyyy-mm-dd` shaklida taniladi; alohida sana maydoni ham mavjud. Holat, sana, qidiruv va faol yilning faol sinfi filtrlari birgalikda ishlaydi. Filtr o‘zgarganda sahifa boshiga qaytiladi; “Filtrlarni tozalash” boshlang‘ich sinf ro‘yxatini tiklaydi.

Uch karta faol yilning faol sinflaridagi jami **ACTIVE + PROBATION**, faol o‘quvchilar va sinovdagi o‘quvchilarni ko‘rsatadi. Faol va sinovdagi o‘g‘il/qizlar alohida sanaladi. Kartalar maktab va ro‘yxat bo‘limi qamrovida, jadval qidiruvi/filtri/sahifasidan mustaqil hisoblanadi. **PROBATION** sinov o‘quvchilari sinf sig‘imi va jurnalda qatnashadi. Eski UNKNOWN jins taxmin bilan o‘zgartirilmaydi; jinsi ko‘rsatilmaganlar tegishli kartada alohida qayd etiladi. Ketganlar va arxivda o‘z bo‘limiga tegishli ikkita hisob kartasi saqlanadi.

Jadvaldagi “Sinf/kod” ustunida sinf yuqorida, o‘quvchi kodi pastida kichikroq va ochroq rangda ko‘rinadi. Shu tugma o‘quvchi kartasi va tarixini ochadi. Yangi summary maydonlari faqat sonlardan iborat; ro‘yxat va filtrlar direktor autentifikatsiyasi, maktab qamrovi hamda qat’iy query tekshiruvlaridan o‘tadi. Boshqa ko‘rinishga tegishli holat, noma’lum, faol bo‘lmagan yoki faol yilga tegishli bo‘lmagan sinf, noto‘g‘ri sana yoki ortiqcha maydon rad etiladi.

Yangi interfeys ro‘yxat/qidiruv parametrlarini `POST /api/students/directory/search` tanasida yuboradi: ism, ota ismi, vasiy telefoni va tug‘ilgan sana URLga yozilmaydi. Endpoint direktor va CSRF himoyasidan o‘tadi; faqat o‘qish amali bo‘lib, ma’lumot yoki auditga yangi yozuv yaratmaydi. Moslik uchun mavjud GET endpoint saqlangan; Next development request URL loglari ham o‘chirilgan. Eski GET ro‘yxat so‘rovi proxyda faqat belgilangan lokal APIga, cookie/origin bilan yuboriladi; API uzilganda URLni logga yozish o‘rniga umumiy 503 qaytaradi. Redirect kuzatilmaydi, kutish 10 soniya bilan cheklangan, javob keshlanmaydi. API logeri o‘chiq, xato javoblari so‘rov qiymatlarini takrorlamaydi.

Yangi kodlar bazada `stud0001`, `stud0002` shaklida ajratiladi. Eski MAKTAB va boshqa kodlar o‘zgarmaydi. Avvalgi yagona NUMERIC hisoblagich saqlanadi; mavjud maktabda yangi raqam oldingi hisoblagichdan davom etadi. O‘chirish raqamni qayta foydalanishga bermaydi. Qo‘lda kod berish va almashtirish ruxsati ochilmaydi. Eski import va guruh importi yangi kodlarni taniydi. Tarixiy `STUD…` va yangi kichik harfdagi `stud…` aynan o‘z holatida ajratiladi, bir kartaning o‘rniga boshqasi topilmaydi.

Forma o‘quvchi va ota-ona/vasiy qismlaridan iborat. Kamida bir aloqa, ixtiyoriy ikkinchi aloqa; birinchi — asosiy. Telefon oilada bir nechta farzand uchun takrorlanishi mumkin. Mavjud vasiyni biriktirish direktor tanlovi bilan bajariladi. Bunda moliyaviy kirish, bildirishnoma yoki akkaunt huquqi avtomatik berilmaydi. Biriktirilgan vasiy ma’lumotini tahrirlashda uning versiyasi tekshiriladi. Bo‘sh ixtiyoriy maydonlar bazada bo‘sh qoladi, ko‘rinishda “Mavjud emas”. Telegram uchun @username yoki aniq HTTPS t.me havolasi qabul qilinadi; bazada @username saqlanadi.

## Ketish, qaytish va o‘chirish

Ketgan sana — **qatnashmaydigan birinchi kun**. Qabul intervallari `[boshlanish, tugash)` ko‘rinishida saqlanadi. Ketgan sana majburiy; maktab/izoh ixtiyoriy. Sinf va guruh a’zoligi yopiladi, o‘quvchi `Ketganlar` ro‘yxatiga o‘tadi. Eski baholar, davomati va qabul tarixi o‘chirilmaydi. Eski ochilgan jurnal nusxasi yangi baho yoki davomat kiritish huquqini bermaydi: yozish paytida dars sanasidagi qabul server va bazada tekshiriladi.

Ketganda o‘quvchining sessiya/challenge’lari bekor qilinadi; login va barcha autentifikatsiyalangan endpointlar holatni tekshiradi. Ota-onaning boshqa farzandlariga kirishi o‘zgarmaydi. Qaytarish sinf/sana, versiya va sig‘im tekshirilib atomar bajariladi. Kod va tarix saqlanadi. `User.active` o‘zgartirilmaydi: direktor avval bloklagan akkaunt qaytarish orqali ochilib qolmaydi. Oldingi sessiyalar qayta tiklanmaydi.

O‘chirish faqat PROBATION holatidagi xato karta uchun: yagona amaldagi qabul, akkaunt/guruh va boshqa shaxsiy tarix yo‘q, sinfga fan rejasi/dars biriktirilmagan. Tarixiy vasiy bog‘lanishi yoki kirish vakolati mavjud bo‘lsa o‘chirish rad etiladi. Barcha tashqi kalit cheklovlari saqlanadi. Kod bilan tasdiq, sabab va shu tranzaksiyadagi `STUDENT_DELETED` auditi majburiy. Runtime akkauntga umumiy DELETE berilmaydi. Boshqa holatlarda “Ketgan” ishlatiladi.

Takroriy “Boshqa kartalar va tarix” oynasi olib tashlangan. Eski READY, PAUSED, GRADUATED kartalar “Arxiv / Bitiruvchilar” menyusida shu yangi jadvalda ko‘rinadi. Kodni bosib karta va tarix ochiladi; eski ma’lumotlar va API/shablonlar saqlangan. “Ketganlar” kartalari barcha ketgan o‘quvchilarni va ularning jinsini hisoblaydi, qidiruv yoki sahifa bu umumiy hisobni o‘zgartirmaydi.

Qo‘lda qo‘shish formasida rasm ism-familiya yonida, uning pastida qabul maydonlari joylashgan. Ketish maydonlari “Ketgan” tanlanmaguncha o‘chiq, Telegram/email esa doim ochiq. Jadvalda ism ostidagi takroriy jins yozuvi olib tashlangan.

## Import va eksport

Yangi boshqaruv importi: `/api/imports/pupils`. `.xlsx`, 5 MiB, 1000 qatorgacha. Eski `/api/imports/students` CREATE/CONTACTS va 5000 qatorlik imkoniyati saqlangan.

Import pastga ochiladi, shablon va namunalar bor. Majburiy: familiya, ism, jins, tug‘ilgan sana, faol yil sinf kodi, qarindoshlik turi, vasiy familiyasi, ismi va telefoni. Kod ustuni yo‘q. Qabul sanasi bo‘sh bo‘lsa tekshirish kunidagi Toshkent sanasi, holati bo‘sh bo‘lsa faol. Ketgan bo‘lsa ketgan sana talab qilinadi. Otasining ismlari, Telegram, email va izoh ixtiyoriy.

NEW — yashil, EXISTS — sariq, ERROR — qizil. Familiya/ism/tug‘ilgan sana va vasiy telefoni bir kartaga mos tushsa mavjud karta o‘tkaziladi. Noaniq yoki ko‘p moslik birlashtirilmaydi, xato bilan qo‘lda tekshirishga qoldiriladi. Fayldagi takror shaxs xato. Mavjud va xatoli qatorlarga tegilmaydi; yangi to‘g‘ri qatorlar atomar saqlanadi.

XLSX qat’iy ZIP/XML tekshiruvi va cheklangan worker orqali ochiladi. Formulalar, makros, tashqi bog‘lanish va ortiqcha tuzilma rad etiladi. Asl fayl saqlanmaydi. Preview AES-GCM bilan shifrlangan, school/actor/session va versiyaga bog‘langan, 30 daqiqada tugaydi; tasdiqdan so‘ng mazmun tozalanadi. Tasdiq paytida sinflar, mosliklar va sig‘im qayta tekshiriladi. Takror tasdiq yangi karta yaratmaydi.

1000 qatorgacha importni tasdiqlash tranzaksiyasi uchun alohida 30 soniyalik chegara bor; oddiy yozuvlarning 10 soniyalik chegarasi saqlanadi. Vaqt tugasa xavfsiz 503 xabari qaytadi; ma’lumot, hisoblagich va import holati atomar qaytadi, muddati tugamagan preview qayta tasdiqlanishi mumkin. Bu chegara sekin muhitdagi katta import uchun ajratilgan; umumiy “Amal bajarilmadi” rasmi o‘zi ishlab turgan serverdagi xato sababini tasdiqlamaydi. 496 yangi / 4 xato qatorning 22 sinfga importi, audit xatosi va timeoutdan keyingi qayta urinish alohida sinov bilan qamrab olingan.

Eksport: `/api/students/directory/export`, XLSX yoki CSV, barcha yoki tanlangan faol yil sinflari, ota-ona ma’lumotlari va ketganlarni qo‘shish tanlovi. Ketganlar standartda chiqarilmaydi. Kamida bitta sinf tanlanishi, boshqa maktab sinfi yo‘qligi serverda tekshiriladi. Login, parol, sessiya va ichki ORM maydonlari eksport qilinmaydi. XLSX qiymatlari matn; CSV formula injection’dan himoyalangan. 50000 karta / 32 MiB, bir aktyorga bitta va jarayonda ikkita eksport, 15 daqiqada beshta so‘rov. Eksport ommaviy katalogga yozilmaydi; javob no-store, auditda sonlar/tanlovlar, kontakt qiymatlari yo‘q.

Barcha yangi endpointlar direktor, maktab va obyekt qamrovini tekshiradi. Yozish/eksportlarda Origin va imzolangan CSRF majburiy. DTO whitelist ortiqcha kod, rol, akkaunt va vasiylik vakolati maydonlarini rad etadi. Zarur audit va yozuvlar bitta tranzaksiyada.

## Ixtiyoriy rasm

O‘quvchi rasmi PNG/JPEG/WebP, 1 MiBgacha. Server haqiqiy mazmunni tekshiradi va cheklangan workerda metama’lumotlarsiz 384×384 PNGga qayta kodlaydi; SVG bu oqimda qabul qilinmaydi. Rasm private bazada saqlanadi, ommaviy URL yoki public papkaga tushmaydi. Olish/yuklash/o‘chirish direktor va maktab bilan cheklangan; o‘zgartirishda versiya, CSRF va audit bor. Auditda rasm yoki uning base64 qiymati yo‘q. Kartani saqlash va ixtiyoriy rasmni saqlash alohida amallar: rasm rad etilsa karta saqlangani va rasm qayta yuklanishi kerakligi aniq ko‘rsatiladi, karta qayta yaratilmaydi.

## 2026-10-25 — 1000 qator va saqlash xatosi

Yangi importning parser, API sahifalash (40 × 25), shablon va DB funksiyasi bir xil 1000 qator chegarasiga moslangan. Sinf sig‘imi (ko‘pi bilan 500) oshirilmagan: katta fayl bir nechta sinfga bo‘linadi. Yangi `202610250001_pupil_import_limit` migratsiyasini bajarish kerak; oldingi ma’lumotlar va vakolatlar o‘zgarmaydi. Eski 500 qatorlik fayllar va muddati tugamagan previewlar mos qoladi.

Saqlashda raw SQL/ORM xabarlari chiqmaydi. `PUPIL_IMPORT_SCHEMA`, `PERMISSION`, `CAPACITY`, `SESSION`, `RULE`, `AUDIT`, `TIMEOUT`, `SAVE_FAILED` kategoriyalari maxfiy ma’lumotsiz aniq kod beradi. Ular haqiqiy SQLSTATE va bajarilish bosqichidan faqat ruxsatli qat’iy ro‘yxat orqali olinadi. Xato mazmuni, SQL, katak qiymatlari va stack trace foydalanuvchiga yoki oddiy logga chiqarilmaydi. Qatorlar, hisoblagich, import holati va audit bir tranzaksiyada qoladi.

Tekshiruv: mavjud kartadan keyin 40 sinfga 800 yangi / 4 xato import, qayta faylda 800 mavjud deb ajratish, 1000 yangi karta, previewning 40-sahifasi, 1001 qator va 41-sahifani rad etish. Funksiya yo‘q migratsiya holati safe 503 bilan tushuntiriladi; baza tuzatilgach ayni preview qayta tasdiqlanadi. Bular foydalanuvchining avvalgi umumiy 500 xatosi aynan qaysi sababdan chiqqanini o‘z-o‘zidan isbotlamaydi; yangi kod keyingi tashxisni ma’lumot sizdirmasdan bajarishga imkon beradi.

## 2026-10-25 — funksiya egasiga bog‘liq raqam xatosi

Baza funksiyasi `postgres` kabi boshqa ishonchli egadan yaratilganda, importning oldindan ajratilgan `studentNo` qiymati `student_number_input_guard` tomonidan rad etilishi mumkin edi: bu guard faqat aniq `maktabcrm_migrator` nomidan kelgan berilgan raqamga ruxsat beradi. Odatdagi testlarda funksiyalar shu nomdan yaratilgani uchun holat ko‘rinmagan. Alohida `postgres` egali testda avval aynan `PUPIL_IMPORT_RULE` / 409, tuzatishdan so‘ng 201 kuzatildi. Foydalanuvchining funksiyasi egasini o‘qish so‘rovi ushbu holat uning bazasiga ham tegishliligini aniqlaydi.

`202610250002_pupil_import_number_guard` migratsiyasi pupil importida oldindan raqam hisoblashni olib tashlaydi. `Student` INSERT kod ustunini yubormaydi; mavjud himoyalangan avtomatik trigger yagona ajratuvchi bo‘ladi. Hisoblagich qiymati, eski kodlar, funksiya egasi, grantlar va raqam himoyasi o‘zgarmaydi. Legacy 5000 qatorlik oqim shu o‘zgarishga kiritilmagan. 1000 qator limiti, 30 soniyalik import tranzaksiyasi va majburiy audit saqlanadi.

Regressiya testi INSERT boshida berilgan raqamni rad etuvchi qo‘shimcha guard bilan importning kod yubormasligini tekshiradi. Oldingi qo‘lda yaratilgan karta, ketma-ket kodlar, takror tasdiq va yagona audit tekshiriladi. Real owner testi alohida test bazasida bajariladi; egasi yakunda tiklanadi, real maktab ma’lumotlari ishlatilmaydi. Yangilashda `npm run db:migrate` zarur; paketlar o‘zgarmagan.

## Mahalliy PUPIL_IMPORT_RULE tashxisi — saqlamasdan tekshirish

Funksiya egasi `maktabcrm_migrator` bo‘lsa, oldingi `postgres` egali reproduksiya aynan shu bazaning sababini tasdiqlamaydi. `scripts/diagnose-pupil-import.cjs` asl tasdiqlash kodini amaldagi direktor/sessiya/maktab himoyalari bilan bajaradi, kechiktirilgan constraintlarni majburan tekshiradi va COMMITdan avval doim xato bilan ROLLBACK qiladi. Import yozuvlari, hisoblagich, job va audit saqlanmaydi. Cleanup/SMS/background ilova ishga tushirilmaydi; pupil servisining timeri darhol to‘xtatiladi.

Faqat lokal `maktabcrm_app` ulanishi va production bo‘lmagan muhit qabul qilinadi. Fayl, shaxsiy ma’lumot yoki maxfiy kalitni tashqariga yuborish yo‘q. Natijada faqat qat’iy ro‘yxatdagi `result`, `phase`, `clientCode`, `sqlState`, `rule`, `clocksAligned`, `rolledBack` qiymatlari, shuningdek oxirgi import holati va qatorlar soni chiqariladi. Noma’lum SQL matni va constraint nomi chiqarilmaydi. Bir vaqtning o‘zida boshqa oynada ayni importni tasdiqlamang; parallel haqiqiy o‘zgarish aniqlansa `CONCURRENT_CHANGE_DETECTED` qaytadi.

Loyiha papkasida, import oynasida yangi fayl tekshirilganidan keyin:

```sh
node scripts/diagnose-pupil-import.cjs
```

Natijadagi JSONni yuborish yetarli. `NO_ACTIVE_PREVIEW` — `previewState`, `expired`, `total`, `errors`, `accepted` oxirgi import holatini ko‘rsatadi. `MISSING` bu ulanishda pupil importi topilmaganini, `COMPLETED` saqlanganini, `INVALID` yangi qator yo‘qligini bildiradi. Zarur bo‘lsa faylni qayta tekshiring va buyruqni qaytaring. `API_BUILD_REQUIRED` — `npm run build -w @maktabcrm/api`ni bajaring. `CONFIRMATION_VALID` — kod barcha tekshiruvdan o‘tdi, diagnostika baribir ROLLBACK qildi. `FAILED` — `phase` va `rule` haqiqiy rad etish joyini ko‘rsatadi. `clocksAligned:false` — ilova va baza soati orasida besh daqiqadan katta farq bor; aniq vaqt va boshqa ma’lumotlar chiqarilmaydi.

`IMPORT_JOB` holatida `jobChecks` faqat mantiqiy qiymatlarni qaytaradi: yozuv mavjudligi, so‘rov va aktyor maktabi, aktyor/sessiya mosligi, READY holati, shablon, muddati va preview mavjudligi. `publicFunction` chaqiriladigan funksiya public sxemada ekanini, `functionMatches` uning tanasi checkoutdagi shu funksiyani yaratgan yoki yangilagan eng so‘nggi migratsiyaga mosligini bildiradi (Windows CRLF/LF farqi hisobga olinmaydi). `functionMatches:false` bazadagi matn farqini ko‘rsatadi, bu o‘zi xatoning sababi ekanini isbotlamaydi. Muddat tekshiruvi eski timestamptz va yangi UTC timestamp ustunlari bilan ishlaydi. Funksiya tanasi, foydalanuvchi/sessiya identifikatorlari, ismlar va telefonlar natijaga chiqarilmaydi. Diagnostika qo‘shimcha baza huquqi yoki migratsiya talab qilmaydi.

Diagnostikani PRni merge qilmasdan olish ham mumkin; ishchi fayllar o‘zgarmaydi:

```sh
git fetch origin fix/pupil-import-database-rule
git show FETCH_HEAD:scripts/diagnose-pupil-import.cjs | node
```

Testlar muvaffaqiyatli, oddiy constraint xatosi va deferred xato holatlarida yozuv/audit/job/counter qaytishini, maxfiy qiymatlar chiqarilmasligini va pipe orqali ishlashni tekshiradi. Bu vosita haqiqiy foydalanuvchi bazasida ishga tushirilmaguncha uning import xatosi hal bo‘ldi deb hisoblanmaydi.

### Import muddatining vaqt zonasi bo‘yicha tuzatilishi

Foydalanuvchidan `IMPORT_JOB`, `notExpired:false`, boshqa barcha job tekshiruvlari `true` va `clocksAligned:true` natijasi olindi. Aynan shu natija alohida test bazasida `PGOPTIONS='-c TimeZone=Asia/Tashkent'` bilan takrorlandi: yangi 800 qatorli importning previewi READY, tasdiqlashi 409/PUPIL_IMPORT_RULE bo‘ldi. O‘rnatilgan pg adapter DateTime parametrini UTC siljishisiz matn qilib yuboradi va timestamptz javobining siljishini hisoblamasdan UTC deb o‘qiydi. UTCdan boshqa ulanish zonasida ilova 30 daqiqa qolgan deb ko‘rgan muddat bazada allaqachon o‘tgan bo‘lishi mumkin. Soatlarning o‘zi mos bo‘lishi bu xatoni istisno qilmaydi.

202610250003 migratsiyasi faqat `TeacherImport.createdAt/expiresAt` vaqtlarini UTC ma’noli `timestamp(3)`ga aylantiradi va SQL import funksiyasidagi muddatni UTC bilan taqqoslaydi. TeacherImport xodim/ustoz oqimlari bilan umumiy bo‘lgani uchun ularning vaqt maydonlari ham shu ma’noda saqlanadi. Eski faol previewlar CANCELLED bo‘ladi va shifrlangan preview tozalanadi; eski noaniq muddatga vaqt qo‘shilmaydi. Yakunlangan importlarning sonlari, identifikatorlari va saqlangan vaqt instanti, o‘quvchilar, kodlar, vasiylar, baholar va audit o‘zgartirilmaydi. Database/rol/ulanish vaqt zonasi almashtirilmaydi; mavjud auditni qayta imzolash yoki tekshiruvini yumshatish yo‘q.

Yangilash: `git pull --ff-only origin main`, `npm run db:migrate`, so‘ng API jarayonini qayta ishga tushirish (`npm run dev` eski jarayon Ctrl+C bilan to‘xtatilgach). Faylni yangidan tekshirtirib tasdiqlash kerak. Yangi dependency yo‘q, `npm ci` bu tuzatish uchun talab qilinmaydi.

UTC, Asia/Tashkent va America/New_York ulanishlarida 800 qatorni saqlash, 30 daqiqalik haqiqiy DB muddati, takroriy tasdiqlash, audit imzosi hamda muddati o‘tgan previewni API va SQLda rad etish sinovlari mavjud. Alohida migratsiya sinovi yakunlangan importlar va imzolangan auditning saqlanishini tekshiradi.
