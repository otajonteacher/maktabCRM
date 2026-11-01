> Tarixiy hujjat: 2026-10-16 holati. Joriy dizayn, vaznli hisoblash va 3 kunlik muddat uchun [yangi shartnoma](ELEKTRON-JURNAL.md)ga qarang. Quyidagi eski 20:00 qoidasi yangi jurnal baholariga qo‘llanmaydi.

# Elektron jurnal va 100 ballik baholash

2026-10-15 dagi foydalanuvchi tasdiqlagan rejaning amalga oshirilishi. Bu hujjat funksional shartnomani tushuntiradi; tekshirilmagan infratuzilma xavfsizligini yoki production tayyorligini anglatmaydi.

## Foydalanish

1. Fan rejasi va choraklik dars jadvalini tayyorlang. Jurnallar mavjud jadval manbalaridan ochiladi; bo‘sh sahifada sun’iy dars yoki o‘quvchi ko‘rsatilmaydi.
2. **Elektron jurnal**da yil, chorak, fan, sinf/guruh va oyni tanlang. Kompyuterda sanali jadval, telefonda tanlangan kundagi darslar ko‘rinadi.
3. Mavzu, nazorat ishi, qayta topshirish, izoh va tarix uchun dars sarlavhasi, katak yonidagi **…** yoki **Baholash** tugmasini bosing. Birinchi ochishda aniq sanali dars va shu sanadagi o‘quvchilar ro‘yxati audit bilan saqlanadi. Bu amaldagi haftalik jadval qoidasidan alohida yozuvdir.
4. Joriy bahoni bevosita katakka kiriting: 700 ms tanaffusdan so‘ng yoki Enter/Tab/fokus chiqishida avtomatik saqlanadi. Enter keyingi o‘quvchiga, Tab keyingi ochiq katakka o‘tadi. Mavzu, boshqa baholash ishlari va davomat tafsilotlar oynasida kiritiladi. Har bir o‘quvchining izohi va uning oilaga ko‘rinishi alohida tanlanadi. O‘qituvchining shaxsiy qaydi oilaga berilmaydi.
5. Katakdagi joriy baho uchun alohida Saqlash tugmasi yo‘q; tafsilotlar oynasidagi boshqa o‘zgarishlar uchun **Saqlash**ni bosing. Qoralamalar brauzerning doimiy xotirasiga yozilmaydi; xatoda oynadagi ma’lumot saqlanadi. Server tasdiqlamaguncha muvaffaqiyat ko‘rsatilmaydi.
6. **Chorak va yil**da hisoblangan natijani bosib manba baholar va formula qoidalarini ko‘ring.

**Davomat** menyusi shu sanali darsning ayni davomat yozuvlarini ishlatadi. Ikki mustaqil davomat bazasi yaratilmaydi. Hozirgi qamrov — dars davomati; maktabga kirish qurilmalari, umumiy kunlik kelish va SMS xabarnomalari qo‘shilmagan.

Dars jadvali kartasi va butun sinf fan rejasida jurnalga havola bor. Kelgusi sanaga baho kiritilmaydi. Choraksiz avvalgi jadvalga taxminiy chorak biriktirilmaydi.

## Katakda tez baholash — 2026-10-16

- Asosiy joriy ish katakda; boshqa/nazorat/qayta topshirish natijalari **+N** belgisi va tafsilotlarda ko‘rinadi. Tez kiritish ularni almashtirmaydi.
- `0` haqiqiy ball; bo‘sh katak saqlangan bahoni o‘chirmaydi. Bekor qilish tafsilotlarda sabab bilan bajariladi.
- Bir katakka bir vaqtda bitta so‘rov ketadi. Bir o‘quvchining turli darslardagi so‘rovlari ham navbatlanadi: kechikkan eski javob o‘rtachani orqaga qaytarmaydi; boshqa o‘quvchilar uchun navbat alohida. Server javobi 15 soniyada kelmasa katak xato holatiga o‘tadi va qiymat qoladi. So‘rov vaqtida yozilgan yangi qiymat yo‘qolmaydi. Biriktirilgan o‘qituvchi o‘zining shu kungi faol raqamli bahosini 20:00 gacha izohsiz tuzatadi; har bir saqlash auditga yoziladi. Bekor qilish/tiklash, izoh/ko‘rinishni almashtirish va direktorning mavjud bahoga tuzatishi sabab talab qiladi. Muddatidan keyingi grant bilan mavjud bahoni tuzatishda ham sabab kerak.
- Saqlanmoqda / saqlandi / xato holatlari bor. Xatoda qiymat qoladi; qayta urinish foydalanuvchi tomonidan tanlanadi. Eski versiya avtomatik yangilanib, boshqa o‘qituvchining ishi ustidan yozilmaydi. Javobi yo‘qolgan saqlash qaytarilganda versiya to‘qnashuvi chiqishi mumkin: qoralamani tekshirib, qaytaring va jurnalni yangilang.
- O‘rtacha server tasdig‘idan olinadi. Saqlanmagan bahoda filtrlar, qidiruv, sahifalash, tafsilotlar va yon menyudan o‘tish to‘xtatiladi. Sahifani yopishda brauzer ogohlantiradi; qo‘llab-quvvatlaydigan brauzerlarda Navigation API Back/Forwardni ham ushlab qoladi. Qoralamalar doimiy brauzer xotirasiga yozilmaydi.
- Kompyuterda jurnal mavjud kenglikni to‘ldiradi; dars ustuni kamida 70 px, baho inputi 40 px, oddiy qator 46 px. Ko‘p sana bo‘lsa gorizontal skrol ishlaydi; ism va sana sarlavhalari qotib turadi. Telefonda kunlik ko‘rinish va raqamli klaviatura ishlaydi.
- **To‘ldirish nazorati** tanlangan fan hamda sinf/guruhni serverda qo‘llaydi: mavzular, vaqtli ruxsatlar va yetishmayotgan natijalar bir qamrovda. Guruh uchun tarixiy a’zolik va saqlangan tarkib hisobga olinadi. Fan/qamrov mos kelmasa so‘rov rad etiladi.
- **Butun maktab bo‘yicha chorakni yakunlash** alohida karta; filtrga bog‘liq emas va server barcha maktab natijalarini qayta tekshiradi.
- Tez kiritishda sanali dars/tarkib, baho va audit bir tranzaksiyada yaratiladi. Mavzu, davomat, izohlar, ko‘rinish va oldingi muallif o‘zgarmaydi. Sessiya, maktab, o‘qituvchi biriktiruvi, tarkib, baho versiyasi, chorak, grant va 20:00 cheklovi serverda tekshiriladi; muddat saqlash oxirida yana tekshiriladi.
- Bu yangilanish uchun yangi paket yoki migratsiya talab qilinmaydi.

## Baholash siyosati

Yagona tahrir joyi: **Elektron jurnal → Baholash siyosati** (avvalgi sozlamalar havolasi ham ishlaydi). Faqat direktor yangi versiyani tasdiqlaydi. **Qo‘llanma · PDF** tugmasida [to‘liq foydalanuvchi qo‘llanmasi](BAHOLASH-SIYOSATI-QOLLANMA.md) mavjud: har bir maydon, sinf istisnosi, hisoblash, yillik natija va qayta topshirish misollari tushuntirilgan. PDF faqat `/api/journal/policies/guide` orqali autentifikatsiya va amaldagi jurnalni ko‘rish huquqi bilan beriladi; ochiq statik papkada emas, `private, no-store` javobidir. Direktor va ruxsatli yordamchi o‘qiydi.

- Qalam belgisida qiymatlar formaga olinadi. Tahrir yangi versiya yaratadi; o‘quv yili, fan va sinf qamrovi o‘zgarmaydi. `replacesId` serverda tekshiriladi; eski versiya va parallel tahrir rad etiladi. Boshqa chorak sanasida qoida mavjud bo‘lsa, o‘sha sananing so‘nggi versiyasi tahrirlanadi. Oldingi/yangi qiymatlar hamda sabab asosiy amal bilan bitta tranzaksiyada auditga yoziladi.
- Kiritiladigan akademik ball: 0–100 butun son.
- Chorak formulasi: barcha faol joriy va nazorat natijalari teng og‘irlikda o‘rtachalanadi. Nazoratga yashirin ikki karra og‘irlik berilmaydi.
- Minimal baholar soni majburiy; tizim maktab o‘rniga son tanlamaydi.
- Yaxlitlash: matematik usulda butun son yoki bir kasr.
- Qayta topshirish: oxirgi faol yoki eng yaxshi faol urinish. Asosiy ishga bog‘lanadi; ikki urinish o‘rtachaga ikki alohida ish sifatida qo‘shilmaydi. Oldingi ishni keyinroq tahrirlash uni yangi urinishga aylantirmaydi.
- Yil: barcha rejalashtirilgan choraklar yakunlangach, tanlangan aniq/yaxlitlangan chorak qiymatlaridan o‘rtacha olinadi. Hisoblashda ratsional butun son arifmetikasi ishlatiladi.
- Qoidaning qamrovi: o‘quv yili + fan + ixtiyoriy sinf. Sinfga xos qoida umumiy qoidadan ustun. Amal qilish sanasi tegishli chorak boshidir.
- Formula yo‘q bo‘lsa **Formula sozlanmagan**; ballar yetmasa **Ma’lumot yetarli emas** chiqadi. Oraliq o‘rtacha yakuniy ball sifatida e’lon qilinmaydi.

`0` haqiqiy baho. Bo‘sh, topshirmagan, kelmagan va bekor qilingan holatlar o‘zaro farqli. Bo‘shlik/kelmaganlik avtomatik 0 emas. Intizom yoki moliyaviy qarz akademik ballni o‘zgartirmaydi.

## Tarix va chorak

Bir darsda bir nechta baholash ishi bo‘lishi mumkin. Bir ish/o‘quvchiga bitta yozuv, qayta topshirishga esa alohida urinish saqlanadi. Bahoni bekor qilish jismoniy DELETE emas.

Guruh yoki sinf almashganda eski dars ro‘yxati saqlanadi. Bir nechta sinfdan tuzilgan daraja guruhi bir sanada bitta dars bo‘lib saqlanadi; o‘quvchining asosiy sinfi yo‘qolmaydi, natija takror hisoblanmaydi.

To‘ldirish nazoratida ochilgan, mavzusi yo‘q darslar, yakunlashga to‘sqinlik qiluvchi o‘quvchi/fanlar va vaqtli ruxsatlar ko‘rsatiladi. Har bir darsda hamma bolaga baho qo‘yish majburiy emas. Yakunlashda barcha tegishli fan rejasi/o‘quvchilar uchun minimal natija tekshiriladi.

Yopishda hisob, formula versiyasi, manba baholar IDlari va vaqt saqlanadi. Xotirani cheklash uchun o‘quvchilar bo‘lib hisoblanadi; manba dars tavsiflari har natijaga takror nusxalanmaydi. Natija izohi so‘ralganda kerakli manbalar ruxsat bilan olinadi.

Yangi formula yopilgan natijani o‘zgartirmaydi. Sababli qayta ochish **faqat jurnalga** tegishli; dars jadvalining yopilgan choragi va tarixiy qoidalari yopiq qoladi. Qayta ochilgach tuzatish va qayta yakunlash audit bilan bajariladi. Direktor ham yakuniy raqamni bevosita almashtira olmaydi.

## Kirish va vaqt cheklovlari

- Direktor barcha maktab jurnallarini boshqaradi.
- Yordamchiga ruxsat berilmaguncha kirish rad etiladi. Ko‘rish, tuzatish, qayta ochish alohida belgilanadi; formulani o‘zgartirish berilmaydi.
- O‘qituvchi faqat biriktirilgan sinf/guruh tarixini ko‘radi va o‘z darsini tahrirlaydi. Oldingi o‘qituvchi muallif bo‘lgan bahoni oddiy huquq bilan o‘zgartirmaydi.
- Ota-ona faqat faol, tasdiqlangan vasiylik bog‘lanishidagi farzandini; o‘quvchi o‘z natijalarini ko‘radi. Boshqa bolalar ro‘yxati, yashirin izohlar va shaxsiy qayd berilmaydi.
- Buxgalterga jurnal ochilmaydi.

**Foydalanuvchilar va huquqlar**da direktor o‘qituvchi, ota-ona va o‘quvchining mavjud profiliga akkaunt yaratadi. Bu sahifa umumiy kadrlar yoki boshqa rollarni boshqarish tizimining o‘rnini bosmaydi. Yordamchi uchun mavjud akkauntning jurnal huquqlari sozlanadi. Profildan o‘z-o‘zidan login yaratilmaydi. Boshlang‘ich parol kamida 14 belgi; Argon2id bilan xeshlanadi, qaytarilmaydi/auditga yozilmaydi. Direktor akademik akkauntni sabab bilan bloklashi/tiklashi mumkin; barcha eski sessiyalar va tugallanmagan kirish urinishlari bekor qilinadi, profil va baholar saqlanadi. Akademik akkauntlarda ham mavjud TOTP oqimi qo‘llanadi. Runtime bazaga umumiy User INSERT yoki rol UPDATE huquqi berilmagan; cheklangan funksiya direktor va sessiyani qayta tekshiradi.

O‘qituvchi uchun dars sanasining **20:00:00 Asia/Tashkent** chegarasi ishlaydi. Sirpanadigan 24 soatlik oyna emas. Tekshiruv saqlash boshida va yakunida bajariladi. 19:59 da ochilgan forma yoki brauzer soatini o‘zgartirish cheklovni chetlab o‘tmaydi.

Vaqtli ruxsat aniq o‘qituvchi va sanali darsga, shu darsning baho/davomat amallariga tegishli. Sabab va tugash vaqti majburiy. Interfeys boshlang‘ich taklifi 60 daqiqa; server 24 soatdan uzun/cheksiz ruxsatni rad etadi. Muddati tugashi va bekor qilinishi keyingi so‘rovda darhol tekshiriladi. Yopilgan chorak alohida ochiladi; grant o‘qituvchi biriktiruvini almashtirmaydi.

## API va himoyalar

`/api/journal` ostida catalog/grid, sanali darsni ochish, detail/save, `POST /api/journal/marks/quick`, assessments, history/cancel, policies/results/review, termni yakunlash/qayta ochish, grants/revoke, mine, accounts/permissions va export mavjud.

Har bir maxfiy oqim sessiya, rol, profil va obyektga ruxsatni serverda tekshiradi. Yozishda akkaunt/sessiya qayta tekshiriladi, maktab o‘zgarishlari bilan bir xil qulf ishlatiladi. O‘qishlar bir-birini maktabning eksklyuziv qulfi bilan to‘xtatmaydi. ID, rol yoki egani mijoz belgilamaydi. SQL parametrli. Ortiqcha maydon rad etiladi; kesh no-store.

Prisma `minimal` xato formatidan foydalanadi: har bir so‘rov uchun kod chaqiruv joyini yig‘ish xarajati kamayadi; xato kodi va metama’lumotlari saqlanadi. Tashqi xatolar avvalgidek xavfsiz javoblarga aylantiriladi, query loglari yoqilmaydi.

API ishga tushishda avval konfiguratsiyani tekshiradi, keyin ilova modullarini yuklaydi. Noto‘g‘ri production sozlamalari ilova resurslari yaratilishidan oldin xavfsiz umumiy xato bilan rad etiladi; stack yoki baza ulanish qiymati chiqarilmaydi.

Katta yozuvlar uchun o‘qituvchi importi (1 000 profil/5 000 malaka bir paketda) va chorak jadvali nusxasi parametrli JSON orqali mavjud jadvallarga yoziladi. Maktab, import va chorak identifikatorlari serverdan olinadi. Baza triggerlari, FK/unikallik cheklovlari, oldindan tekshiruv, preview rollbacki va auditning bitta tranzaksiyada saqlanishi o‘zgarishsiz ishlaydi. Parser, tranzaksiya yoki test vaqt limitlari oshirilmagan.

Eski versiya bilan parallel saqlash rad etiladi. Baho/davomat/mavzu va audit atomar: audit xatosida hammasi bekor bo‘ladi. Jurnal nusxasining shaxsiyati va tarixiy tarkibi bazada ham o‘zgartirishdan himoyalangan; runtime uchun jurnalni DELETE qilish va formulani UPDATE/DELETE qilish huquqi yo‘q.

API ro‘yxat sahifasi 50 o‘quvchi; jurnal ko‘rinishi barcha ruxsatli sahifalarni ketma-ket yuklab, o‘quvchilarni bitta ochiq jadvalda ko‘rsatadi (10 000 tagacha). Eksport avvalgidek 50 o‘quvchi bilan chegaralangan; katta ro‘yxatda tugma va natija xabari dastlabki 50 ta olinayotganini aniq bildiradi; bitta saqlash 100 tadan ortiq baho yoki davomat yozuvini olmaydi. Jadval davri 62 kundan, ustunlar 300 tadan, bitta darsdagi baholash ishlari 100 tadan oshirilmaydi. Katalogda chorak uchun 1 000 tagacha alohida fan reja/guruh qamrovi olinadi; takroriy haftalik darslar va jadval tahrirlari alohida qamrov deb sanalmaydi. Og‘ir so‘rovlar chegaralangan; umumiy tranzaksiya va mavjud import vaqt chegaralari oshirilmagan.

Excel eksporti aniq belgilangan **joriy sahifaga** tegishli. Faqat shu sinf/guruhning ruxsatli ma’lumotlari, matn kataklari va audit ishlatiladi. Fayl ochiq katalogda saqlanmaydi. Baholar importi, jurnalning PDF eksporti va uy vazifasi topshirish moduli bu o‘zgarishga kirmaydi; baholash siyosatining PDF qo‘llanmasi alohida mavjud.

## O‘rnatish va tekshirish

Yangi qo‘shimcha migratsiya: `202610150020_journal`. Mavjud maktab yozuvlari qayta yozilmaydi. Lokal yangilash:

```text
npm run db:migrate
npm run dev
```

Tekshiruvlar: `npm test`, `npm run build`, `npm run typecheck`, shuningdek sun’iy ma’lumotli haqiqiy brauzer tekshiruvi. Testlar alohida lokal `maktabcrm_test` bazasida ishlaydi. Jurnal uchun testlar `tests/journal.test.ts` va `tests/journal-rules.test.ts`da; haqiqiy bajarilish natijalari yakuniy hisobotda beriladi.

Katta direktor integratsion fayli har oltita yuqori darajadagi `describe` bo‘yicha yangi jarayonda bajariladi. Guruh nomlari TypeScript ASTdan avtomatik olinadi; to‘rtta hajm sinovi avvalgidek alohida jarayonlarda ishlaydi. Runner birinchi hisobotdagi barcha testlar bilan jami muvaffaqiyatli bajarilgan testlarni solishtiradi: bajarilmagan yoki ikki marta hisoblangan test bo‘lsa, buyruq xato bilan tugaydi. Retry va test muddatini oshirish qo‘shilmagan. Guruh/roster fiksaturalari o‘quvchi, alohida vasiy, tasdiqlangan bog‘lanish va sinf biriktiruvini bitta tranzaksiyada tayyorlaydi; baza guardlari hamda guruh APIlarining tekshiruvlari saqlanadi.

Jadval fiksaturalarida katalog va xodimlarning boshlang‘ich yozuvlari ham baza guardlari bilan paketlab tayyorlanadi. Fan rejasi, vaqt tartibi va tekshirilayotgan jadval amallari haqiqiy, autentifikatsiya va auditli API orqali bajariladi. Katalog/xodim yaratish APIlari alohida integratsion to‘plamlarda tekshiriladi.

Umumiy guruh fiksaturasi ham sinf, fan va malakali o‘qituvchini bitta tranzaksiyada tayyorlaydi, so‘ng ayni DTOlarni vakolatli API o‘qishlari orqali oladi. Guruh/sxema yaratish, biriktirish, yakunlash, o‘chirish va qayta yaratish amallari haqiqiy API orqali tekshiriladi.

Direktor testlarini tayyorlashda 35 ta biznes jadvalining haqiqiy bo‘shligi SQL orqali tekshiriladi. Barchasi bo‘sh bo‘lsa, ularni qayta `TRUNCATE` qilish xarajati olinmaydi; bitta yozuv qolsa ham avvalgi to‘liq tozalash bajariladi. Hisoblagichlar ham tekshiriladi; sessiya, MFA, urinishlar va foydalanuvchi holati har safar avvalgidek tozalanadi. Production bazasi yoki himoya cheklovlari bu optimizatsiyada o‘zgarmaydi.

Lokal yangilashda mavjud 24 ta jadvalning yozuvlar soni va tarkib xeshi migratsiyadan oldin/keyin solishtirildi: barchasi o‘zgarishsiz qoldi. Bu tekshiruv production bazasida bajarilmagan.

### 2026-10-15 tekshiruv natijalari

- Jurnalning 23 integratsion va 4 hisoblash/vaqt chegarasi sinovi o‘tdi. Alohida test bazasida haqiqiy API, rollback, ruxsat, vasiylik, baholar tarixi, formula va chorak holati tekshirildi.
- API va web production buildlari, ikkala workspace TypeScript tekshiruvi o‘tdi. `npm audit --audit-level=high` zaiflik topmadi.
- Servislar qayta ishga tushirilgach, API health 200, tizimga kirmagan jurnal so‘rovi 401 va web login 200 qaytardi.
- Sun’iy ma’lumot bilan 1440 px va 390 px brauzer tekshiruvi o‘tdi: haqiqiy saqlash, formula izohi, nazorat, sozlamalar, o‘qituvchi qamrovi va ota-ona maxfiyligi. Skript/API xatosi qayd etilmadi.
- **Yakuniy umumiy `npm test` yashil:** 342 ta alohida test 11 ketma-ket bosqichda muvaffaqiyatli bajarildi, exit code 0. Runner barcha topilgan testlarning har biri aynan bir marta o‘tganini tasdiqladi; bajarilmagan test qolmadi. Test, hook, parser va tranzaksiya limitlari oshirilmadi, retry qo‘shilmadi.
- Shu umumiy buyruqning ichida to‘rtta hajm sinovi o‘tdi: 5 000 o‘qituvchi, 5 000 yangi o‘quvchi/200 qabul, 5 000 guruh biriktiruvi va 720 dars nusxasi. O‘quvchini tasdiqlash so‘rovi 2 381 ms, guruh biriktiruvi 2 280 ms bo‘ldi. Guruhning 200-sahifasi ham 5 000 ta jami yozuv va oxirgi 25 ta o‘quvchini to‘g‘ri qaytardi.
- Yangi salbiy sinovda 1 001 o‘qituvchining ikkinchi paketida baza xatosi kiritildi: oldingi paket ham qaytdi, profil/malaka va muvaffaqiyat auditi qolmadi, import READY holatida saqlandi. Cheklov olib tashlangach, bitta to‘liq tasdiqlash va bitta yakuniy audit yozuvi yaratildi.
- Noto‘g‘ri production konfiguratsiyasida ilova modullari yuklanmasligi, xavfsiz umumiy xato va sirlarning chiqarilmasligi alohida sinov bilan tekshirildi.
- O‘zgargan kod/hujjatlar va brauzer build artefaktlarida muhitdagi maxfiy kalit/baza ulanish qiymatlari qidirildi: topilmadi. Brauzer sinovi jurnalni qo‘shish bosqichida bajarilgan; bu unumdorlik tuzatishida yangi interaktiv brauzer sinovi takrorlanmagan.
- Bu lokal tekshiruv natijalari. GitHub Actions holati alohida tekshiriladi; merge qilishdan oldin uning tekshiruvlari ham yashil bo‘lishi kerak.

## 2026-10-16 — katakda baholash va filtrlar tekshiruvi

- Umumiy `npm test`: **353 ta alohida test, 11 ketma-ket bosqich; bajarilmagan test qolmadi**. 5 000 o‘qituvchi, 5 000 yangi o‘quvchi/200 qabul, 5 000 guruh biriktiruvi va 720 dars nusxasi ham o‘tdi. Lokal tasdiqlash so‘rovlari: o‘quvchi importi 2 383 ms, guruh biriktiruvi 1 840 ms. Mavjud vaqt limitlari o‘zgarmadi.
- Mijozdagi yakuniy navbat uchun `tests/journal.test.ts` + `tests/quick-grades.test.ts` qayta tekshirildi: **34/34**. Jumladan, bir o‘quvchining ikki darsidagi so‘rovlar ketma-ketligi, haqiqiy 0, bo‘sh/noto‘g‘ri qiymatlar, yo‘qolmagan qoralama, sabab, eski versiya, takroriy so‘rov, muallif, faqat o‘qish huquqi, grant muddati, yopilgan chorak, audit xatosida rollback va 20:00 ni kesib o‘tish qamralgan. Baza bitta maktab cheklovi ham sinovda saqlandi.
- Yakuniy `npm run build`, `npm run typecheck` o‘tdi. `npm audit --audit-level=high`: **0 zaiflik**. Qo‘shilgan satrlarda xususiy kalit, baza URLsi yoki token andozasi topilmadi; bu to‘liq maxfiylik auditi o‘rnini bosmaydi.
- Alohida test bazasidagi sun’iy ma’lumot bilan haqiqiy Chromium: **1440 px va 390 px**; avtomatik saqlash, Enter/Tab, sabab bilan tuzatish, uzilgan so‘rovdan keyin qiymat va qayta urinish, saqlanmagan bahoda yon menyudan chiqishni bloklash, filtrli nazorat, alohida maktab choragi kartasi, ichki menyu va ota-ona izolyatsiyasi tekshirildi. O‘lchov: ball inputi 40 px, dars ustuni 70 px, qator 46 px. Skript xatosi kuzatilmadi. Qo‘shimcha yordamchi sinovda kutib qolgan CSRF so‘rovi ham bekor qilinishi va undan keyin baho POSTi yuborilmasligi tekshirildi.
- Sinov uchun oddiy ilova bazasi tozalanmadi; foydalanuvchining mavjud dizayn fayllari o‘zgartirilmadi. Bu lokal natijalar; GitHub Actions va production holati alohida tekshiriladi.

## PDF qo‘llanmani yangilash

Manba: `docs/BAHOLASH-SIYOSATI-QOLLANMA.md`; yig‘uvchi: `scripts/build-grading-guide.py`; tayyor fayl: `apps/api/resources/guides/baholash-siyosati.pdf`. Ixtiyoriy mualliflik muhiti Python + ReportLab + DejaVu Sans bilan `python scripts/build-grading-guide.py` orqali qayta yig‘adi. Oddiy `npm ci`, build va API ishida Python yoki yangi paket talab qilinmaydi. Deployda API `dist/` papkasi bilan birga `apps/api/resources/` ham olib o‘tilishi kerak. Bu yangilanish uchun migratsiya kerak emas.

## 2026-10-16 — jurnal kengligi, shu kungi tuzatish va siyosat qo‘llanmasi

- Jurnal mavjud kenglikni to‘ldiradi. 40 px ball inputi va 46 px qator saqlanadi; kelasi sanalar ko‘rinadi, yozish serverda ham yopiq.
- Biriktirilgan o‘qituvchining o‘z shu kungi faol bahosiga raqamli tuzatishi 20:00 gacha sababsiz bajariladi. Har bir qiymat, jumladan 8 → 88, auditda qoladi. Muallif, eski versiya, tarkib va ruxsat himoyalari saqlanadi. Bekor qilish/tiklash, izoh va kechki ruxsatli tuzatishlarda sabab talabi saqlanadi. Muddat va sababdan ozodlik tranzaksiya oxirida ham qayta tekshiriladi.
- Siyosat qalam belgisida formaga olinadi, saqlash yangi o‘zgarmas versiya yaratadi. Maktab yozish qulfi ostida yangi versiyaning saralash vaqti avvalgisidan kamida 1 ms keyin belgilanadi: bir xil yoki orqaga siljigan soatda ham UUID tasodifiyligi eng so‘nggi qoidani tanlamaydi. Auditdagi amal vaqti server soatidan alohida qayd etiladi. Mijoz `createdAt`ni yubora olmaydi.
- Bir xil soat va orqaga siljigan soat bilan parallel tahrir sinovi uch ketma-ket mustaqil ishga tushirishda o‘tdi. Bir so‘rov 201, eskirgan ikkinchisi 409; eski qoida o‘zgarmadi, yangi qoida va audit atomar saqlandi.
- 7 betlik PDF va Markdown manbasi qo‘shildi. Qo‘llanma o‘zbekcha shriftlar, jadval va hisoblash misollari bilan tekshirildi; JavaScript, ilova yoki tashqi bajariladigan amal yo‘q. Fayl ochiq statik papkada emas.
- 1440/390 px haqiqiy Chromium tekshiruvi: jurnal jadvali/o‘rovchisi 1332/1332 px; input 40 px, qator 46 px. 8 → 88 izohsiz saqlandi va ikkala qiymat auditga tushdi; kelasi sanalar yopiq, uzilgan so‘rovdan keyin qoralama/qayta urinish, siyosat formasi, yangi versiya, PDF va mobil ko‘rinish o‘tdi. Skript xatosi 0. Keyingi server versiya-tartibi tuzatishi shu API uchun alohida parallel/soat sinovlari bilan qayta tekshirildi.
- API/web build, TypeScript va `npm audit --audit-level=high` o‘tdi; auditda 0 zaiflik. Stage qilingan fayllar va brauzer artefaktlarida lokal maxfiy qiymatlar topilmadi. Faqat sun’iy test ma’lumotlari ishlatildi; mavjud maktab bazasi tozalanmadi va foydalanuvchining dizayn fayllari o‘zgartirilmadi.
- Oldingi umumiy yugurishda 5 000 guruh biriktiruvi saqlandi, ammo oxirgi roster sahifasi bir marta 500 qaytardi. Mustaqil takroriy hajm sinovi o‘tdi; saqlangan test ma’lumotlaridagi roster SQL tekshiruvi 171 ms bo‘ldi. Guruhlar kodi yoki vaqt limitlari o‘zgartirilmadi. Yakuniy to‘liq `npm test`: **362 ta alohida test, 11 ketma-ket bosqich, exit code 0; bajarilmagan test qolmadi**. Barcha to‘rtta hajm sinovi ham o‘tdi. 5 000 o‘quvchini tasdiqlash 2 853 ms, 5 000 guruh biriktiruvi 2 667 ms bo‘ldi; rosterning 200-sahifasi 5 000 ta jami yozuv, oxirgi 25 ta o‘quvchi va `hasNext=false`ni to‘g‘ri qaytardi. Bu lokal tekshiruv; GitHub Actions holati alohida ko‘riladi.


## Jurnal kataklari va direktor tuzatishi (2026-10-16)

- Shu kungi faol raqamli ballni Toshkent vaqti bilan 20:00 gacha tahrirlashda direktor va `canCorrect` vakolati berilgan yordamchidan ham sabab so‘ralmaydi. O‘qituvchi o‘zining biriktirilgan darsidagi o‘z bahosini tahrirlaydi. Boshqa yozuvga kirish, muallif, tarkib, versiya, yopilgan chorak va muddat tekshiruvlari saqlangan. Har bir 8 → 88 kabi o‘zgarish oldingi/yangi qiymat va haqiqiy aktyor bilan atomar auditga yoziladi. Bekor qilish/tiklash, izoh o‘zgarishi va muddatdan keyingi tuzatishlarda sabab talabi saqlanadi.
- Dars ustunlari taxminan 64 px, katak chegaralari och binafsha rangda; joriy kun ajralib turadi. Kenglik ortsa, haqiqiy sanalardan keyin bo‘sh kataklar qo‘shiladi: ularda sana, tugma yoki input yo‘q. Oxirgi ustun — server tasdiqlagan chorak o‘rtachasi; gorizontal siljitishda ham ko‘rinadi.
- Jurnal ichidagi balandlik cheklovi olib tashlangan. Barcha o‘quvchilar sahifada ochiq turadi; ko‘p sanalar bo‘lsa faqat gorizontal siljitish saqlanadi. Davomat va chorak/yillik natijalarning mavjud sahifalashi o‘zgarmagan.
- Har bir yuklash so‘rovi serverda alohida autentifikatsiya va qamrov tekshiruvidan o‘tadi. Keyingi sahifa rad etilsa, filtr almashtirilsa yoki qamrov/ro‘yxat o‘zgarishi aniqlansa, qisman aralash ro‘yxat ko‘rsatilmaydi. Ma’lumot brauzerning doimiy xotirasiga yozilmaydi.
- Shu o‘zgarish uchun `journal`, `journal-rules`, `quick-grades` va `journal-grid` sinovlari: **58/58**. Direktor/yordamchi 8 → 88, audit, eski versiya, kelasi sana, 20:00, muallif, CSRF, rol va qamrov cheklovlari; to‘liq ro‘yxat, bekor qilingan yuklash va ruxsat yo‘qolishi tekshirildi. Bu vazifada umumiy `npm test` qayta bajarilmadi.
- Yakuniy API/web build va TypeScript tekshiruvi o‘tdi; `npm audit --audit-level=high` — 0 zaiflik. Haqiqiy Chromium: 1440/390 px, direktor 8 → 88, ikkala audit qiymati, tarmoq uzilganda qoralama/qayta urinish va kelasi sana bloklanishi o‘tdi. 63 o‘quvchi: jadval balandligi va `scrollHeight` bir xil 2 966 px; qator 46 px, dars ustuni 64.59 px, input 38 px. 5 bo‘sh ustunda input/tugma yo‘q, oxirgi ustun o‘rtacha ball. Skript xatosi 0.
