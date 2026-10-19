# Direktor paneli — haqiqiy ko‘rsatkichlar va yakuniy tekshiruv

## Hisoblash qoidalari

- Sana va vaqt serverda `Asia/Tashkent` bo‘yicha aniqlanadi. Brauzer soati hisobni boshqarmaydi.
- Faol o‘quvchilar mavjud o‘quvchi kartalarining ACTIVE holatidan olinadi. Karta faol o‘quvchilar filtri bilan ro‘yxatni ochadi.
- Bugungi davomat = (keldi + kechikdi) / belgilangan dars-o‘quvchi yozuvlari. Sababsiz va sababli qoldirish maxrajga kiradi; UNKNOWN kirmaydi. Dars boshlangan bo‘lishi kerak. Belgilanmagan davomat **0% emas**: foiz o‘rnida `—` va yozuvlar soni ko‘rsatiladi.
- 7 kunlik grafik bugun va oldingi 6 kalendar kunni ko‘rsatadi. Belgilanmagan kunlar nol bilan almashtirilmaydi. Sinf tanlovi faqat grafikni o‘zgartiradi; maktabning bugungi umumiy kartasi o‘zgarmaydi. Ochilmagan darslarning o‘quvchilari davomat foiziga taxminan qo‘shilmaydi.
- To‘ldirilmagan jurnal — faol o‘quv yili boshlanganidan bugungacha vaqti tugagan, bekor qilinmagan darslardan jurnal ochilmaganlari va mavzusi bo‘shlari. Bahosiz katakning o‘zi kamchilik emas. Karta va hisobotdagi `To‘ldirilmagan jurnal` filtri bir xil qoidani qo‘llaydi.
- Darslar jadvaldan va saqlangan jurnal snapshotlaridan birlashtiriladi. Bir seriya/sana bir marta sanaladi; bir nechta sinf qatnashgan daraja guruhi takrorlanmaydi. Saqlangan tarix jadval tahriridan keyin qoladi. Ochilmagan reja darslari vaqt tartibi, chorak, fan rejasi va guruh amal qilish davrlari bilan cheklanadi.
- Bugungi darslar fan, vaqt, sinf/guruh, o‘qituvchi va xona bilan ko‘rsatiladi. Bekor qilingan dars chiqariladi. Dastlabki 50 ta ko‘rsatilsa ham umumiy son alohida yoziladi va to‘liq jadvalga havola bor.
- Muddati o‘tgan qarz — muddati bugundan oldin tugagan, chiqarilgan hisoblarning tuzatish va to‘lov taqsimotidan keyingi musbat qoldig‘i. Qoralama/bekor qilingan hisob kirmaydi; boshlang‘ich qarz kiradi. Bir hisob ortiqcha to‘langan bo‘lsa, boshqa hisob qarzidan ayirilmaydi. Keyingi sanali moliyaviy yozuvlar bugungi kesimga qo‘shilmaydi. Pul PostgreSQL NUMERIC va Decimal bilan ishlanadi.
- Qarz kartasi `OVERDUE` filtri bilan ayni o‘quvchilar hisoblarini ochadi. Ota-ona shu filtr orqali ham faqat moliyaviy kirish huquqi bor farzandlarini ko‘radi.
- Oylik sof tushum pul harakatlarining `cashDelta` yig‘indisi; boshlang‘ich qarz/avans tushum emas. Kutayotgan qaror va bajarilmagan tasdiqlangan so‘rovlar alohida sanaladi.

## Sozlamalar va bo‘limlar bog‘lanishi

Maktab sozlamalarida faol yil, bugungi ochiq chorak, sinf/fan/xona sonlari va vaqt tartibi yetishmaydigan sinflar ko‘rinadi. Tekshiruv sinfning smenasi, vaqt tartibining sanalari, umumiy yoki sinfga alohida biriktirilishi va haqiqiy slotlar mavjudligiga qaraydi. O‘qish kuni bo‘lmagan kun uchun ortiqcha ogohlantirish bermaydi; profil butun hafta bo‘yicha tekshiriladi. 5/6 kun va smenalarning vaqtlarini belgilash mavjud Dars jadvali bo‘limida bajariladi.

Bosh sahifa bo‘limlardagi ma’lumotlarni hisoblaydi; o‘qishda avtomatik dars ochmaydi, davomat/baho/to‘lov yoki maktab sozlamalarini yaratmaydi. Yil belgilanmagan holat alohida ko‘rsatiladi; moliyaviy qarzlar faol yil yo‘qligi sababli yashirilmaydi. 370 kundan katta faol yil hisobi va 1000 dan ortiq sinf katalogi aniq xato bilan cheklanadi, qisman hisob to‘liq deb berilmaydi.

Har 30 soniyada ko‘rinayotgan bosh sahifa yangilanadi. So‘rovlar ustma-ust yuborilmaydi; filtr o‘zgarsa eski javob qo‘llanmaydi. Serverdagi yangilanish vaqti ko‘rinadi. Ulanish xatosida eski ma’lumot yangidek ko‘rsatilmaydi.

## Xavfsizlik

`GET /dashboard/summary` va `GET /dashboard/readiness` faqat direktor uchun. Server sessiya muddati, faollik, rol, maktab va xavfsizlik versiyasini tranzaksiyada qayta tekshiradi. User → Session → School qulflash tartibi saqlangan. Natijalar keshga qo‘yilmaydi. Maktab yoki actor IDsi mijozdan olinmaydi; grafik sinfi faol yildagi tegishli sinf bo‘lishi kerak. SQL parametrli, javob maydonlari aniq tanlangan. Parol/xesh, TOTP, privateNote, davomat izohi yoki yashirin baho izohi bosh sahifaga berilmaydi.

O‘zgarishlar va eksportning mavjud audit/CSRF/rol qoidalari saqlangan. Oddiy bosh sahifa o‘qishi sun’iy audit o‘zgarishlari yaratmaydi. Mavjud import, jurnalning 20:00 chegarasi, moliya tasdiqlashi va sessiya bekor qilish himoyalari yakuniy regressiya sinovlariga kiradi.

## Qabul mezonlari

1. Bo‘sh maktab, faol yil yo‘qligi, hali boshlanmagan dars, kelajakdagi dars, bekor qilingan dars va Toshkent yarim tuni.
2. Hisobot bilan bir xil davomat; sinf filtri; ko‘p sinfli daraja guruhi; tarix saqlanishi; xususiy izohlar yo‘qligi.
3. Haqiqiy API bilan o‘quvchi va vasiy yaratish, sinfga qabul, moliyaviy vakolat, jurnal ro‘yxati, davomat/baho, siyosat, shartnoma, hisob chiqarish, qisman to‘lov va hisobni bekor qilish; dashboard va hisobot summalarini solishtirish.
4. 5/6 kunlik va turli smenali vaqt tartiblari; sinfga alohida profil; 40 daqiqalik tanaffus; o‘qish natijasida sozlamalar o‘zgarmasligi.
5. Anonim/noto‘g‘ri rol, eskirgan/bekor qilingan sessiya, begona maktab va sinf, ortiqcha so‘rov maydoni, ota-onaning boshqa bolasi, audit va ruxsatli eksport regressiyalari.
6. 5 000 o‘quvchili maktabda jamlanma javobning cheklangan hajmi; umumiy testlar, API/web build/typecheck va haqiqiy telefon/kompyuter brauzer sinovi.

Sinovlar faqat alohida lokal test bazasida sun’iy ma’lumotlar bilan bajariladi. Tekshirilgan natijalar PR va yakuniy hisobotda qayd etiladi. Migratsiya, paket yoki ish bazasini qayta yaratish talab qilinmaydi.

## Tasdiqlangan natijalar

2026-10-19 tekshiruvida umumiy `npm test` **479 ta alohida testni 11 ketma-ket bosqichda** bajardi; yakunda bajarilmagan test yo‘q. Hisobot va yangi direktor oqimining **27 ta sinovi** alohida ham o‘tdi. Avvalgi 5 000 o‘qituvchi importi, 5 000 o‘quvchi importi va guruhlarga taqsimlash hamda 720 dars nusxalash vaqt limitlari oshirilmadi. API/web typecheck va production build o‘tdi. `npm audit --audit-level=high` **0 zaiflik** qaytardi.

Haqiqiy Chromium + production web + lokal API + sun’iy test bazasida oltita guruh sinov o‘tdi: bazadagi davomat, 2 turdagi to‘ldirilmagan jurnal, qisman to‘langan qarz va kutayotgan qaror; grafikdagi haqiqiy sanalar/sinf filtri; barcha uchta ko‘rsatkichning tegishli filtrlangan sahifasi; sozlamalar va kompyuter/390px telefon ko‘rinishi; xatoda oldingi natija va ogohlantirish; anonim va direktor bo‘lmagan rollarning rad etilishi. Brauzer runtime xatosi kuzatilmadi.
