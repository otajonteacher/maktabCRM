# Elektron jurnal

Fan jurnali, sinf jurnali va baholash siyosati 100 ballik tizimda ishlaydi. Ishlab turgan bazaga namunaviy o‘quvchilar yoki baholar qo‘shilmaydi.

## Darslar va davomat

Ustunlar nashr qilingan jadvaldagi sana, dars va guruhdan olinadi. “Dars qo‘shish” jadvaldagi mavjud darsni ochadi. O‘qituvchi mavzu, uy vazifasi va baholarni kiritadi. Nazorat ishi va qayta topshirish shu darsga bog‘lanadi. Chorak imtihonini faqat Imtihonlar bo‘limi orqali tasdiqlash mumkin; jurnalga FINAL turi bilan tushadi.

A/S holati davomatdan ko‘rinadi. Standart siyosatda kelmagan o‘quvchiga ball yozilmaydi. Nazorat yaratilganda A/S o‘quvchilariga NOT_SUBMITTED qo‘yiladi. Qayta topshirish eski asosiy ishga bog‘lanadi, oxirgi urinish ishlatiladi. Davomat keyin tuzatilgan bo‘lsa, eski ball tarixi saqlanadi; standart siyosat bu darsdagi ballni natijadan chiqaradi. Imtihonning tasdiqlangan natijasi alohida manba hisoblanadi.

## Hisoblash va siyosat

Yangi maktab siyosati standartlari: Joriy 40%, Nazorat 35%, Yakuniy 25%, minimal 5 joriy baho. Yig‘indi serverda 100% bo‘lishi tekshiriladi. Har guruhning o‘rtachasi alohida hisoblanadi, so‘ng vaznlar qo‘llanib, eng yaqin butun songa yaxlitlanadi. Bir guruhda baho yo‘q bo‘lsa uning o‘rniga nol kiritilmaydi. Barcha guruhlar mavjud, lekin joriy baholar kam bo‘lsa ball taxminiy (*). Nazoratga kelmagan, bo‘sh va bekor qilingan baholar hisoblanmaydi; haqiqiy 0 hisoblanadi. Yillik natija uchun to‘rtta yakunlangan chorak kerak.

Sozlamalar direktor yoki faol O‘IBDO‘/MMIBDO‘ tomonidan, o‘zgarish sababi bilan yangi versiya sifatida saqlanadi. Ishlayotgan maktabda o‘zgarish faqat kelgusi chorak boshidan amal qiladi. Baholar va oldingi siyosat bo‘lmagan yangi maktabda joriy chorak uchun birinchi siyosatni o‘rnatish mumkin. Saqlash to‘qnashuvi baseId bilan tekshiriladi. Oldingi fan/sinf siyosatlari va yopilgan choraklarning saqlangan hisoblari o‘zgartirilmaydi. Yangi maktab siyosati o‘sha sanadan eski fan sozlamalaridan ustun turadi.

Shkala 100, darajalar 86–100/71–85/56–70/0–55. Baho turlari sozlanadi; yangi tur joriy yoki nazorat ishini yaratishda taklif qilinadi. Yakuniy tur imtihondan keladi. Fanlar sozlamasidagi “Baholanmaydi” belgisi fan rejasida ishlatilgan fanning jurnalini yopadi, davomat saqlanadi. Tarix o‘chirilmaydi.

## Huquqlar va muddat

O‘qituvchi faqat o‘z darslarini, zamena o‘qituvchisi tasdiqlangan zamena darsini tahrirlaydi. Sinf rahbarining umumiy sinf jurnali faqat ko‘rish uchun: boshqa fan o‘qituvchisining shaxsiy izohlari berilmaydi. Ota-ona/o‘quvchi avvalgi himoyalangan kabinetidan faqat o‘ziga ruxsat etilgan natijalarni ko‘radi. Buxgalter jurnalga kirmaydi.

Bahoni tuzatish muddati dars sanasidan keyingi 3 kalendar kunning oxirigacha, Asia/Tashkent bo‘yicha (siyosatda qisqartirilishi mumkin). Keyin darsga, o‘qituvchiga va tugash vaqtiga bog‘langan zavuch/direktor ruxsati va sabab kerak. Boshqa o‘qituvchiga yoki bekor qilingan biriktirishga ruxsat berilmaydi. Yopilgan chorakni faqat direktor qayta ochadi. Davomatning alohida 2 kunlik qoidasi uzaytirilmaydi. Saqlash boshida va yakunida huquq/muddat qayta tekshiriladi, to‘qnashuvda butun operatsiya qaytariladi.

## Xabarlar va eksport

Ball qo‘shilganda/o‘zgarganda faol vasiy bog‘lanishi va notifyGrades sozlamasi tekshiriladi. Platforma xabari va sozlangan Eskiz SMS navbati baho bilan bitta tranzaksiyada yaratiladi. Yuborish oldidan oluvchi, telefon xeshi, yuboruvchi vakolati, baho versiyasi, oylik segment budjeti qayta tekshiriladi. Eskiz sozlanmagan bo‘lsa SMS yuborildi deb ko‘rsatilmaydi. Telegram provayderi hali ulanmagan.

Excel autentifikatsiya va vakolat tekshiruvi bilan beriladi, joriy fan ro‘yxati 50 talik cheklangan qismlarda to‘liq yig‘iladi. O‘zgargan ro‘yxat bo‘lsa eksport to‘xtaydi. Kataklar formula emas, aniq matn sifatida yoziladi. PDF “Chop etish” orqali brauzerda yaratiladi; menyu va tugmalar chop etilmaydi. Eksportlar ochiq statik papkaga yozilmaydi.

## Migratsiya

`npm run db:migrate` va `npm run db:generate`. Migratsiya yangi uy vazifasi, baho turi, fan baholanishi va siyosat sozlamalarini qo‘shadi, eski yozuvlarni qayta hisoblamaydi. Production bazasiga bu ish muhitidan migratsiya bajarilmadi.

## Tekshiruv va avvalgi shartnoma

API va web production build; jurnalning 49 ta haqiqiy API sinovi, hisoblash/ro‘yxat yuklash sinovlari, tegishli imtihon va hisobot regressiyalari tekshirildi. Yakuniy hisoblash va eksport o‘zgarishlari alohida qayta sinovdan o‘tdi. Chromium’da 15 ta desktop/mobile amal, xususiy eksport, PDF, 0 ball, A/S bloklanishi, sinf rahbari uchun faqat o‘qish va siyosat vaznlari tekshirildi. Faqat sun’iy ma’lumot ishlatildi. Umumiy `npm test` to‘liq qayta bajarilmadi.

[2026-10-16 dagi avvalgi shartnoma va tekshiruv tarixi](ELEKTRON-JURNAL-20261016.md) arxivda saqlandi. Joriy ekran va muddatlar uchun yuqoridagi tavsif amal qiladi.
