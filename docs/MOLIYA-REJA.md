# Moliya — ishlash tartibi va dizayn taklifi

**Yangilanish (2026-11-07):** amaldagi olti menyu va 18 ekran [MOLIYA-DIZAYN.md](MOLIYA-DIZAYN.md)da. Quyidagi matn dastlabki arxitektura qaydi; yangi qo‘llanma ustuvor.

Sana: 2026-10-17. Holat: boshlang‘ich kelishuv va arxitektura qaydi. Foydalanuvchi ishni boshlashga ruxsat bergan. Amalga oshirilgan ishlash tartibi [Moliya qo‘llanmasi](MOLIYA-QOLLANMA.md)da, haqiqiy tekshiruvlar esa [tekshiruv qaydi](MOLIYA-TEKSHIRUV.md)da keltiriladi.

Manbalar: [TZ 16–18-bo‘limlari](TZ-v1.1.md), [xavfsizlik siyosati](XAVFSIZLIK.md), [ishlab chiqish rejasi](ISHLAB-CHIQISH-REJASI.md).

## 1. Tekshirilgan boshlang‘ich holat

- Moliya menyusi mavjud, ammo tarif, shartnoma, hisob, to‘lov, taqsimlash va qaytarish uchun biznes jadvallari/API hali yo‘q.
- Buxgalter roli, login/TOTP va sessiya asosi mavjud; buxgalter kabineti hozir tayyorlanayotgan bo‘lim sifatida ko‘rsatiladi.
- O‘quvchi–vasiy bog‘lanishida `financialAccess` mavjud. Ota-onaga moliyaviy kirish shunchaki vasiy ekanligidan kelib chiqmaydi.
- Akademik jurnal uchun mavjud yordamchi huquqi moliyaga avtomatik ruxsat bermaydi.
- Hozirgi joylashtirish — bitta maktab uchun bitta baza; keyingi filiallar alohida baza bilan. Har bir obyektning maktabga tegishliligi serverda baribir tekshiriladi.

## 2. Avval kelishilgan qoidalar

- To‘lov oylik; narx va istisnolarni rahbariyat belgilaydi.
- Standart oxirgi to‘lov kuni — oyning 5-sanasi; maktab sozlay oladi. Kechikish 6-sana 00:00 dan, Toshkent vaqti bilan hisoblanadi. Oyda tanlangan kun bo‘lmasa, oxirgi kun olinadi.
- Jurnaldagi 20:00 chegarasi moliyaga tatbiq etilmaydi.
- Oy o‘rtasida kelish/chiqish yoki kelmaslik uchun summa rahbariyat tasdiqlagan istisno orqali belgilanadi; avtomatik kunbay qayta hisoblash joriy qilinmaydi.
- Mavjud shaxsiy akkauntlar ishlatiladi. Direktor va buxgalter uchun TOTP saqlanadi.

## 3. Menyu va ekranlar

Moliya ichida beshta menyu taklif qilinadi:

| Menyu | Vazifa |
|---|---|
| Umumiy ko‘rinish | Oy hisoblari, shu oyda tasdiqlangan tushum, tanlangan sanadagi qarz va ishlatilmagan avans; tasdiq kutayotgan ishlar |
| O‘quvchi hisoblari | O‘quvchi, moliyaviy vakolatli to‘lovchi, shartnoma, oylik hisoblar, tuzatishlar, qarz va avans tarixi |
| To‘lovlar | To‘lov qabul qilish, hujjat/reference, taqsimlash, kvitansiya, xato yozuvni bekor qilish va pul qaytarish so‘rovlari |
| Tarif va chegirmalar | Xizmatlar, narx versiyalari, individual chegirma/bepul o‘qish, to‘lov siyosati |
| Tasdiqlar | Direktor uchun taklifni ko‘rish, oldingi/yangi summani solishtirish, tasdiqlash yoki sabab bilan rad etish |

Moliyaviy hisobotlar mavjud umumiy Hisobotlar menyusining tegishli bo‘limiga ulanadi.

Dizayn: oq kartalar, maktab brend rangi, ixcham qatorlar, aniq summa ustunlari. Yuqorida yil/oy va sinf filtri, qidirish va asosiy amal turadi. Rangga qo‘shimcha ravishda “To‘liq”, “Qisman”, “Muddati o‘tgan”, “Avans”, “Bepul” matnlari ishlatiladi. Telefonda jadval kartalarga moslashadi. Foydalanuvchi bitta ro‘yxat ichida yana vertikal skrol bilan ishlashga majbur qilinmaydi; katta moliyaviy ro‘yxatlar aniq sahifalanadi.

Ko‘rsatkichlar bir xil hisoblash bazasiga ega deb ko‘rsatilmaydi: oy uchun chiqarilgan hisoblar, oyda tushgan pul va ma’lum sanadagi qoldiq alohida nomlanadi. Avvalgi qarz uchun tushgan pul yangi oy hisobidan yashirin ayrilmaydi.

## 4. Kundalik ish jarayoni

1. Direktor tarif va amal qilish sanasini belgilaydi. O‘zgarish yangi versiya bo‘ladi; eski chiqarilgan hisoblar o‘zgarmaydi.
2. O‘quvchiga to‘lovchi, shartnoma davri, xizmat, tarif, tasdiqlangan chegirma va to‘lanadigan oylar belgilanadi.
3. Buxgalter oy hisoblarining qoralamasini tayyorlaydi. Yetishmayotgan tarif/shartnoma va takroriy davrlar aniq ko‘rsatiladi. Faqat tekshirilgan qoralamalar chiqarilgach qarzga kiradi.
4. To‘lov qabul qilishda o‘quvchi tanlanadi; qarzi, avansi va hisoblari ko‘rinadi. Summa, usul, sana va zarur reference kiritiladi. Eng eski qarzga taqsimlash tavsiya qilinadi; foydalanuvchi ko‘rib tasdiqlaydi.
5. To‘lov, hisobga taqsimlash, avans va audit bir tranzaksiyada saqlanadi. Tasdiq kelmaguncha interfeys saqlandi deb ko‘rsatmaydi.
6. Yagona raqamli ichki kvitansiya ruxsatli PDF sifatida olinadi. Bu fiskal chek o‘rnini bosadi deb ko‘rsatilmaydi.
7. Davr yakunida hisoblar, to‘lovlar, tuzatishlar va qoldiqlar solishtiriladi. Yopilgan davrga oddiy orqa sana bilan yozish bloklanadi; qayta ochish alohida vakolat, sabab va audit bilan amalga oshadi.

## 5. Hisob-kitob misoli

| Amal | Hisob qarzi | Ishlatilmagan avans |
|---|---:|---:|
| 2 000 000 so‘m tarif, 10% chegirma; hisob chiqarildi | 1 800 000 | 0 |
| 1 000 000 so‘m tasdiqlangan to‘lov hisobga taqsimlandi | 800 000 | 0 |
| Yana 1 000 000 so‘m tushdi; hisobga 800 000 taqsimlandi | 0 | 200 000 |
| Oxirgi to‘lov xato bo‘lib, to‘liq bekor qilish tasdiqlandi | 800 000 | 0 |

- Qarz va avans alohida ko‘rsatiladi. Ikki farzand o‘rtasida pul avtomatik ko‘chmaydi.
- 100% bepul xizmatda asos va tasdiq saqlanadi, qarz va qarzdorlik eslatmasi yaratilmaydi.
- Qisman chegirmada qolgan summa to‘lanadi; odatiy muddat yoki tasdiqlangan individual muddat qo‘llanadi.
- Tarif, chegirma yoki shartnomani tugatish oldingi qarz va to‘lov tarixini yo‘qotmaydi.

## 6. Xato to‘lov va haqiqiy pul qaytarish

- Xato yozuvni bekor qilish bog‘langan qarshi operatsiya orqali amalga oshadi. Dastlabki yozuv va taqsimlash tarixi qoladi; bu pul amalda qaytarildi degani emas.
- Haqiqiy pul qaytarish alohida so‘rov, tasdiq va bajarilganlik hujjatiga ega. Tasdiqlashning o‘zi pul qaytarilgan deb hisoblanmaydi.
- Qisman qaytarish mumkin. Boshqa qaytarishlar va bekor qilishlar hisobga olinib, mavjud qaytariladigan summadan oshish bloklanadi.
- Qaytarish hisobni avtomatik yo‘qotmaydi; qarzga ta’siri bog‘langan tasdiqlangan tuzatish bilan belgilanadi.
- So‘rovning summasi yoki mazmuni o‘zgarsa, oldingi tasdiq bilan bajarish mumkin emas.

## 7. Vakolatlar taklifi

| Rol | Ruxsat |
|---|---|
| Direktor | Tarif/siyosat, individual istisno, yakuniy moliyaviy tasdiq, davrni yopish/qayta ochish, hisobot va audit |
| Buxgalter | Minimal o‘quvchi/to‘lovchi ma’lumoti, shartnoma/qoralama hisob, tasdiqlangan narxni qo‘llash, to‘lov va ruxsatli hisobot; narx/chegirma/qaytarishni o‘zicha tasdiqlamaydi |
| Yordamchi | Alohida moliyaviy permission bilan kundalik amallar; direktor eksklyuziv huquqlari avtomatik berilmaydi |
| Ota-ona | Faqat faol tasdiqlangan vasiy bog‘lanishi va `financialAccess` bo‘lgan farzandining ruxsatli hisob/to‘lovlari |
| O‘qituvchi va o‘quvchi | Oila moliyasi, shartnoma narxi, qarz, kvitansiya va moliyaviy eksportga kirish yo‘q |

Mavjud yordamchi akkauntlarga migratsiya orqali yashirin moliyaviy ruxsat berilmaydi. Direktor standart moliyaviy to‘plamni ko‘rib aniq qo‘llaydi; individual cheklovlar saqlanadi.

## 8. Texnik va xavfsizlik mezonlari

- PostgreSQL/Prisma asosiga qo‘shimcha migratsiyalar: xizmat, tarif versiyasi, shartnoma versiyasi, chegirma, hisob/qator/tuzatish, to‘lov/taqsimlash/qarshi yozuv, qaytarish, boshlang‘ich qoldiq, tasdiq, moliyaviy permission va takroriy so‘rov yozuvi.
- Pul `NUMERIC` / `Decimal` sifatida hisoblanadi; APIga aniq o‘nlik satr yuboriladi. `float` orqali balans hisoblanmaydi. Taklif: saqlash `Decimal(14,2)`, qator yakuni 0,01 so‘mgacha matematik yaxlitlanadi; ortiqcha kasrli kiritma jim kesilmaydi.
- Tasdiqlangan moliyaviy yozuvlar izsiz UPDATE/DELETE bilan o‘zgartirilmaydi. Amaldagi holat faqat nazoratli tranzaksiya va bog‘langan yozuvlar bilan yuritiladi.
- Takroriy bosish va tarmoq qayta yuborishlari bitta natijani beradi. Bir xil takroriy so‘rov kaliti bilan boshqa mazmun yuborish rad etiladi.
- Parallel to‘lov/taqsimlash/qaytarishlar ostida ham pul va qarz limiti saqlanadi; zarur yozuvlar tranzaksiyada bloklanadi. Baza noyob cheklovlari takroriy oylik hisob va operatsiyani ushlaydi.
- Har bir API, qidiruv, hisoblagich, eksport va PDFda joriy sessiya, rol, permission, maktab, o‘quvchi va tegishli yozuv doirasi serverda tekshiriladi. Huquq olib tashlansa ochiq sahifadagi yangi amal ham rad etiladi.
- Faqat zarur maydonlar qaytariladi. Buxgalterga baholar, tibbiy qaydlar, parol yoki vasiy akkaunti siri berilmaydi.
- Shartnoma fayli va kvitansiya ommaviy `public` papkasida saqlanmaydi. Yuklangan hujjatlar alohida private tekshiruvdan o‘tadi; tekshirilmagan fayl berilmaydi.
- CSV/XLSX/PDF eksportlar permission, qamrov va auditga ega; formula injection va ortiqcha resurs sarfi cheklanadi.
- CSRF va mavjud sessiya/TOTP himoyalari saqlanadi. Oddiy loglarda to‘liq moliyaviy so‘rov/javoblar yoki sirlar chiqarilmaydi.
- Boshlang‘ich qarz/avans soxta to‘lov bilan emas, alohida asosli va tasdiqlangan operatsiya bilan kiritiladi.
- Maktabning haqiqiy moliyaviy ma’lumotlari sun’iy sinov uchun ko‘chirilmaydi. Production ma’lumotlari bilan avtomatik sinov yoki reset bajarilmaydi.

## 9. Sinov va qabul

1. Tarif versiyasi, chegirma, bepul xizmat, oy oxiri, muddat, qoralama/chiqarilgan hisob va yuqoridagi aniq misol.
2. Takroriy bosish, javob yo‘qolgandan keyingi qayta so‘rov, bir kalit/boshqa mazmun, parallel taqsimlash va ortiqcha qaytarish.
3. Audit xatosida pul, taqsimlash va hisob holatining to‘liq rollbacki.
4. Anonim, noto‘g‘ri rol, boshqa farzand/obyekt IDsi, bekor qilingan moliyaviy kirish, ortiqcha maydon va CSRF.
5. Ruxsatsiz PDF/eksport, faqat zarur maydonlar, zararli hujjat va yopilgan davrga noqonuniy yozish.
6. Direktor va buxgalter oqimlari, qisman to‘lov, avans, xato yozuvni bekor qilish, qaytarish, davr yakuni va qoldiqni qayta solishtirish.
7. Kompyuter/telefon ko‘rinishi, xatoda kiritma saqlanishi, klaviatura bilan ishlash, loading/bo‘sh/xato holatlari.
8. Build, TypeScript, tegishli testlar va dependency tekshiruvi. Ishlayapti degan xulosa faqat bajarilgan sinov dalillari bilan beriladi.

## 10. Amalga oshirish tartibi

1. Hisoblash/vakolat shartnomasi, qo‘shimcha baza sxemasi, audit va takroriy/parallel operatsiya himoyasi.
2. Tarif/chegirma/shartnoma, qoralama hisob va chiqarish, qoldiqni qayta solishtirish.
3. To‘lov/taqsimlash/avans/kvitansiya, direktor va buxgalter ekranlari.
4. Tasdiqlar, tuzatish, xato yozuvni bekor qilish, pul qaytarish va boshlang‘ich qoldiq.
5. Yopish/qayta ochish, hisobot/eksport, ota-ona moliyaviy qamrovi va yakuniy funksional/xavfsizlik tekshiruvlari.

Har bir ichki qadam tekshiriladigan natija beradi; yuqoridagi imkoniyatlar yakuniy kelishilgan bo‘limning tarkibidir.

## 11. 2026-10-17 da tasdiqlangan qarorlar

- Yakuniy chegirma, chiqarilgan hisobni kamaytirish va pul qaytarish tasdig‘i — faqat direktor.
- Bir xizmatdagi individual chegirmalar — bir vaqtda bitta faol chegirma.
- To‘lanadigan oylar shartnomada tanlanadi; yozgi oylar avtomatik pulli yoki bepul deb olinmaydi.

## 12. Qolgan takliflar va qamrov
- Pul aniqligi: taklif — hisob qatori 0,01 so‘mgacha; ko‘rsatish/chekda ham haqiqiy aniq summa saqlanadi.
- Qarzdorlik akademik jurnal va davomatni avtomatik yopmaydi — taklif.
- Birinchi bosqichdagi qo‘lda naqd/bank/terminal qaydi bankka pulni o‘zi yubormaydi. Click/Payme va fiskal integratsiya alohida keyingi kelishuv.

Ochiq bandlar ushbu hujjat yozilgani yoki namuna ekrani tayyorlangani bilan avtomatik tasdiqlanmaydi.


## 13. Ushbu rejalashtirish bosqichida bajarilgan tekshiruv

- Mavjud Prisma sxemasi, buxgalter kabineti, yordamchi jurnal permissionlari, vasiydagi `financialAccess` va TZ moliya qoidalari o‘qildi.
- Sun’iy ma’lumotli alohida HTML dizayn namunasi 1440/390 px haqiqiy Chromiumda tekshirildi: menyular, o‘quvchi tafsiloti, to‘lov oynasi va tasdiq oynasi ochildi; sahifa kengligi oshib ketmadi, JavaScript xatosi kuzatilmadi.
- Bu bosqichda ishlab turgan ilova kodi, baza sxemasi va real ma’lumotlar o‘zgartirilmadi. Migratsiya, pul operatsiyasi yoki moliyaviy funksional/xavfsizlik testi bajarilmadi; yuqoridagi 9-bo‘lim implementatsiyaning qabul mezonidir.

## 14. Implementatsiya qamrovi

Besh menyu, direktor/buxgalter/yordamchi/ota-ona qamrovi, Decimal(14,2), tarif/shartnoma versiyalari, qoralama/chiqarilgan hisob, individual chegirma, tasdiqlangan va qoralama to‘lov, taqsimlash/avans, PDF kvitansiya, tasdiq/qaytarish/qarshi yozuv, dastlabki qoldiq, davr yopish/qayta ochish, sahifalangan ro‘yxat va XLSX sahifa eksporti yozildi. Tarif shu oyning o‘zida ham yangi versiya bilan tuzatiladi; eski chiqarilgan hisob saqlanadi. Qatorning yakuniy summasi 0,01 UZSgacha ROUND_HALF_UP bilan yaxlitlanadi.

Imzolangan shartnoma faylini yuklash ushbu implementatsiyada yo‘q: raqamli shartnoma shartlari va versiyalari saqlanadi. Onlayn provayder va fiskal integratsiya ham keyingi bosqich. Tarif/narx qoidasi APIlari, UI va SQL cheklovlari tekshiruv dalillari bilan birga ko‘rib chiqiladi; hujjatning o‘zi production tayyorlik kafolati emas.
