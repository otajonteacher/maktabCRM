# Davomat · Sababli yo‘qliklar

2026-11-01. Davomatning 4-tabi: kartalar, Kutilmoqda/Faol/Tarix, qidiruv va filtrlar, tafsilotlar paneli, hujjat, tarix, tasdiqlash va rad etish. Ota-ona kabinetida `/dashboard/attendance` orqali ariza yuboriladi. Dizayn uchun faqat sun’iy ma’lumotli maketlar ishlatildi.

## Qoidalar

- Ariza har doim **Kutilmoqda** bo‘lib yaratiladi; tasdiqlanmaguncha davomatga ta’sir qilmaydi. 1–3 kunni faqat o‘z sinfining amaldagi rahbari, uzoq muddatni amaldagi O‘IBDO‘ yoki direktor tasdiqlaydi. MMIBDO‘ga tibbiy arizalarni boshqarish vakolati berilmagan.
- Kasallik, oilaviy sabab, tibbiy ko‘rik, maktab nomidan musobaqa/olimpiada, boshqa. Butun kun yoki 1–12-darslardan tanlanganlari; tugash sanasi ham kiradi. Davr 1–93 kun. Kech kiritish oxirgi 7 kun bilan cheklangan.
- Kasallik 3 kundan ko‘p bo‘lsa haqiqiy hujjatsiz tasdiqlanmaydi. Hujjatsiz arizani saqlash mumkin; hujjat so‘rovi va zavuch ko‘rigi mavjud. Ota-ona telefon orqali rahbar yaratgan o‘z farzandi arizasiga ham hujjat biriktira oladi.
- Tasdiqlangan yozuv ochilgan va hali ochilmagan jadval darslariga **S** beradi. Oddiy fan o‘qituvchisi ariza yarata olmaydi va S ni qo‘lda chetlab o‘tolmaydi. Tibbiy izohlar fan jurnaliga berilmaydi.
- Mavjud ABSENT yozuvlari EXCUSED ga audit bilan o‘tadi. Tasdiqlash yakunlangan davomat varag‘ini yakunlangan holda saqlaydi. Nazoratda qatnashmagan o‘quvchiga NOT_SUBMITTED yoziladi; ball nolga aylantirilmaydi, qayta topshirish jurnalning mavjud oqimida bajariladi. Mavjud baholar yashirincha o‘chirilmaydi.
- Tasdiqlangan davrdagi “Kelmadi” SMS navbati bekor qilinadi. Yuborish ishchisi ham davr/darsni qayta tekshiradi. Xavf ogohlantirishlari EXCUSED ni sababsiz davomat sifatida hisoblamaydi.
- “Maktab topshirig‘i” davomat foizining maxrajidan chiqariladi: kunlik, oylik, sinf jurnali va hisobotlarda. Bosh sahifaning mavjud statistikasi umumiy davomat xizmatidan foydalanadi; sahifa tuzilishi o‘zgartirilmagan.
- Kelgan o‘quvchi uchun o‘qituvchi **Keldi** ni bosganda **Yo‘qlik yakunlansinmi?** so‘raladi. Tasdiqlash bugungi shu darsdan boshlab qolgan yo‘qlikni yakunlaydi; oldingi darslarning S tarixi qoladi. Keldi belgilash odatiy davomat saqlash oqimida bajariladi.
- Kesishgan, sababi va dars qamrovi bir xil arizalar birlashtiriladi. Tasdiqlangan davr kengaysa qayta tasdiqlash va zarur hujjat talab qilinadi. Turli sabab yoki dars qamrovi mos kelmasa, ularni yashirincha kengaytirish o‘rniga tekshirish so‘raladi. Birlashtirilgan yozuv tarixi saqlanadi.
- Faol davr tugagach holat avtomatik **Yakunlandi** deb ko‘rsatiladi. Kelgusidagi tasdiqlangan davrlar Faol tabida ko‘rinadi. Chorakda 15 dan ko‘p noyob sababli kun uchun ko‘rib chiqish belgisi bor.
- Bekor qilish yoki muddatidan oldin yakunlashda oldingi davomat atomar tiklanadi; tasdiqdan keyin ochilgan darslar uchun avvalgi noma’lum holat tiklanadi. Yopilgan chorakni bu amallar yashirincha qayta ochmaydi.

## Hujjat va ruxsat

Autentifikatsiya, CSRF, sessiya versiyasi, maktab va o‘quvchi qamrovi serverda qayta tekshiriladi. Ota-ona faqat amaldagi vasiylik bog‘lanishidagi farzandini ko‘radi; fan o‘qituvchisi tibbiy hujjat/ariza APIlariga kira olmaydi. Ro‘yxat, hisoblagich, tafsilot, fayl va eksport bir xil qamrovdan foydalanadi. Tasdiqlash/cancel parallel yozuv versiyasi bilan himoyalangan; takroriy yaratish requestKey bilan dublikat hosil qilmaydi. Zarur audit muvaffaqiyatsiz bo‘lsa tranzaksiya qaytadi.

PNG/JPEG/WebP yoki oddiy PDF, 2 MiBgacha. Rasmlar qayta kodlanadi. PDF 10 betgacha, obyekt/vaqt/xotira chegaralari bilan alohida workerda ochiladi; faol tarkib, skript, forma va fayl biriktirmalari rad etiladi, sahifalar yangi PDFga qayta yig‘iladi. Asl yuklama qayta tarqatilmaydi. Saqlangan hujjat shifrlangan; yuklab olish xususiy, no-store va attachment. Eksport haqiqiy XLSX bo‘lib, tibbiy hujjat/izohlarni olib chiqmaydi. Voqealar tarixi append-only, tasdiq/rad sabab/aktyor/vaqt serverdan olinadi.

Xabarlar mavjud kabinet/SMS navbatidan, ota-ona sozlamalari, joriy aloqa, vakolat va SMS budjeti bo‘yicha yuboriladi. **Telegram bot transporti repozitoriyda mavjud emas va bu o‘zgarish uni sozlamaydi.** Haqiqiy telefonlarga sinov xabarlari yuborilmadi.

## Yangilash

Yangi `202611010001_student_excuse_workflow` migratsiyasi va `pdf-lib` bog‘liqligi bor. Eski sababli yo‘qliklar APPROVED holatida saqlanadi; eski ariza checkbox’i haqiqiy hujjat deb hisoblanmaydi. Eski to‘g‘ridan-to‘g‘ri `/attendance/excuse` va `/attendance/void-excuse` yozish yo‘llari yangi tasdiqlash tartibini chetlab o‘tmaydi.

Ilovani to‘xtatgach:

```bat
npm ci
npm run db:migrate
npm run db:generate
npm run dev
```

## Tekshiruvlar

- Yangi haqiqiy API sinovlari: `tests/student-excuses.test.ts`; alohida mahalliy test bazasi, barcha migratsiyalar, haqiqiy sessiya/CSRF va cheklangan runtime roli bilan.
- Mavjud dars davomati sinovlari yangi tasdiqlash oqimiga moslashtirilgan; eski to‘g‘ridan-to‘g‘ri yozish yo‘li rad etilishi ham tekshiriladi.
- Jurnal, hisobot va audit regressiyalari; typecheck va API/web production build.
- Chromium: 1900/1366/390 px, ro‘yxat/tafsilot, oldindan hisoblash, dars tanlash, yaratish, tasdiq/rad sababi, eksport, ota-ona qamrovi, erta qaytish tasdig‘i va mobil overflow. Brauzer dizayn tekshiruvlari sun’iy API javoblarida; real API tekshiruvlari alohida.
- Butun `npm test` to‘plami qayta bajarilgani da’vo qilinmaydi. Haqiqiy maktab bazasiga bu muhitdan migratsiya qo‘llanmagan.

Yakuniy dalillar: 31 ta yangi API testi va 19 ta dars davomati testi muvaffaqiyatli; jurnal, baholash, hisobot va audit bo‘yicha 6 fayldagi 160 ta tekshiruv ham o‘tgan (bu to‘plamning ayrim testlari yangi API to‘plami bilan ustma-ust). Typecheck, to‘liq production build va production ko‘rinishidagi 20 ta Chromium tekshiruvi o‘tgan. Haqiqiy Telegram/SMS provayderiga sinov yetkazib berish qilinmagan; SMS transporti budjet/sozlama/ruxsatni qayta tekshirish bilan mock provayderda sinovdan o‘tgan.
