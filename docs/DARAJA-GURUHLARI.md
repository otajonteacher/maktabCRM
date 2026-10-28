# Daraja guruhlari

Daraja sxemasi bir faol o‘quv yilida bitta fan va bosqichlar oralig‘ining barcha faol parallel sinflarini qamrab oladi. Asosiy sinf o‘zgarmaydi. “Fanlarni sozlash” orqali daraja bo‘yicha bo‘linadigan fanlar belgilanadi. Sinf/fan/davr uchun mavjud o‘qitish rejasining ustiga boshqa sxema yaratilmaydi. Oldingi tugatilgan reja saqlanadi; o‘rnini bosuvchi yangi reja bugundan boshlanadi.

## Yaratish va taqsimlash

Bitta oynada fan, bosqichlar, butun yil/chorak, sig‘im va 2–6 ta daraja tanlanadi. O‘zbekcha shablonlar: “Ilk bosqich / Boshlang‘ich / O‘rta / Yuqori”, CEFR, “Boshlang‘ich / O‘rta / Yuqori” va raqamli darajalar. Nomlarni o‘zgartirish mumkin. Kodlar serverda yaratiladi, qayta ishlatilmaydi va tahrirlanmaydi. Har darajada kamida bitta guruh, standart sig‘im 15. Avtomatik taqsimlashda joy yetmasa qo‘shimcha guruhlar oldindan ko‘rsatiladi; qo‘lda to‘lgan guruhga ko‘chirish yangi guruh qo‘shilmaguncha rad etiladi.

To‘rt usul:

- Test XLSX: sxema yaratilgach ustunlar ostida import ochiladi. O‘quvchi kodi va daraja nomi/tartibi yoki 0–100 ball. Ikkalasi kiritilsa mos bo‘lishi shart. Kasr ball butun songa yaxlitlanadi. Yangi biriktirish yashil, ayni darajada mavjud sariq, xato qizil. Faqat to‘g‘ri yangi qatorlar tasdiqlanadi. Asosiy fayl saqlanmaydi.
- Fan o‘rtacha bahosi: tanlangan o‘quv yilining shu fandagi bekor qilinmagan darslaridan `SCORED` baholarning arifmetik o‘rtachasi yaxlitlanadi. Balli yo‘q o‘quvchi taxmin bilan joylashtirilmaydi. Bu o‘quv yilining rasmiy chorak/yillik formula hisobini o‘zgartirmaydi.
- O‘tgan yil: maktabning bevosita oldingi o‘quv yilidagi oxirgi haqiqiy a’zolik olinadi; avval daraja nomi, keyin tartib bo‘yicha moslanadi. Mos kelmaganlar o‘z holatida qoladi.
- Qo‘lda: o‘quvchini ustunga sudrash, yuqori/quyi daraja yoki boshqa guruhni tanlash. Sana va natija tasdiqlanadi.

Ball oraliqlari 0–100 ni bo‘shliqsiz va ustma-ust tushmasdan qoplaydi. Nomlar takrorlanmaydi. Keyinchalik nom/oraliq tahriri o‘quvchilarni avtomatik ko‘chirmaydi. Chorak tugashiga yetti kun qolganida mavjud baholar asosida yuqoriga o‘tkazish tavsiyasi chiqadi; ko‘chirish alohida tasdiqlanadi.

## Tarix, jurnal va jadval

Biriktirish yangi qator yaratadi, oldingi a’zolikning tugash sanasi qisqartiriladi. Baholar, davomat, asosiy sinf va eski a’zolik o‘chirilmaydi. Yangi qabul qilingan o‘quvchi tegishli bosqichdagi sxemaning “Biriktirilmagan” ustunida ko‘rinadi. Ketish/sinf almashishi mavjud a’zolik manbalari orqali avtomatik yakunlanadi.

Daraja guruhlari uchun darslarning haqiqiy hafta kuni, boshlanish va tugash vaqti mos bo‘lishi DBda tekshiriladi. Barcha sxema sinflarining qo‘ng‘iroq tartibi va resurs to‘qnashuvlari mavjud jadval tekshiruvlaridan ham o‘tadi. Jadval barcha guruhlar uchun to‘ldirilishi kerak; yaratilgan sxema o‘z-o‘zidan dars jadvali yaratmaydi.

O‘qituvchi o‘z guruhining jurnalini ko‘radi. “Elektron jurnal → Sinf bo‘yicha daraja baholari” sinf o‘quvchilarining daraja darslaridagi saqlangan baholarini faqat o‘qish uchun ko‘rsatadi. Sinf rahbari faqat serverda o‘ziga biriktirilgan sinfni ko‘radi. Boshqa sinf o‘quvchilari, shaxsiy izohlar va kontaktlar berilmaydi; bu oyna baho yozish huquqini bermaydi.

Barcha guruhlar umumiy ro‘yxatda “Daraja” turi bilan chiqadi. Xona/ustoz/sig‘im o‘sha umumiy vakolatli amallar orqali o‘zgaradi. Xona sig‘imi guruhdan kichik bo‘lsa saqlash rad etiladi. Arxivlash va xato guruhni bekor qilish alohida amallar. Avvalgi sxema va kodlar migratsiyada qayta yozilmaydi: eski sxemalar ro‘yxatda saqlanadi; eski sxema oynasida avvalgi boshqaruvga havola bor. U orqali a’zolikni yakunlash mumkin, so‘ng yangi daraja sxemasi yaratiladi. Mavjud o‘quvchilar bilim darajasiga avtomatik taxmin bilan qayta tasniflanmaydi.

## Maxfiylik va chegaralar

Yaratish/taqsimlashni direktor yoki amaldagi, hisobiga bog‘langan MMIBDO/OIBDO zavuch bajaradi. Mijoz yuborgan school/actor/role qabul qilinmaydi. Barcha yozuvlar qayta tekshirilgan sessiya va maktab qulfi ostidagi tranzaksiyada, audit bilan bajariladi. Preview foydalanuvchi/sessiya/maktabga bog‘langan, 15 daqiqa amal qiladi; shifrlangan ma’lumot ishlatilganda yoki muddati tugagach tozalanadi. Takroriy tasdiq dublikat yaratmaydi; o‘zgargan holat qayta preview talab qiladi.

XLSX umumiy ZIP/XML, formula/makros/tashqi aloqa va izolyatsiyalangan worker tekshiruvlaridan o‘tadi. Bir fayl 5 MiB, 5000 qatorgacha; sxema 100 sinf, 5000 o‘quvchi va 200 guruhgacha. Import umumiy ikki parallel yuklash va foydalanuvchi limitiga amal qiladi. Eksport minimal matnli XLSX, ikki parallel va 15 daqiqada 10 urinish bilan cheklangan. Kontakt, tug‘ilgan sana, parol va xom test ballari eksport qilinmaydi. API javoblari `no-store`.

Migratsiya: `npm run db:migrate`. Paketlar o‘zgarmagan; `npm ci` talab qilinmaydi. Hech qanday haqiqiy o‘quvchi fayli sinov uchun ishlatilmaydi.
