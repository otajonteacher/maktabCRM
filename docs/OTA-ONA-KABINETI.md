# Ota-ona / vasiy kabineti

Mavjud `PARENT` roli `/dashboard`dan ixcham ota-ona kabinetiga kiradi. Asosiy yo‘llar `/dashboard/parent/{section}`: `home`, `grades`, `attendance`, `discipline`, `schedule`, `exams`, `finance`, `messages`, `notifications`, `profile`, `security`. Yon menyu mustaqil, ko‘rinmas skrollga ega; yuqori panel va farzand tanlash barcha sahifalarda saqlanadi. Brend `/branding`dan keladi.

## Sahifalar ko‘rinishi

Ichki sahifalar ota-ona dizayn namunalari bo‘yicha ixcham komponentlarga ajratilgan (`parent-reference-*`). Mavjud vertikal navigatsiya va gorizontal navbar saqlangan; farzand tanlagich shu joyida qolib, bog‘langan farzandlar oynasini ochadi. Sahifa sarlavhasi 22px, kartalar sarlavhasi 13px, tugmalar 30px, jadval matni 11px. Tor ekranda kartalar ustma-ust joylashadi, keng jadvallar va haftalik jadval o‘z ichida suriladi.

- Baholar: fanlar va choraklik natijalar, bazadagi choraklar filtri, fan diagrammasidan tafsilotga o‘tish, dinamika va uy vazifalari. Yopilmagan chorak yakuniy natija sifatida ko‘rsatilmaydi.
- Davomat: oylik kalendar, kun tafsiloti, tarix va sabab bildirish oynasi; shaxsiy Excel eksporti. Jadvalning alohida hafta/uy vazifalari tablari va PDF eksporti bor. “Chop etish” himoyalangan PDFni brauzer ko‘ruvchisida ochadi; uning chop etish tugmasidan sahifa va printer tanlanadi.
- Intizom: yozuvlar va taqdirlash tablari, amaldagi chegaralar bo‘yicha progress, uch kunlik e’tiroz oynasi. Ixtiyoriy PDF/JPG/PNG hujjat 2 MiBgacha tekshirilib, shifrlanadi; faqat shu yozuvga, yuklagan ota-onaga va ko‘rib chiqishga vakolatli xodimga bog‘lanadi.
- To‘lovlar: hisob, tarix va shartnoma tablari; kvitansiya oynasi va shaxsiy PDF. “Ulashish” qurilma fayl ulashishni qo‘llasa tizim oynasini ochadi, aks holda PDF yuklanadi. Onlayn to‘lov ulanmagan: “To‘lash” tugmasi hozircha nofaol, moliyaviy yozuv yaratmaydi.
- Xabarlar: ro‘yxat/tafsilot, o‘qilgan deb belgilash, zarur “O‘qidim” tasdig‘i; sozlamalar tabida kanallar va majburiy kategoriyalar qulfi. “Hammasini o‘qilgan deb belgilash” faqat tanlangan farzand xabarlariga taalluqli, majburiy tasdiq o‘rniga o‘tmaydi.
- Profil: shaxsiy ma’lumot, bog‘langan farzandlar, maktabga yangi bog‘lanish so‘rovi. Ichki profil/xavfsizlik tablari yo‘q; Xavfsizlik faqat vertikal menyudagi alohida sahifada. So‘rov ota-ona faoliyat tarixiga tushadi, avtomatik vasiylik yoki kirish huquqi bermaydi; takroriy yuborish bir marta qayd qilinadi.
- Xavfsizlik: o‘z qurilmalari/sessiyalari, oxirgi kirishlar va oxirgi 30 kunlik ko‘rishlar soni faqat rol bo‘yicha. Hamma qurilmadan chiqish o‘z sessiyalari va eslab qolingan qurilmalarini bir tranzaksiyada bekor qiladi.

Ism, fan, sana, baho, pul, chegirma va brendlar API/bazadan olinadi. Bazada yo‘q uy vazifasi muddati/bajarilganlik holati, qurilma shahri yoki o‘tgan ko‘rishlar to‘qilmaydi.

## Ma’lumotlar va amallar

- Baholar mavjud jurnal/hisobot hisoblash qoidasidan olinadi. Joriy o‘rtacha va yopilgan chorak natijasi ajratiladi; bahosiz yozuv nolga aylantirilmaydi. Fan tafsiloti, baholar dinamikasi, uy vazifalari va shaxsiy qaydnoma PDF mavjud.
- Jadval amaldagi e’lon qilingan darslar, bekor qilish va almashtirishlarni hisobga oladi. Oylik davomat yagona davomat hisoblagichidan faqat tanlangan farzand uchun olinadi; tarix hozirgi sinfga bog‘lanib qolmaydi. Belgilanmagan davomat yo‘qlikka aylantirilmaydi.
- Sabab bildirish mavjud `student-excuses` oqimida `PENDING` so‘rov yaratadi. Ixtiyoriy hujjat mavjud tekshiriladigan, shifrlangan fayl oqimiga yuklanadi. Davomatni sinf rahbari tasdiqlaydi.
- Intizom faqat farzand yozuvlari, tasdiqlangan balans va amaldagi taqdirlash chegaralarini beradi. Uch kunlik e’tiroz muddati va yozuv versiyasi mavjud domain API tomonidan qayta tekshiriladi. Boshqa o‘quvchilarning reytingi yuborilmaydi.
- Imtihonlar faqat farzand ishtirok etgan e’lon qilingan imtihonlardan olinadi. Natijalar `HIDDEN`, `IMMEDIATE` yoki maktab e’lon qilgan nusxa qoidalariga bo‘ysunadi.
- Ota-ona kabinetidagi To‘lovlar direktorning `FinancePolicy.parentPaymentsVisible` sozlamasi va moliya maydonlari huquqini talab qiladi. Kabinetga kirishi tasdiqlangan ota-ona faqat o‘z farzandining hisob, tarix, kvitansiya va shartnomasini o‘qiydi. Eski `financialAccess` bayrog‘i bu shaxsiy kabinetni to‘smaydi; u to‘lovchi/billing vakolati va eski moliya endpointlari uchun alohida saqlanadi. Mavjud moliyaviy qayta tasdiqlash saqlangan. Bosh sahifadagi to‘lov kartasi ko‘rish tugmasi orqali ochiladi. Summa va chegirma chiqarilgan hisob nusxasi/Decimal hisobidan olinadi. Kvitansiyada karta/reference va ichki izoh bo‘lmaydi; eski ota-ona kvitansiya yo‘li ham reference bermaydi. Shartnoma PDF bazadagi shartnoma shartlarining tizim nusxasidir.
- Xabarlar mavjud qabul qilish huquqi va bildirishnoma sozlamalarini saqlagan holda, sahifalashdan oldin farzand bo‘yicha ajratiladi. Javob yozish yo‘q. O‘qish va zarur tasdiqlash mavjud bulletin oqimiga yoziladi. Majburiy xabarlar sozlamalardan qat’i nazar yetkaziladi. Telegram ulanmagan holatida qoladi.
- Profil faqat maktab tasdiqlagan amaldagi bog‘lanishlarni ko‘rsatadi. Farzand tanlovi URLda saqlanadi; eski so‘rov bekor qilinadi va oldingi farzand ma’lumotlari almashtirishda tozalanadi.
- Xavfsizlik sahifasi o‘z sessiyalari va ishonchli qurilmalarini tugatish, parolni almashtirish hamda qayd etilgan ko‘rishlarni beradi. Ko‘rishlar ro‘yxatida xodim ismi/IDsi berilmaydi. Yangi xodim o‘qish auditi faqat maktabga tegishli tekshirilgan o‘quvchi IDlarini, rol va bo‘limni yozadi; maxfiy javob qiymatlarini nusxalamaydi. Avval qayd qilinmagan ko‘rishlar to‘qilmaydi.

## Chegaralar

Har bir so‘rov joriy sessiya, maktab, faol vasiy, kabinet huquqi va bog‘lanish muddatini serverda tekshiradi. Kabinet moliyasi direktorning umumiy ko‘rinish sozlamasini va moliya moduli/maydonlarining ko‘rish huquqini tekshiradi; huquq o‘zgarganda eski sessiyalar bazaning mavjud qoidasi bilan bekor qilinadi. PDF yaratish va majburiy audit bir tranzaksiyada bajariladi; hujjat ochiq statik papkaga yozilmaydi. Ishlab chiqarish bazasiga namuna ma’lumot kiritilmaydi; `202611200001_parent_payment_visibility` migratsiyasi talab qilinadi.

## Direktorning To‘lovlar ko‘rinishi sozlamasi — 2026-11-20

**Tariflar va chegirmalar → Tariflar → To‘lov kuni va ota-ona kabineti** tugmasida **Ota-ona kabinetida to‘lovlarni ko‘rsatish** tanlanadi. Boshlang‘ich holati yoqilgan. O‘chirilsa, ota-onaning vertikal menyusidagi To‘lovlar va bosh sahifadagi to‘lov kartasi yashiriladi; to‘g‘ridan-to‘g‘ri hisob, tarix, kvitansiya va shartnoma API/eksportlari ham rad etiladi. Yangi sahifa ochilganda yoki sahifa yangilanganda joriy holat olinadi. Faqat direktor sabab va amaldagi versiya bilan saqlaydi; o‘zgarish va audit atomar, takroriy so‘rov o‘zgartirishni qayta bajarmaydi. Bu sozlama o‘quvchi–vasiy bog‘lanishini, to‘lovchi vakolatini, shartnomani yoki summalarni o‘zgartirmaydi. Moliya moduli yoki qarz maydoni alohida cheklangan bo‘lsa, ushbu cheklov ham saqlanadi.
