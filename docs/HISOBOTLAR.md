# Hisobotlar: foydalanuvchi qo‘llanmasi

Hisobotlar — maktab faoliyatini ko‘rish va tahlil qilish uchun alohida menyu. Moliya menyusidagi kundalik amallar shu joyda qoladi; hisobotdan pul qabul qilinmaydi, davr yopilmaydi yoki baho o‘zgartirilmaydi.

## Olti ichki bo‘lim

| Bo‘lim | Tarkib |
| --- | --- |
| Umumiy holat | Ruxsatli o‘quvchilar, belgilangan davomat, bahosi bor yozuvlar, ochilmagan jurnallar; moliya huquqi bo‘lsa sof tushum va qarz. Kartadan batafsil hisobotga o‘tiladi. |
| O‘quvchilar va guruhlar | Davrda sinfga biriktirilgan noyob o‘quvchilar, kesim sanasidagi sinf, karta holati, yildagi ilk/oxirgi biriktiruv sanalari, guruhlar bandligi va bo‘sh o‘rinlari. |
| Davomat | Keldi, kechikdi, sababsiz, sababli va belgilanmagan yozuvlar; o‘quvchi bo‘yicha qatnashish foizi. |
| O‘zlashtirish | O‘quvchi/fan/chorak bo‘yicha joriy o‘rtacha, hisobga olingan baholar soni, yetarlilik, muzlatilgan chorak va yakunlangan yillik natija. |
| Darslar va jurnal | Jadvaldagi sanalar, kelajakdagi darslar, ochilmagan jurnal, mavzusi yo‘q, o‘tilgani qayd etilgan yoki bekor qilingan darslar. |
| Moliya hisoboti | Oylar bo‘yicha chiqarilgan hisob, sof tushum, bajarilgan qaytarish, qarz, avans, muddati o‘tgan qarz va hisobga qo‘llangan chegirma. |

## Filtrlash

1. O‘quv yilini, kerak bo‘lsa chorakni tanlang.
2. Sinf, fan, guruh yoki o‘qituvchini tanlang. Faqat ruxsatli variantlar chiqadi. Moliya hisobotida fan/guruh/o‘qituvchi filtrlari yo‘q.
3. Sana oralig‘ini kiriting. U tanlangan yil va chorak ichida, ko‘pi bilan 370 kun bo‘lishi kerak.
4. **Ko‘rsatish** tugmasini bosing. Filtrni o‘zgartirishning o‘zi eski natijani yangi filtr natijasi qilib ko‘rsatmaydi.
5. Natija ustidagi belgilar qo‘llangan filtrlarni ko‘rsatadi. Yangilash tugmasi ayni tanlovni qayta hisoblaydi.

Dastlab faol o‘quv yili yoki eng so‘nggi yil olinadi. Batafsil kartaga o‘tishda qo‘llangan filtrlar havola orqali olib o‘tiladi. Ruxsat serverda qayta tekshiriladi.

Har bir jadval sahifasida 50 tagacha qator. Bir hisobotdagi jadvallar ayni sahifa raqamidan foydalanadi; yozuvi kamroq jadval keyingi sahifada bo‘sh bo‘lishi mumkin. Kartalar va jami sonlar butun filtrlangan qamrov uchun hisoblanadi.

## Ko‘rsatkichlarni to‘g‘ri o‘qish

### O‘quvchilar va sig‘im

Bitta o‘quvchi bir nechta guruhga kirsa ham o‘quvchilar sonida bir marta sanaladi. Ro‘yxat davrda sinfda bo‘lganlarni qamraydi. **Kesim sanasi** — tugash sanasi va bugunning kichigi. Sinf biriktiruvi shu sanaga qaraladi; karta holati esa hozirgi holat.

“Yilda ilk biriktirilganlar” ushbu o‘quv yilidagi birinchi sinfga qabul sanasi tanlangan davrga tushganlarni bildiradi; bu butun maktabga ilk kelgan sana degani emas. “Yildagi biriktiruvi tugaganlar” shu yildagi oxirgi sinf biriktiruvi tugagan sanaga qaraydi; bu maktabdan rasmiy chiqish buyrug‘i emas.

Guruh bandligi kesim sanasidagi a’zolardan olinadi. Sig‘im — hozir saqlangan sig‘im; eski sig‘im o‘zgarishlari rekonstruksiya qilinmaydi. Masalan, guruh sig‘imi 20, biriktirilganlar 14 bo‘lsa, 6 o‘rin bo‘sh. Ko‘p sinfli guruhda sinf filtri tanlansa ham sig‘im butun guruhga tegishli.

### Davomat

Formula: **(keldi + kechikdi) / belgilangan dars-o‘quvchi yozuvlari × 100**.

Masalan, 8 marta keldi, 1 kechikdi, 1 sababsiz va 2 belgilanmagan bo‘lsa: 9 / 10 = **90%**. Belgilanmagan ikki yozuv maxrajga kirmaydi. Sababli qoldirish maxrajda qoladi.

Ochilgan jurnal ro‘yxati asos bo‘ladi. Jurnali ochilmagan darsdan avtomatik davomat yaratilmaydi. Kelajakdagi va bekor qilingan darslar hisobdan chiqariladi. Umuman belgilangan yozuv bo‘lmasa, **—** ko‘rsatiladi, 0% emas.

### Baholar

Joriy o‘rtacha tanlangan sanalardagi baholardan jurnalning mavjud `calculate` qoidasi bilan hisoblanadi: qayta topshirish, minimal baholar va umumiy/sinfga xos siyosat hisobga olinadi. Bahosi yo‘q o‘quvchi ham tegishli fan rejasida bo‘lsa ro‘yxatda qoladi. Boshlanmagan chorak alohida belgilanadi.

Choraklik natija faqat yopilgan chorakning saqlangan nusxasidan olinadi. Yillik natija barcha belgilangan choraklar yopilib, har birida yetarli natija bo‘lgandagina jurnalning mavjud yillik formulasi bilan chiqadi. Joriy sana filtri yakuniy chorakni qisman qayta hisoblamaydi.

Masalan, tanlangan kunlarda joriy o‘rtacha 80 bo‘lishi, yopilgan to‘liq chorakning yakuniy bahosi 91 bo‘lishi mumkin. Ular alohida ustunlarda ko‘rsatiladi. O‘qituvchining joriy hisobi faqat o‘z darslari bilan cheklanadi; yakuniy natija ruxsatli o‘quvchi va fan bo‘yicha beriladi.

### Darslar

Bir nechta sinf qatnashadigan daraja guruhi darsi `seriesId + sana` bo‘yicha bir marta sanaladi. Saqlangan jurnal nusxasi darsning tarixiy ma’lumotini beradi. Jurnali ochilmagan sanalar amaldagi jadval takrorlanishidan olinadi.

“O‘tilgani qayd etilgan” — jurnal ochilib, mavzu kiritilganini bildiradi. Bu darsning amalda o‘tilganini mustaqil tekshirish emas. Jadvaldan olib tashlangan va jurnali umuman ochilmagan eski sanalar bu hisobotda qayta tiklanmaydi.

### Moliya

- Sof tushum aniq sana oralig‘idagi to‘lov, qaytarish va bekor qilishlarning `cashDelta` yig‘indisidir. Bu foyda emas; xarajatlar moduli hisobga olinmagan.
- Hisob va chegirma tanlangan sanalar tegishli bo‘lgan to‘liq **hisob oylariga** qaraydi.
- Qarz va avans kesim sanasigacha bo‘lgan barcha moliyaviy yozuvlardan olinadi. Yil/sinf filtri o‘quvchilar to‘plamini tanlaydi; ularning oldingi yildan kelgan qarzi ham kirishi mumkin.
- Boshlang‘ich qoldiq yangi tushum hisoblanmaydi. Tasdiqlangan, ammo bajarilmagan qaytarish pul harakati emas.
- Keyingi sana bilan tuzatish yoki hisobni bekor qilish oldingi kesim sanasiga ta’sir qilmaydi. Oldingi sana bilan ruxsatli operatsiya keyin kiritilsa, ochiq davr hisobi shu yozuvni ham hisobga oladi; bu eksport o‘sha paytda chiqarilgan tarixiy hujjat nusxasi emas.

Masalan, 2 000 000,01 so‘mga 10% chegirma qo‘llansa, hisob **1 800 000,01** so‘m bo‘ladi. 500 000 so‘m to‘lansa, qarz **1 300 000,01** so‘m. Hisob ertasi kuni bekor qilinsa, oldingi sanadagi hisobot hali o‘sha qarzni ko‘rsatadi; yangi sanada qarz 0, avans 500 000 bo‘ladi.

## Excel va PDF

Eksport ekrandagi **qo‘llangan** filtrlar bilan barcha qatorlarni oladi, faqat ochiq sahifani emas. Filtr o‘zgargan bo‘lsa, avval Ko‘rsatish bosing.

- Excel: barcha jadvallar bo‘yicha jami **5 000 qatorgacha**.
- PDF: jami **1 000 qatorgacha**, uzun matn/sahifa hajmi chegarasi ham bor.
- Limit oshsa fayl qisqartirilmaydi: aniqroq filtr tanlash so‘raladi.
- Faylda davr, filtrlar, kesim sanasi va Toshkent vaqtidagi tayyorlanish vaqti bor.
- Excel kataklari matn sifatida yoziladi; formulaga o‘xshash ism bajariladigan formula bo‘lmaydi.
- Fayllar ochiq statik papkada saqlanmaydi. Har yuklab olish autentifikatsiya, ruxsat va auditni talab qiladi.

## Kim ko‘radi?

| Foydalanuvchi | Hisobot qamrovi |
| --- | --- |
| Direktor | Maktabning barcha olti hisoboti |
| Buxgalter | Moliyaviy umumiy holat va moliya hisoboti |
| Yordamchi | Jurnal `canRead` bilan akademik hisobotlar, jurnal `canExport` bilan akademik eksport; moliya `canRead` bilan moliya va moliya `canExport` bilan uning eksporti |
| O‘qituvchi | Faqat o‘ziga biriktirilgan fan/sinf/guruh va tarixiy o‘z darslari; moliya berilmaydi |
| Ota-ona / o‘quvchi | Umumiy Hisobotlar kabinetiga kirish yo‘q; shaxsiy ma’lumot mavjud shaxsiy kabinetlarda qoladi |

Katta davr yoki ko‘p fan ma’lumoti xavfsiz hisoblash chegarasidan oshsa, chorak, fan yoki sinf bilan toraytiring. Hozir fon rejimida cheklanmagan eksport yaratilmaydi.
