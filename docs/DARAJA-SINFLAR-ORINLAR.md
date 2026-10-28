# Daraja sxemasi: sinflar, darajalar va o‘rinlar

Daraja — bilim bosqichi; ichki guruh — shu darajadagi o‘quvchilarning bir qismi. Faol sxemada 2–6 ta daraja bo‘ladi. Daraja tartib raqami va kodlari tarix uchun o‘zgarmaydi; bekor qilingandan keyin raqamlarda uzilish bo‘lishi mumkin.

## Aniq sinflar

Bosqich oralig‘i tanlanadigan sinflarni saralaydi. Foydalanuvchi kerakli sinflarni alohida belgilaydi; 4A va 5B tanlansa, 4B yoki 5A avtomatik kirmaydi. API `classIds`ni talab qiladi, maktab, faol yil, faol sinf va bosqich oralig‘ini tekshiradi. Tasdiqlangan sinflar bazada o‘zgartirilmaydi. Bir fan/davr uchun boshqa sxema bilan ustma-ust kelish mavjud reja cheklovlari bilan rad etiladi.

## O‘rinlar

Umumiy chegara sinf sig‘imlari emas, tanlangan sinflardagi faol va sinovdagi o‘quvchilar sonidir. Har bir darajaga o‘rin ajratiladi; daraja ichidagi faol guruhlar sig‘imi yig‘indisi aynan shu songa teng. Ajratilmagan zaxira qolishi mumkin. O‘quvchisiz daraja 0 o‘rin bilan saqlanishi mumkin; undan qo‘shimcha ichki guruh yaratib yangi o‘rin olish mumkin emas.

- Qo‘lda/test faylini kutish usulida boshlang‘ich taklif: o‘quvchilar sonini darajalar orasida teng bo‘lish, har darajada ichki guruh mo‘ljalidan oshirmaslik (standart 15). O‘rinlarni tasdiqlashdan oldin o‘zgartirish mumkin.
- Test/baho/oldingi yil natijalari qo‘llanganda o‘rinlar yakuniy biriktiriladigan sonlardan olinadi. Biriktirishlar yetishmaydigan o‘quvchilar avtomatik baholanmaydi.
- “O‘rinlarni taqsimlash” oynasi o‘rinlarni darajalar o‘rtasida o‘zgartiradi. O‘rinlar biriktirilgan o‘quvchilar sonidan kamaymaydi.
- Ichki guruh qo‘shish mavjud daraja o‘rinlarini bo‘ladi: 18 → 9 + 9. Mavjud o‘quvchilar imkon qadar joyida qoladi, sig‘imdan ortiq qismi ko‘chadi. Xulosa va sana tasdiqlanadi.
- Qo‘lda ko‘chirish boshqa o‘quvchilarni surib chiqarmaydi va o‘rin yaratmaydi. To‘lgan guruh/daraja rad etiladi.
- Ketish yoki sinf almashish mavjud hayotiy sikl orqali a’zolikni tugatadi; shu tranzaksiyada faqat bo‘sh o‘rinlar qisqaradi. Oldingi a’zolik va sig‘im tarixi saqlanadi. Yangi o‘quvchi biriktirilmaganda qoladi, qo‘shimcha daraja o‘rinlari alohida ajratiladi.

## O‘chirish va bekor qilish

Foydalanilmagan guruhni o‘chirish oldingi qat’iy tekshiruvlarni saqlaydi. Bekor qilish tugatilgan a’zolik/o‘qituvchi tarixiga ruxsat beradi, lekin amaldagi/kelgusi biriktirishlar, kelgusi jadval, jurnal, imtihon va to‘lov yozuvlari to‘sqinlik qiladi.

- Bir darajada bir nechta ichki guruh bo‘lsa: faqat tanlangan bo‘sh guruh tekshiriladi, o‘rinlari qolgan ichki guruhlarga qayta bo‘linadi. Xona yetmasa amal rad etiladi.
- Oxirgi ichki guruh: shu darajani bekor qilish hisoblanadi. 3 → 2 yoki 4 → 3 daraja qolishi mumkin.
- Oxirgi 2 daraja: ikkalasining barcha faol ichki guruhlari tekshiriladi va bir tranzaksiyada bekor qilinadi; bittasi to‘sqinlik qilsa hech biri o‘zgarmaydi. Sxema yopiladi va ayni fan/sinflar uchun yangisini yaratish mumkin.
- Daraja olib tashlansa, qolgan ball oraliqlaridagi bo‘shliq qo‘shni darajaga qo‘shiladi; xulosada oldingi/yangi oralig‘i ko‘rsatiladi. Bu o‘quvchilarni ko‘chirmaydi.

Tasdiqlash aktyor, sessiya, maktab, versiya, qamrov va qisqa muddatga bog‘langan. Tasdiqlashda holat qayta hisoblanadi. Maktab yozuvini qulflash parallel amallarni ketma-ket bajaradi. Audit xatosi butun amalni qaytaradi. Bekor qilingan daraja/guruh oddiy tahrirlash bilan faollashtirilmaydi.

## Migratsiya va eski sxemalar

Yangi migratsiya: `202610280002_level_selection_budget`. Oldingi joylashtirilgan migratsiya tahrirlanmagan. Eski sxemalarning sinflari mavjud rejalardan olinadi; a’zolik va sig‘im tarixi qayta yozilmaydi. Eski sig‘imlar birinchi taqsimlash/bekor qilish xulosasi tasdiqlanganda yangi o‘rinlar qoidalariga o‘tadi. Ichki guruh sig‘imini eski tahrirlash API orqali o‘zgartirish yopilgan.

Odatdagi `npm run db:migrate` yangi migratsiyani qo‘llaydi. Paketlar va lockfile o‘zgarmagan; ushbu yangilanish uchun qayta `npm ci` talab qilinmaydi.
