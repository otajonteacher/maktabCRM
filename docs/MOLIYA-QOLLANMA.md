# Moliya bo‘limi

2026-11-07. Oltita asosiy menyu, 18 dizayn ko‘rinishi va amaldagi moliyaviy hisob birlashtirilgan. Ekranlar xaritasi: [MOLIYA-DIZAYN.md](MOLIYA-DIZAYN.md).

## Dastlabki sozlash

1. Direktor **Moliya holati → Kassa / bank hisobi** orqali haqiqiy hisobni ochadi. Boshlang‘ich mablag‘ va uning sanasi kiritiladi; bu yangi tushum emas. Hozir bitta maktab va UZS ishlaydi. Mavjud bo‘lmagan filial yoki kurs qo‘shilmaydi.
2. **Tariflar va chegirmalar → Xizmat yaratish**, keyin **Yangi tarif**: xizmat, sinf bosqichlari, oylik narx, boshlanish va ixtiyoriy tugash oyi. Yangi narx yangi versiya bo‘ladi. Chiqarilgan hisoblar saqlangan narxida qoladi; eskirgan qoralama qayta tayyorlanadi.
3. To‘lov muddati umumiy sozlanadi, standart 5-kun. Qarz keyingi kun 00:00 dan Asia/Tashkent bo‘yicha muddati o‘tgan hisoblanadi. Muddati hali kelmagan majburiyat bundan alohida.
4. Kassir — faol CASHIER xodim profili va ASSISTANT akkaunti. Direktor unga aniq kassa/bank hisoblarini biriktiradi yoki huquqini qaytaradi. Umumiy eski yordamchi moliya huquqi kassir qamrovini kengaytirmaydi.
5. Billing amallaridagi to‘lovchi faol va tasdiqlangan `financialAccess` vasiylik bog‘lanishiga ega bo‘lishi kerak. Vasiylikning o‘zi moliyaviy kirish bermaydi. Direktor va buxgalterning TOTP himoyasi saqlanadi.

## Shartnoma → hisob → to‘lov

**Shartnomalar va hisoblar → Yangi shartnoma**: o‘quvchi, o‘quv yili, moliyaviy vakolatli to‘lovchi, xizmatlar va to‘lanadigan oylarni tanlang. To‘lov jadvali va jami narx yon tomonda hisoblanadi. Yozgi oylar avtomatik qo‘shilmaydi. Individual to‘lov kuni ixtiyoriy. Bir xil xizmat va oyga ikki faol shartnoma yaratilmaydi.

Shartnomalarni belgilang → **Oy hisobini tayyorlash**. **Hisoblar** tabida qoralamalarni tekshiring → **Hisoblarni chiqarish**. Qoralama qarz emas. Chiqarilgan hisob qarzga kiradi; tarif, shartnoma yoki chegirma tahriri uni yashirin qayta yozmaydi. Amaldagi shartnoma ayni vaqtda qarzdor bo‘lishi mumkin: ikki holat alohida ko‘rsatiladi.

**To‘lovlar → To‘lov qabul qilish**: o‘quvchi, to‘lovchi, summa, haqiqiy sana/usul va mos kassa/bank hisobini tanlang. Yonida qarz, avans va hisoblarga taqsimot ko‘rinadi. **Qarz bo‘yicha taqsimlash** taklifi tekshirilgach saqlanadi. Naqd kassa va bank usullari aralashtirilmaydi. Hisob ochilishidan oldingi yoki kelgusi sanaga pul yozilmaydi.

Qisman to‘lov hisobni ochiq qoldiradi. Taqsimlanmagan ortiqcha pul avansdir; keyin o‘quvchi kartasidan taqsimlanadi. Moliyaviy karta hisoblangan, hisoblarga to‘langan, qarz va avansni alohida ko‘rsatadi. To‘lovning hammasi tushum, faqat hisoblarga biriktirilgani o‘sha hisobning to‘langan summasidir.

Misol: 2 000 000 so‘mga 10% chegirma → 1 800 000 hisob. Avval 1 000 000 to‘lansa qarz 800 000. Yana 1 000 000 tushib, 800 000 taqsimlansa qarz 0, avans 200 000.

Ichki PDF kvitansiya va moliyaviy karta himoyalangan API orqali olinadi. **Kvitansiya fiskal chek emas.** Eski to‘lovlarning hisob biriktirilmagan sof summasi dashboardda aniq nom bilan alohida ko‘rsatiladi va umumiy balansga kiradi.

## Xarajatlar va budjet

Direktor oylik budjetni toifa bo‘yicha belgilaydi. Faol xodim o‘z xarajat so‘rovini yaratadi: toifa, oluvchi, summa, hisob, sana, sabab va ixtiyoriy PDF/JPEG/PNG hujjat (2 MiB gacha). Fayl mazmuni sanitizatsiya qilinadi va shifrlanadi; begona hujjatni biriktirish yoki ochish rad etiladi. Biriktirilmagan eski fayllar keyingi yuklashlarda tozalanadi; tarixga bog‘langanlari saqlanadi.

**Qoralama → Tasdiqlashga yuborish → Direktor qarori → Haqiqiy to‘lov**. Tasdiqlangan so‘rovning o‘zi balansni kamaytirmaydi. Buxgalter yoki direktor **To‘langanini qayd etish** bilan haqiqiy sana va hujjat raqamini kiritadi. Tasdiqlangan hisobni almashtirish mumkin emas; pul yetarliligi qayta tekshiriladi. Qaytarilgan so‘rov sabab bilan qayta tahrirlanadi.

Budjet va sarf bir xil oy/toifa bo‘yicha ko‘rsatiladi. Haqiqiy sarf to‘lov sanasi bo‘yicha, to‘lanmagan so‘rov esa rejalangan sana bo‘yicha ro‘yxatga kiradi. Qidiruv budjetning oylik sarfini kamaytirib ko‘rsatmaydi.

## Ish haqi

Faqat direktor va buxgalter ko‘radi. Asosiy haq doimiy stavka sifatida amal boshlanish oyidan bir marta belgilanadi va keyingi oylarga olinadi. Har oy faqat tegishli qo‘shimcha haq va asosli ushlanmalar kiritiladi. Shu oy ishlagan barcha xodimlarda stavka bo‘lishi kerak; yetishmayotgan stavka yashirin nol bilan almashtirilmaydi.

**Hisoblash → Tekshirish → Tasdiqlashga yuborish → Direktor tasdig‘i → Haqiqiy to‘lov → Davrni yopish**. KPI bonusi faqat buxgalter qabul qilgan, amaldagi yopiq KPI yakunining summasi belgilangan tavsiyasidan olinadi. Bitta tavsiya boshqa oyda ikkinchi marta ishlatilmaydi. Stavka, xodimlar ro‘yxati yoki KPI yakuni o‘zgarsa, eski hisob qayta hisoblanishi kerak.

Tasdiqdan keyin summalar tahrirlanmaydi. Direktor sabab bilan to‘lanmagan hisobni qayta ochadi. To‘langan va yopilgan ish haqini qayta ochish faqat yopilish holatini qaytaradi; ikkinchi pul chiqimi yaratilmaydi. Ish haqi XLSX/PDF eksportida qo‘shimcha haq, KPI va ushlanma ham chiqadi.

## Chegirma, qaytarish va tuzatish

Chegirma foiz yoki qat’iy summa, xizmat, o‘quvchi shartnomasi va oylar bo‘yicha beriladi; yonida oldingi/chegirma/yakuniy narx ko‘rinadi. Hozirgi birlashtirish qoidasi aniq: **bitta xizmat va davrga bitta faol chegirma**. Ustma-ust chegirma rad etiladi. Direktor bevosita tasdiqlaydi, buxgalter tasdiq so‘raydi.

To‘lov tafsiloti → **Qaytarish so‘rovi** → summa/sabab → direktor tasdig‘i → **Pul qaytarilganini qayd etish**. Qaytarish dastlabki to‘lov va uning hisobiga bog‘lanadi. Tasdiq qaytarishning o‘zi emas. Qaytarish summasi asl qolgan summadan oshmaydi; avans yetmasa tegishli qarz qayta ochiladi. Kerakli hisob tuzatishi alohida bajariladi.

Xato to‘lovni bekor qilish ham asl yozuvga bog‘langan qarshi operatsiyadir; tarix o‘chmaydi. Chiqarilgan hisobni tuzatish/bekor qilish direktor tasdig‘i va sabab bilan bajariladi. Shartnomani tugatish tarixiy qarz/to‘lovni o‘chirmaydi.

## Moliya holati, hisobot va davr

Balans — hisoblarning mavjud mablag‘i. Tushum va xarajat — tanlangan davrdagi haqiqiy kirim/chiqim. Boshlang‘ich qoldiq, qaytarish va ichki o‘tkazmalar alohida ko‘rsatiladi. Hisoblar orasidagi ichki o‘tkazma umumiy tushum/xarajatni oshirmaydi. Davr oxiri: davr boshi + boshlang‘ich qoldiq kiritilishi + kirim − xarajat − qaytarish + tanlangan hisob bo‘yicha sof ichki o‘tkazma.

Ro‘yxatlarda qidiruv, tegishli filtrlar, saralash va 25 tadan sahifalash bor. Eksport joriy sahifagina emas, tanlangan filtrdagi barcha natijani oladi; himoya chegarasi 5000 qator (PDF 900). Katta hajmda filtr toraytiriladi. Mobil qurilmada keng jadvallar o‘z konteynerida aylantiriladi; sahifaning o‘zi kengaymaydi, to‘lovlar ixcham ro‘yxat bo‘ladi.

**Qarzdorlik hisoboti** o‘quvchilarni 1–7, 8–30, 31–60, 60+ kunga guruhlaydi. **Eslatma tayyorlash** hozirgi sahifadagi qarzdorlar uchun matn/qabul qiluvchini ko‘rsatadi. Alohida **Kabinetga yuborish** amali faqat faol, xabarnomaga va moliyaga ruxsatli ota-ona kabinetiga yuboradi. Qarz/ruxsat o‘zgarsa qayta tayyorlash talab qilinadi. SMS/Telegram yuborilishi bu tugma bilan da’vo qilinmaydi. Ruxsat keyin olib tashlansa eski moliyaviy eslatma ham kabinetda ko‘rinmaydi.

Direktor moliyaviy oyni yopadi. Qoralama hisoblar avval hal qilinadi. Nusxada qarz, avans, eski sof pul va yangi kassa/xarajatlarni ham qamragan haqiqiy balans saqlanadi. Yopiq davr va undan oldingi pul operatsiyalari bloklanadi. Qayta ochish eng oxirgi yopiq davrdan boshlanadi va sabab talab qiladi.

## Ruxsat va noaniq natija

Direktor — barcha moliya, hisoblar/budjet/kassir vakolatlari va tasdiq. Buxgalter — kundalik boshqaruv, hisob-kitob, ish haqi va eksport; direktor qarorini bera olmaydi. Kassir — faqat biriktirilgan hisoblarda to‘lov/qaytarish tarixi va kvitansiya; ish haqi va xarajat summalari ochilmaydi. So‘rovchi xodim — o‘z xarajatlari; boshqa so‘rov/budjet/balans/eksport yo‘q. Ota-ona — amaldagi moliyaviy ruxsatli farzandlarining avvalgi himoyalangan kabineti.

Muhim yozuvlar audit bilan bir tranzaksiyada saqlanadi; takroriy kalit va parallel operatsiyalar qayta pul yozmaydi. Javob kelmasa yangi operatsiya bloklanadi. **Ayni so‘rovni qayta tekshirish** o‘sha so‘rovni takrorlaydi; tasdiq kelmaguncha saqlandi deb hisoblamang. Chiqish tugmasi saqlanadi.

Bank/Click/Payme orqali avtomatik pul yuborish, fiskal chek, imzolangan shartnoma fayli va ko‘p valyutali/filialli konsolidatsiya bu versiyada yo‘q. Haqiqiy tashqi to‘lovlar hujjati tekshirilib tizimga qayd etiladi.

Excel importi va doimiy stavkalar: [MOLIYA-IMPORT.md](MOLIYA-IMPORT.md).

## Ota-ona kabinetidagi to‘lovlar ko‘rinishi

2026-11-20 dagi ota-ona dizayni talabi bo‘yicha direktor **Tariflar va chegirmalar → Tariflar → To‘lov kuni va ota-ona kabineti** orqali barcha ota-onalarga To‘lovlar bo‘limini ko‘rsatish/yashirishni boshqaradi. Standart yoqilgan; har bir ota-ona faqat amaldagi kabinet huquqi bor o‘z farzandining hisob, tarix, kvitansiya va shartnomasini ko‘radi. Yashirish API va eksportga ham qo‘llanadi. Bu shaxsiy kabinetning o‘qish qamrovi; eski moliya yo‘llari va shartnoma uchun to‘lovchi tanlashdagi `financialAccess` talabi saqlanadi. Onlayn to‘lov ulanmagan.
