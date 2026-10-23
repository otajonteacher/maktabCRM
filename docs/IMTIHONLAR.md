# Imtihonlar bo‘limi

## Qamrov

Direktor menyusi: **Imtihonlar ro‘yxati / Savollar banki / Natijalar**. O‘qituvchi o‘ziga biriktirilgan imtihonlarni, o‘quvchi o‘z imtihonlarini, ota-ona amaldagi bog‘lanish bo‘yicha farzandining e’lon qilingan natijasini ko‘radi. Yordamchi va buxgalterga standart holatda ruxsat berilmaydi.

Qog‘oz va onlayn usullar, bitta javobli test va yozma savollar, qo‘lda yoki kriptografik tasodifiy variant tuzish, butun sinf/sinf guruhi/daraja guruhi, PDF savollar/javob varaqasi/kalit/natijalar va Excel natijalar qo‘llanadi. Kirish, oraliq, choraklik, yillik va boshqa tur tanlanadi. Manba — mavjud sinf/guruhning fan rejasi va o‘qituvchi biriktiruvi; qabul qilinmagan, sinfga kirmagan nomzodlar uchun alohida qabul oqimi yaratilmaydi.

## Ish tartibi

1. Savollar bankiga fan, sinf darajasi, mavzu, murakkablik, tur va maksimal ball bilan savol kiriting. Yozma savolga avtomatik to‘g‘ri javob belgilanmaydi. Tahrir avvalgi imtihon variantini almashtirmaydi.
2. Imtihon qoralamasida o‘quv yili, chorak, fan, sinf/guruhlar, Toshkent vaqtidagi boshlanish/tugash, davomiylik, xona va nazoratchini tanlang. Tekshiruvchi tegishli fan rejasidan olinadi. Har bir savolga butun ball, jurnalga esa 0–100 oralig‘idagi yaxlitlangan foiz yoziladi.
3. Variantlar tuzing. Savollar nusxasi, to‘g‘ri javoblar va maksimal ball serverda saqlanadi. Rejalashtirishda variantlar o‘quvchilarga serverda aralashtirib taqsimlanadi; o‘quvchi variant IDsi yoki o‘z balini yuborib uni almashtira olmaydi.
4. **Tekshirish va rejalashtirish** o‘quvchilar, davr, malaka, xona sig‘imi va boshqa imtihon bilan haqiqiy vaqt to‘qnashuvlarini tekshiradi. Oddiy dars bilan ustma-ust tushish ogohlantiriladi: qoralamada kelishuv sababi yoziladi; odatiy dars avtomatik bekor qilinmaydi. Ro‘yxat nusxasi keyingi sinf/guruh o‘zgarishlaridan mustaqil saqlanadi.
5. Onlayn boshlash o‘quvchining akkauntida bajariladi. Muddat `min(boshlangan vaqt + davomiylik, ruxsat oynasi tugashi)` bo‘ladi. Oynani yopish vaqtni to‘xtatmaydi. Javoblar avtomatik saqlanadi; tarmoq xatosi ko‘rsatiladi va qayta saqlash mumkin. Tasdiqlangan topshirishdan keyin javob tahrirlanmaydi. Server muddati tugagach yangi javob qabul qilmaydi, oldin saqlangan javobni yakunlaydi. Muddati tugagan faol urinishlarni direktor **Baholashni ochish / Vaqti tugagan urinishlarni yakunlash** orqali ham yakunlaydi.
6. Qog‘oz imtihonida jami ball katakda avtomatik saqlanadi. Onlayn test avtomatik tekshiriladi, yozma javoblarni biriktirilgan o‘qituvchi tekshiradi. **Baholanmagan**, **qatnashmagan** va **nol ball** alohida holatlardir. Har bir o‘zgartirish auditga yoziladi; qoralama bahoni qayta kiritish sabab so‘ramaydi.
7. Qayta topshirish direktor tomonidan, ochiq chorak ichidagi alohida vaqt oynasi va sabab bilan ochiladi. Eski urinish saqlanadi. Belgilangan BEST/LAST qoidasi natijani tanlaydi; tugallanmagan yangi urinish turganda tasdiqlash bloklanadi. O‘qituvchi urinishlar tarixini ko‘ra oladi.
8. Faqat direktor **tasdiqlaydi** va **e’lon qiladi**. Barcha o‘quvchilar baholangan yoki qatnashmagan deb belgilangan bo‘lsin. Tasdiq/e’lon nusxalari o‘zgarmas va ketma-ket revision bilan saqlanadi. Qayta ochish sabab talab qiladi, oldingi e’lon yangi e’lon chiqquncha farzand kabinetida saqlanadi. Oldin tasdiqlangan imtihondagi tuzatish ham sabab talab qiladi.

## Elektron jurnal

Jurnalga hisoblanadigan imtihonda har bir sinf/guruh uchun shu fan va chorakning mavjud jurnal darsi tanlanadi. Tasdiqlashda o‘quvchi ro‘yxati, fan, chorak, amaldagi baholash siyosati va qayta topshirish qoidasi mosligi tekshiriladi. Jurnalning yopiq chorak va 20:00 qoidalari saqlanadi: direktorning vakolatli kechki tuzatishida sabab majburiy. Natija va audit bitta tranzaksiyada saqlanadi; takroriy tasdiq dublikat baho yaratmaydi.

Imtihondan kelgan baho jurnalning oddiy muharririda yoki bevosita ilova DB roli bilan tasdiqsiz o‘zgarmaydi. Imtihon qayta ochilib, tuzatish tasdiqlangach o‘sha ishning bahosi yangilanadi. Imtihonni bekor qilish jurnal baholarini ham tarixni o‘chirmasdan VOIDED qiladi; yopiq jurnal bu amalni ham bloklashi mumkin.

## Chegaralar va himoya

- Bitta imtihon: 5 000 o‘quvchi, 100 sinf/guruh, 20 variant; variantda 100 savolgacha, savolda 1–1000 ball. Urinishlar 1–5, davomiylik 5–360 daqiqa. Javoblar jami 64 ming belgigacha, yozma javob 4000 belgigacha.
- Ruxsat, maktab, sessiya, joriy rol va securityVersion server tranzaksiyasida qayta tekshiriladi. CSRF, optimistik versiya va maktab qulfi parallel saqlash/dublikatdan himoya qiladi. Javob yoki vaqtni brauzer belgilamaydi.
- To‘g‘ri javoblar o‘quvchi/ota-ona javoblariga kirmaydi. Kalit PDF faqat direktorga beriladi. Nazoratchilik tekshiruvchi vakolatini bermaydi. Natija eksporti ham shu qamrov bilan cheklanadi.
- Savol/javob matnlari va javob kaliti oddiy log hamda auditga ko‘chirilmaydi. Audit muallif, amal, obyekt, versiya, zarur ball o‘zgarishlari va sababni saqlaydi. Asosiy yozuv, bog‘liq jurnal va audit xatoda birga qaytadi.
- Fayllar autentifikatsiyalangan endpointdan `private, no-store` bilan beriladi, ochiq statik katalogga qo‘yilmaydi. PDF faqat tekshirilgan mahalliy shrift va oddiy matndan tuziladi. Excel qiymatlari formula sifatida bajarilmaydi. Imtihon PDF budjeti alohida; moliyaviy kvitansiya limitlari o‘zgarmagan.
- Migratsiya faqat yangi imtihon jadvallari/cheklovlarini va imtihondan kelgan jurnal bahosi himoyasini qo‘shadi. Mavjud baholar yoki fan rejalarini qayta yozmaydi.

## Tekshirish

### Katta ro‘yxatni rejalashtirish

Sinf/guruh manbasi va o‘qituvchi malakasi shu tranzaksiyada qayta tekshiriladi. O‘quvchilar barcha tanlangan manbalar uchun bitta parametrli SQL so‘rovida olinadi; har bir manba maktab, faol o‘quvchi, sinfga qabul va guruh a’zoligi sanalari bilan cheklangan. Javob faqat nusxa uchun zarur maydonlardan iborat va 5001 qatordan oshmaydi; 5000 dan ortiq, takrorlangan o‘quvchi yoki bo‘sh manba rad etiladi.

Yangi yuklangan katta to‘plamda statistikalar hali yangilanmagan bo‘lsa ham, o‘quvchi va sinf yozuvi avval noyob ID orqali olinadi, maktab/holat shu yozuvga qarshi tekshiriladi. Bu eski rejada faol o‘quvchilar indeksining har bir qatnashchi uchun qayta skanerlanishini to‘xtatadi. Tuzatish `ANALYZE`ni testga qo‘shish yoki baza himoyalarini o‘chirishga bog‘liq emas.

Qatnashchilar bitta JSON parametridan bitta `INSERT` bilan yoziladi. Maktab va imtihon server parametrlaridan olinadi. Bazadagi barcha tashqi kalitlar, o‘zgarmas tarix va kechiktirilgan audit triggerlari ishlaydi. Qatnashchilar, imtihon holati va audit bitta tranzaksiyada qoladi. 10 soniyalik tranzaksiya va unumdorlik mezoni, 5000 o‘quvchi, 100 manba va eksport chegaralari oshirilmagan. Migratsiya yoki mavjud ma’lumotni qayta yozish talab qilinmaydi.

`tests/exams.test.ts` 5000 qatnashchi va to‘liq eksportdan tashqari 5001-o‘quvchini rad etish, faol/davrga mos o‘quvchilar, tugagan guruh a’zoligi va bo‘sh manbani rad etish, qo‘shtirnoqli nom nusxasi hamda audit xatosida to‘liq rollbackni tekshiradi.

`npm run typecheck`, API/web production build, `npm test`, `npm audit --audit-level=high`. Barcha yozuvchi sinovlar faqat ikki URL/rol tekshiruvidan o‘tgan mahalliy `maktabcrm_test` bazasida sun’iy ma’lumotlar bilan ishlaydi. Imtihon sinovlari 5 000 qatnashchi, qog‘oz/onlayn usul, yozma baholash, guruhlar, muddat chegarasi, maxfiylik, CSRF, begona IDlar, parallel amallar, audit rollback, eski tasdiqlar, eksport va jurnal cheklovlarini qamraydi.
