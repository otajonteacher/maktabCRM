# Sinflar va Excel importi

Sinflar sahifasi faol o‘quv yilini maktab sozlamalaridan oladi. Yangi sinfda bosqich 1, sig‘im 24, smena to‘liq kun, til o‘zbek va holat faol. Server har bir bosqich uchun keyingi bo‘sh belgini tanlaydi (A…Z, AA…ZZZ) va kodni bosqich + belgidan yaratadi. Parallel so‘rovlar maktab blokirovkasi ostida bajariladi. Arxivlangan sinf belgisi qayta ishlatilmaydi.

Sinf rahbari maydoni akkaunt yoki qo‘shimcha kirish huquqi bermaydi; amaldagi server ruxsat nazorati saqlanadi.

Ro‘yxat serverda bosqichning son qiymati, belgi va barqaror ID bo‘yicha o‘sish tartibida beriladi: 1A, 1B, 2A … 10A, 11A. Bu tartib qidiruv, filtr va keyingi sahifalarda ham saqlanadi. Kursor faqat shu maktab va shu filtrdagi sinfga tegishli bo‘lishi mumkin. Jadval uzun rahbar ismlarini qatorga o‘rab chiqaradi; kichik ekranda kartali ko‘rinishga o‘tadi va ikkala amal ikoni saqlanadi.

Tahrirlash yonidagi o‘chirish ikoni faqat ishlatilmagan sinfni butunlay o‘chirish uchun. Direktor kod, sabab va joriy versiya bilan tasdiqlaydi. Joriy, oldingi yoki kelgusi o‘quvchi biriktirishlari, fan rejasi, qo‘ng‘iroq profili, jurnal, imtihon yoki import bog‘lanishi mavjud sinf o‘chirilmaydi. Yakunlangan/arxivlangan yil sinflari ham saqlanadi. Server maktab, rol, sessiya, CSRF va Originni tekshiradi; bazada tashqi kalitlar va yil himoyasi qayta tekshiriladi. Runtime akkaunt umumiy DELETE huquqini olmaydi; tor doiradagi `settings_delete_class` funksiyasidan foydalanadi. O‘chirish va `CLASS_DELETED` auditi atomar; audit xatosi sinfni qaytaradi. Haqiqatan o‘chirilgan bo‘sh sinfning belgisi yana tanlanishi mumkin.

Xona va rahbar ixtiyoriy; yangi biriktirishlar shu maktabning faol xonasi va faol o‘qituvchisidan tanlanadi. Kichik xona biriktirishni to‘xtatmaydi, formada va importda ogohlantirish chiqaradi. Dars jadvalidagi sig‘im/to‘qnashuv tekshiruvlari o‘zgarmaydi. Arxivlash o‘quvchi va qabul tarixini o‘chirmaydi; davom etayotgan fan rejasi oldin yakunlanishi kerak. Sig‘im mavjud va rejalashtirilgan o‘quvchilar sonidan kamaytirilmaydi.

## Excel

“Excel’dan import” tugmasi sahifa ichidagi import maydonini ochadi va unga skroll qiladi. Shablonning faqat `Malumotlar` varag‘i o‘qiladi, `Namuna` varag‘i import qilinmaydi. 5 MiB va 500 qator chegarasi bor. Barcha kataklar matn bo‘lishi kerak.

| Ustun | Talab |
| --- | --- |
| Sinf bosqichi | Majburiy, 1–11 |
| Sinf belgisi | Majburiy, A–ZZZ lotin harflari |
| Sig‘imi (24) | Ixtiyoriy, bo‘sh bo‘lsa 24; 1–500 |
| Smena | Majburiy: to‘liq kun / 1-smena / 2-smena |
| Xona kodi | Ixtiyoriy, faol xona kodi |
| O‘qituvchi kodi | Ixtiyoriy, faol o‘qituvchining xodim kodi |
| Ta’lim tili | O‘zbek (standart), rus, ingliz, chet tili |
| Holati | Faol (standart), arxivlangan |

O‘quv yili va sinf kodi import ustunlari emas. Matndagi talabga muvofiq belgi va smena majburiy, rasmning ixtiyoriy maydonlar haqidagi yozuvlaridan shu jihatdan farq qiladi.

Yangi qator — yashil, mavjud sinf — sariq, xato — qizil. Bu fonlar fanlar va xonalar importida ham ishlaydi. Mavjud sinf o‘zgarmaydi. Fayl ichidagi takrorlar xato; tasdiqlanganda faqat yangi, to‘g‘ri qatorlar atomar saqlanadi. Xatolar Excelga yuklab olinadi.

Import direktor, maktab va uni yaratgan sessiyaga bog‘langan, 30 daqiqa amal qiladi. Qat’iy ZIP/XML worker formulalar, makroslar, tashqi bog‘lanishlar va yashirin tuzilmalarni rad etadi. Tasdiqlashda faol yil, kodlar va biriktirishlar qayta tekshiriladi. O‘zgarish bo‘lsa qayta yuklash talab qilinadi. Audit muvaffaqiyatsiz bo‘lsa sinflar va import holati birgalikda qaytariladi. Takroriy tasdiqlash yangi sinf yaratmaydi.

`202610230002_class_archive_history` arxivlashda o‘quvchi tarixini saqlashga ruxsat beradi; joriy va kelgusi sig‘im nazorati o‘z kuchida qoladi.

## Moslik va migratsiya

`202610230001_class_management` mavjud sinflar, kodlar va tarixni qayta yozmaydi. Tilga UZ standarti, ixtiyoriy sinf rahbari va maktab bilan kompozit tashqi kalit qo‘shiladi. Yil + bosqich + registrga bog‘liq bo‘lmagan belgi uchun bazada noyob indeks mavjud; smena alohida dublikat yaratishga asos bo‘lmaydi.

Agar eski bazada turli smenalarda bir xil yil/bosqich/belgi bor bo‘lsa, indeks migratsiyasi to‘xtaydi. Avtomatik o‘chirish yoki qayta nomlash bajarilmaydi; bunday ma’lumotni alohida ko‘rib chiqish kerak.

Yangi UI `/academic/classes/managed` va `/:id/managed`dan foydalanadi: kod va yil mijozdan qabul qilinmaydi. Eski API shartnomalari va avvalgi sinf kodlari moslik uchun saqlangan; ularga ham yangi noyob indeks amal qiladi. Mavjud sinfning bosqichi/belgisi o‘zgarmasa eski kodi saqlanadi.

## Tekshiruvlar

`npm run build`, `npm run typecheck`, `npm test`. Yangi integratsion testlar `tests/director.test.ts`dagi “managed classes and safe Excel class import” to‘plamida; XLSX shabloni va xavfli fayl chegaralari `tests/class-xlsx.test.ts`da.

To‘liq test runneri barcha topilgan testlarni 11 ketma-ket bosqichda bajaradi va har biri o‘tmaguncha muvaffaqiyat qaytarmaydi. Alohida bosqichdagi filtrlangan testlar yakuniy hisobda o‘tkazib yuborilmaydi. Joriy commitning build, typecheck, to‘liq test va audit natijalari [PR #59 tekshiruvlarida](https://github.com/otajonteacher/maktabCRM/pull/59/checks) ko‘rsatiladi.

1440 va 390 px brauzer tekshiruvida sun’iy API javoblari bilan standart qiymatlar, bosqich/belgi yangilanishi, xona ogohlantirishi, server boshqaradigan maydonlar va uch rangli import ko‘rildi. Haqiqiy API xatti-harakati yuqoridagi integratsion testlarda alohida tekshirildi.

## CI arxivlash shartnomasi tuzatishi

Eski regressiya testi bazadan o‘quvchisi bor sinfni arxivlashni rad etishni kutgan. Bu kutish yangi arxivlash talabiga zid edi. Test endi oxirgi o‘rin uchun parallel qabul, API va bazada haqiqiy o‘quvchilar sonidan past sig‘imni rad etish, boshqariladigan API orqali arxivlashdagi o‘zgarmagan qabul tarixi/audit hamda bo‘sh o‘rin bo‘lsa ham arxiv sinfga yangi qabulni rad etishni tekshiradi. Eski API shartnomasi alohida tekshiriladi; test yoki tranzaksiya limitlari o‘zgartirilmagan.

Next.js 16.4.0 o‘rniga xavfsizlik patchi 16.4.2 pin qilindi va lockfile yangilandi. Shu patch bilan `npm audit --json`: barcha darajalarda 0 ta ma’lum paket zaifligi.

Importdagi holat, xona turi, smena va til faqat lug‘atning o‘zida ruxsat etilgan qiymat bo‘lsa qabul qilinadi. `constructor` kabi JavaScript prototipidan meros bo‘ladigan nomlar qiymat hisoblanmaydi: qator `ERROR` bo‘ladi va tasdiqlanmaydi. `tests/reports.test.ts` hamda `tests/director.test.ts`dagi ikki HTTP/XLSX regressiya testi bu qiymatlarni yuborib, xatoli preview, tasdiqlashni rad etish va biznes ma’lumotlari o‘zgarmaganini tekshiradi.
