# Ota-ona / vasiy kabineti

Mavjud `PARENT` roli `/dashboard`dan ixcham ota-ona kabinetiga kiradi. Asosiy yo‘llar `/dashboard/parent/{section}`: `home`, `grades`, `attendance`, `discipline`, `schedule`, `exams`, `finance`, `messages`, `notifications`, `profile`, `security`. Yon menyu mustaqil, ko‘rinmas skrollga ega; yuqori panel va farzand tanlash barcha sahifalarda saqlanadi. Brend `/branding`dan keladi.

## Ma’lumotlar va amallar

- Baholar mavjud jurnal/hisobot hisoblash qoidasidan olinadi. Joriy o‘rtacha va yopilgan chorak natijasi ajratiladi; bahosiz yozuv nolga aylantirilmaydi. Fan tafsiloti, baholar dinamikasi, uy vazifalari va shaxsiy qaydnoma PDF mavjud.
- Jadval amaldagi e’lon qilingan darslar, bekor qilish va almashtirishlarni hisobga oladi. Oylik davomat yagona davomat hisoblagichidan faqat tanlangan farzand uchun olinadi; tarix hozirgi sinfga bog‘lanib qolmaydi. Belgilanmagan davomat yo‘qlikka aylantirilmaydi.
- Sabab bildirish mavjud `student-excuses` oqimida `PENDING` so‘rov yaratadi. Ixtiyoriy hujjat mavjud tekshiriladigan, shifrlangan fayl oqimiga yuklanadi. Davomatni sinf rahbari tasdiqlaydi.
- Intizom faqat farzand yozuvlari, tasdiqlangan balans va amaldagi taqdirlash chegaralarini beradi. Uch kunlik e’tiroz muddati va yozuv versiyasi mavjud domain API tomonidan qayta tekshiriladi. Boshqa o‘quvchilarning reytingi yuborilmaydi.
- Imtihonlar faqat farzand ishtirok etgan e’lon qilingan imtihonlardan olinadi. Natijalar `HIDDEN`, `IMMEDIATE` yoki maktab e’lon qilgan nusxa qoidalariga bo‘ysunadi.
- To‘lovlar alohida `financialAccess` va moliya maydonlari huquqini talab qiladi. Mavjud moliyaviy qayta tasdiqlash saqlangan. Bosh sahifadagi to‘lov kartasi ko‘rish tugmasi orqali ochiladi. Summa va chegirma chiqarilgan hisob nusxasi/Decimal hisobidan olinadi. Kvitansiyada karta/reference va ichki izoh bo‘lmaydi; eski ota-ona kvitansiya yo‘li ham reference bermaydi. Shartnoma PDF bazadagi shartnoma shartlarining tizim nusxasidir.
- Xabarlar mavjud qabul qilish huquqi va bildirishnoma sozlamalarini saqlagan holda, sahifalashdan oldin farzand bo‘yicha ajratiladi. Javob yozish yo‘q. O‘qish va zarur tasdiqlash mavjud bulletin oqimiga yoziladi. Majburiy xabarlar sozlamalardan qat’i nazar yetkaziladi. Telegram ulanmagan holatida qoladi.
- Profil faqat maktab tasdiqlagan amaldagi bog‘lanishlarni ko‘rsatadi. Farzand tanlovi URLda saqlanadi; eski so‘rov bekor qilinadi va oldingi farzand ma’lumotlari almashtirishda tozalanadi.
- Xavfsizlik sahifasi o‘z sessiyalari va ishonchli qurilmalarini tugatish, parolni almashtirish hamda qayd etilgan ko‘rishlarni beradi. Ko‘rishlar ro‘yxatida xodim ismi/IDsi berilmaydi. Yangi xodim o‘qish auditi faqat maktabga tegishli tekshirilgan o‘quvchi IDlarini, rol va bo‘limni yozadi; maxfiy javob qiymatlarini nusxalamaydi. Avval qayd qilinmagan ko‘rishlar to‘qilmaydi.

## Chegaralar

Har bir so‘rov joriy sessiya, maktab, faol vasiy, kabinet huquqi va bog‘lanish muddatini serverda tekshiradi. Moliya alohida huquq talab qiladi; huquq o‘zgarganda eski sessiyalar bazaning mavjud qoidasi bilan bekor qilinadi. PDF yaratish va majburiy audit bir tranzaksiyada bajariladi; hujjat ochiq statik papkaga yozilmaydi. Ishlab chiqarish bazasiga namuna ma’lumot kiritilmaydi; yangi migratsiya talab qilinmaydi.
