# O‘quvchilar: jarima va rag‘bat ballari

2026-11-07 dagi o‘nta dizayn namunasiga mos katalog, choralar/darajalar, mezon muharriri, Excel importi, o‘chirish/arxivlash, yozuvlar, ball qo‘yish, taqdirlash va shaxsiy kabinet ko‘rinishlari. Menyu “O‘quv jarayoni”ga ko‘chirildi. Sarlavha 28 px, bo‘lim sarlavhasi 16 px, asosiy matn 12 px, jadval 11 px / sarlavha 10 px; asosiy tugmalar 34 px. Jadval kichik ekranda karta ichida aylanadi.

## Katalog va tarix

- Jarima `JM-…`, rag‘bat `RM-…` kodini baza beradi. Kod o‘zgartirilmaydi; o‘chirilgan kod qayta ishlatilmaydi. Musbat miqdor saqlanadi, interfeys jarimaga minus qo‘yadi. Bu modul pul operatsiyasi yaratmaydi.
- Qat’iy yoki oraliq ball, toifa, og‘irlik, 1–11 sinflar, beruvchi vakolatlari, izoh/dalil/tasdiq/xabarnoma, kunlik/oylik limit, nizom bandi va ixtiyoriy manba sozlanadi. Jarimada izoh majburiy. Og‘ir mezonda dalil va tasdiq majburiy; uni faqat direktor yoki amaldagi O‘IBDO‘/MMIBDO‘ beradi.
- Tayyor to‘plam: 9 jarima va 7 rag‘bat mezoni. Qayta yuklash mavjud nomlarni takrorlamaydi. Yangi toifa mezon bilan birga yaratiladi; bo‘sh toifa alohida hisoblanmaydi.
- Ishlatilmagan mezon sabab bilan o‘chiriladi. Ishlatilgani faqat arxivlanadi; tahrirlashdan keyin qayta faollashtirish mumkin. Ommaviy amallar atomar bajariladi. Yozuvdagi mezon qoidalari, nomi, toifasi va ball chegaralari nusxa sifatida saqlanadi; katalog tahriri eski ballni o‘zgartirmaydi.

## Ball berish, tasdiqlash va e’tiroz

`/discipline` endpointlari mavjud `StudentPoint` va `StudentPointCriterion` jadvallarini kengaytiradi; eski tarix boshqa hisobga ko‘chirilmaydi va ikki marta sanalmaydi. Yangi maydonlar migratsiyada eski dars/chorak/sinfga bog‘lanadi. Eski `/student-points` yo‘llari ham yangi sozlangan mezonlarning qoidalarini chetlab o‘ta olmaydi; bekor qilish vazifalarni ham qayta tekshiradi.

- Bitta o‘quvchi, bir necha o‘quvchi yoki butun sinfga: 100 kishigacha, bir tranzaksiyada. Dars ixtiyoriy, lekin oddiy fan o‘qituvchisi haqiqiy biriktirilgan o‘z darsini tanlashi shart. Guruh darsida ham ball shaxsiy o‘quvchiga, saqlangan dars ro‘yxati va sinf a’zoligi bo‘yicha beriladi.
- Sana maktab vaqti (`Asia/Tashkent`) bilan oxirgi 7 kun ichida. Kelajak yoki yopilgan chorakka yozilmaydi. Ketgan/bitirgan o‘quvchiga yangi ball qo‘yilmaydi; tarixi saqlanadi.
- `requestKey`, mazmun xeshi, maktab tranzaksiyasi, versiya va cheklovlar takroriy/parallel so‘rovlarni nazorat qiladi. Bir xil kun/mezon ogohlantirishi alohida tasdiqlanadi; bu kunlik yoki oylik limitni bekor qilmaydi.
- Tasdiq kerak bo‘lsa `PENDING`, aks holda `APPROVED`. Tasdiqlash vakolati direktor yoki faol O‘IBDO‘/MMIBDO‘da. Muallif faqat tasdiqqacha tahrirlaydi; tasdiqdan keyin rahbar sabab bilan tuzatadi. Yozuv fizik o‘chirilmaydi, `VOID` bo‘ladi va hisobdan chiqariladi.
- Ota-ona/o‘quvchi o‘z tasdiqlangan jarimasiga tasdiq vaqtidan 72 soat ichida bitta e’tiroz beradi. `REVIEW` davrida ball hisobda qoladi; zavuch qoldiradi, saqlangan oraliqda o‘zgartiradi yoki sabab bilan bekor qiladi. Yopilgan chorak tarixi bu yo‘l bilan ham yashirincha o‘zgarmaydi.
- Chorak balansi `termId` bilan alohida hisoblanadi; yangi chorakda oldingi ball qo‘shilmaydi. Yillik jami o‘sha o‘quv yilining choraklaridan olinadi. Faqat `APPROVED`/`REVIEW` va bekor qilinmagan balllar hisoblanadi.

## Choralar va taqdirlash

Standart jarima chegaralari 5/10/20: suhbat, ota-onani chaqirish, komissiya. Standart taqdirlar 20/40/70: Bronza, Kumush, Oltin. Nomi, chegarasi va taqdiri tahrirlanadi. Chorakning birinchi yozuvida siyosat nusxasi saqlanadi; keyingi sozlama o‘sha chorak chegaralarini o‘zgartirmaydi.

Har bir o‘quvchi/chorak/chegara uchun bitta vazifa yoki taqdir qaydi. Chegaraga yetganda sinf rahbari va zavuch vazifasi, tegishli ota-onaga platforma ogohlantirishi yaratiladi. Ball bekor qilinib chegara ostiga tushsa qayd `REVOKED` bo‘ladi; oldingi amallar auditda qoladi. 20 ballik choraning bajarilganini faqat direktor tasdiqlaydi.

Taqdir: `OPEN → PROPOSED → APPROVED → GIVEN`; direktor tasdig‘i majburiy. Tanlangan taqdirlarni ommaviy yuborish/tasdiqlash bor. Sertifikat faqat tasdiqlangan/berilgan amaldagi daraja uchun yaratiladi. Har o‘quvchining eng yuqori tasdiqlangan darajasi A4 landscape dizaynidagi alohida PDF betiga chiqadi; bitta eksportda 25 tagacha, katta qamrovda sinf filtri kerak. “Oy o‘quvchisi” joriy oyning sinf bo‘yicha eng yuqori balansidan olinadi, tenglikda jarimasi kam o‘quvchi oldinda.

## Takliflar

Takliflar hech qachon o‘z-o‘zidan ball bermaydi. Sinf rahbari faqat o‘z sinfi, zavuch/direktor tegishli qamrovda tasdiqlaydi yoki rad etadi. Qarorda manba qayta olinadi; eskirgan/ruxsatsiz taklif saqlanmaydi. Qaror manba kaliti bilan takrorlanmaydi.

- Oxirgi 7 kundagi dars davomati: `LATE` va `ABSENT`.
- Oldingi to‘liq oy: ochilgan darslar ro‘yxatida barcha belgilar `PRESENT`/`LATE`, noma’lum yoki yo‘qlik belgisi bo‘lmasa 100% qatnashish taklifi. Izohda hisoblangan darslar soni va oy ko‘rsatiladi; ochilmagan dars uchun davomat to‘qib chiqarilmaydi.
- Chorakning oxirgi haftasida barcha biriktirilgan baholanadigan fanlar hisoblangan, natijalar `READY` va 86 dan yuqori bo‘lsa a’lo natija taklifi. Bu joriy hisob; tasdiqda qayta tekshiriladi.
- Imtihonda bekor qilingan urinish o‘z-o‘zidan qoidabuzarlik degani emas. Hozir imtihon/jurnal uchun alohida ishonchli qoidabuzarlik qaydi mavjud bo‘lmagani sabab bu holat dalil bilan qo‘lda beriladi; yolg‘on avtomatik taklif yaratilmaydi.

## Excel va fayllar

Mezonlar importi: shablon → yuklash → tekshirish. `NEW` yashil, `EXISTING` sariq, `ERROR` qizil; mavjudlarni yangilash tanlovi, xatolar eksporti, mezonlar eksporti bor. Yozuvlar importi direktor uchun: o‘quvchi kodi, mezon kodi, musbat ball, sana, izoh. Dalil talab qiladigan yozuvlar qo‘lda fayl bilan kiritiladi.

Import jarayoni barcha to‘rtta ko‘rinishda (jarima/rag‘bat × mezon/yozuv) sahifa pastidagi bo‘limda ochiladi, modal emas. Excel import tugmasi shu bo‘limga aylantiradi, sarlavhaga klaviatura fokusi o‘tadi. Shablon, fayl yuklash va rangli tekshiruv bosqichlari; mavjudlarni yangilash, boshqa fayl va xatolarni yuklash amallari saqlangan.

Shablondagi yo‘riqnoma va tanlovlar o‘zbekcha: **Qat’iy / Oraliq**, **Yengil / O‘rta / Og‘ir**, **Hamma** yoki `1-4;5-9;10-11`, **O‘qituvchi;Sinf rahbari;Zavuch;Direktor**, **Ha / Yo‘q**, **Faol / Arxivlangan**. Turli apostrof va tire yozilishlari qabul qilinadi; noma’lum tanlov yoki noto‘g‘ri oraliq xato beradi. Eski v1 fayllarning inglizcha qiymatlari ham o‘qiladi, bazadagi enumlar o‘zgarmaydi. Yoriqnoma bir ustunli qat’iy XLSX formatida qoladi, xizmat markeri o‘zgartirilmaydi.

“Namuna”dagi qatorlar o‘z-o‘zidan import qilinmaydi: kerakli qator “Malumotlar”ga ko‘chiriladi. Yozuvlar uchun namuna o‘quvchi/mezon kodlari maktabdagi haqiqiy kodlarga almashtiriladi; jarimada `JM-…`, rag‘batda `RM-…`. Ball mezonning qat’iy balliga yoki oraliq chegaralariga mos kelishi shart. Yo‘riqnomada har bir ustun va sana shakli tushuntirilgan. Yuklangan haqiqiy shablonning namunasi shu almashtirishlar bilan tekshiruv va tasdiqlashdan o‘tishi sinovda tekshiriladi.

Faqat haqiqiy OOXML `.xlsx`, 2 MiBgacha / 500 qatorgacha. Mavjud cheklangan XLSX worker makros, formula, tashqi relationship, DTD/entity, nomuvofiq ZIP/XML va hajmni rad etadi. Asl Excel saqlanmaydi; xato/ortiqcha multipart maydonlar rad etiladi, buferlar tozalanadi. Oldindan ko‘rishdagi tekshirilgan matn shifrlangan, egasi va maktabiga bog‘langan, 1 soatlik ishda saqlanadi. Tasdiqda ruxsat/holat/versiya/limit yana tekshiriladi; xato qatorlar o‘tkaziladi, saqlanadigan qatorlar atomar. Bir ishni qayta tasdiqlash o‘sha natijani beradi.

Dalil: 2 MiBgacha haqiqiy PNG/JPEG/WebP yoki 10 betgacha PDF. Mavjud hujjat tozalagichi rasmni qayta kodlaydi, PDFni cheklangan workerda qayta yaratadi. Fayl shifrlanadi; faqat egasi 24 soat ichida yozuvga bog‘lay oladi. Yuklab olishda o‘sha yozuvga joriy vakolat yana tekshiriladi, audit yoziladi, ochiq statik URL bo‘lmaydi. Har daqiqadagi tozalash muddati tugagan import va 24 soatdan eski ishlatilmagan dalillarni o‘chiradi; ishlatilgan dalil tarix bilan qoladi.

## Xabarnoma va maxfiylik

- Tasdiqlangan ball kabinetdagi “Kelgan xabarlar”ga tushadi. Ota-onaning joriy bog‘lanishi, bildirishnoma roziligi va kabinet bloklanmaganligi tekshiriladi. Intizom xabarlarini kabinetdan o‘chirish/yoqish mumkin.
- SMS provayderi va oylik SMS limiti sozlangan bo‘lsa ota-onaga navbat yaratiladi. Segment band qilish ball/audit bilan atomar; yetarli limit yoki aloqa bo‘lmasa platforma xabari qoladi, SMS yuborildi deb ko‘rsatilmaydi. Ishchi yuborish oldidan ota-ona bog‘lanishi, roziligi, telefon xeshi, xodimning faolligi/security version va yozuv holatini qayta tekshiradi. `SENDING`/`UNKNOWN` qayta yuborilmaydi. Qabul qilingani provayderga berilganini bildiradi, yetkazilganlik da’vosi emas.
- Telegram bot hozir yo‘q: foydalanuvchining oldingi qaroriga muvofiq bot ulangandan keyin yoqiladi. Bu modul Telegram yuborildi degan soxta holat yaratmaydi.
- O‘qituvchi o‘z yozuvlari va sinf rahbari sifatida o‘z sinfi yozuvlarini ko‘radi. Oddiy o‘qituvchi faqat yengil mezonni o‘z darsida beradi; o‘z sinf rahbari vakolatida ruxsatli o‘rta mezon ham beriladi. Maktab bo‘yicha boshqarish uchun faol O‘IBDO‘/MMIBDO‘ yoki direktor kerak.
- O‘quvchi va ota-ona faqat o‘zining balansi, tarixi, daraja progressi va e’tirozini ko‘radi. Boshqa o‘quvchining balli/o‘rni, fayli yoki eksporti qaytarilmaydi. So‘rovdagi o‘quvchi/sinf/maktab IDsi vakolat bermaydi.

## Boshqa bo‘limlar

Davomat va jurnalning o‘quvchi qatorida tez tugmalar; o‘quvchi profilida “Intizom” tabi. Dashboard diagrammasi va Top 20 tenglik qoidasida tasdiqlangan yangi yozuvlar ham sanaladi. HRdagi xodimlarga oid eski jarima bloki olib tashlandi. KPI `POINTS` manbasi endi sinf rahbarining sinfidagi bir o‘quvchiga sof rag‘bat/jarima balansini oladi; shaxsiy `StaffPointEvent` hisoblanmaydi. Sinf rahbari bo‘lmagan xodimga mezon qo‘llanmaydi. Yopilgan KPI nusxalari qayta hisoblanmaydi, ko‘pi bilan 5 ball va bitta mezon cheklovi qoladi.

## Migratsiya va tekshiruv

`202611070001_student_discipline` migratsiyasi jadvallarni kengaytiradi va qo‘shimcha qamrovli foreign key, noyob kalit, audit hamda tarix himoyalarini o‘rnatadi. Pull/merge’dan keyin odatdagi `npm run dev` oldidan `predev` migratsiyani qo‘llaydi; productionda `npm run db:generate`, `npm run db:migrate` va odatdagi build bajariladi.

Sinovlar alohida mahalliy test bazasida va brauzerda sun’iy ma’lumotlar bilan bajariladi. Tekshiruvlar: ruxsat/qamrov, eski API orqali chetlab o‘tish, og‘ir mezon/dalil, kunlik limit, sana/chorak, shaxsiy eksport, e’tiroz, idempotent ommaviy yozuv, qaytarib olingan taqdir, Excel parsing, shifrlangan dalil, haqiqiy SMSsiz navbat, sertifikat va KPI manbasi. GitHub CI natijasi mahalliy tekshiruvlardan alohida ko‘riladi.

2026-11-07 dagi natijalar: to‘liq Vitest — 46 fayl / 1059 test; yakuniy Intizom fayli — 21/21, shu jumladan muddati tugagan biriktirish orqali katalogni ko‘rish va boshqa sinf IDsi orqali dars tanlovini kengaytirishning salbiy sinovlari. Qo‘shimcha yakuniy integratsiya — 3 fayl / 114 test. API build, web typecheck va Next.js production webpack build o‘tdi. Chromiumda 70 ko‘rinish: 390–1920 px va 125/150% ekran zichligi; ball berish va e’tiroz oqimlari ishladi. 132 ta asosiy tugma tekshirildi, eng past matn kontrasti 6,0:1. Oxirgi mobil tuzatishdan keyin 390 px va kattalashtirilgan ko‘rinishlarda qo‘shimcha 15 tekshiruv ham o‘tdi. Bu brauzer tekshiruvlari haqiqiy maktab ma’lumotlarida emas, sun’iy API javoblari bilan bajarildi.

Import/davomat tuzatishining tekshiruvi: Intizom — 26/26; jadval, biriktirish va davomat bo‘yicha tanlangan integratsiya sinovlari — 58/58. Haqiqiy yuklab olingan to‘rtta shablondagi namuna qatori (yozuvlarda haqiqiy sun’iy fixture kodlariga almashtirib) qayta yuklanib, tasdiqlashdan o‘tdi. Noma’lum tanlovlar, noto‘g‘ri sinf/ball oralig‘i va oldingi inglizcha qiymatlar ham tekshirildi. API build, web typecheck va yakuniy Next.js webpack build o‘tdi. Chromiumda 1366/768/390 px da importning 24 ko‘rinishi va 24 yuklash/tasdiqlash so‘rovi, direktor/o‘qituvchi bo‘sh davomati uchun 12 ko‘rinish tekshirildi. Brauzer ma’lumotlari sun’iy API javoblari; haqiqiy fayl parsing va nashr/ruxsat oqimi alohida backend sinovlarida tekshirildi. Bu o‘zgarish yangi migratsiya talab qilmaydi.
