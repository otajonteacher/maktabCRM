# Fan va o‘qituvchi biriktirish

Dars jadvali menyusidagi birinchi bo‘lim. Sinf–fan matritsasi, o‘qituvchi yuklamasi va davrlar bo‘yicha biriktirish yozuvlari bitta ma’lumot manbasidan olinadi. Raqam va ismlar bazadan olinadi; dizayn rasmlaridagi namunalar bazaga yozilmaydi.

## Ishlash tartibi

- Katak sinf va fan bilan oynani ochadi. Bir nechta sinf yoki bosqichdagi barcha sinflarni tez tanlash mumkin.
- Faqat fanga malakasi va butun davrga ish muddati mos o‘qituvchi tanlanadi. Nomzodlar yuklama bo‘yicha tartiblanadi. Fan yo‘q bo‘lsa, direktor xodim profilini alohida oynada ochib fan qo‘shishi mumkin; boshqa rollarga bu tahrirlash huquqi berilmaydi.
- Bitta fan soati ikki o‘qituvchiga bo‘linadi, masalan 3 + 2. Har qism alohida jadval manbasi bo‘lib, darslari bir vaqtda emas, ajratilgan soat miqdorida joylashtiriladi. Sinf/daraja guruhlarining parallel darslari bu taqsimotdan farq qiladi va o‘z bo‘limlarida boshqariladi.
- Fan rejasining kutilgan soati ajratilgan soatdan alohida saqlanadi. Birinchi biriktirishda belgilangan soat boshlang‘ich reja bo‘ladi; avvalgi yozuvlar migratsiyada saqlanadi. Kam/ortiqcha taqsimot matritsada ko‘rsatiladi. Fan rejasini ham o‘zgartirish zarur bo‘lsa, oynadagi alohida belgi bilan tasdiqlanadi va audit qilinadi. Mos kelmagan reja bilan yangi jadval nashr qilinmaydi.
- Me’yor hozir haftasiga 18 akademik soat. Yuklama bir vaqtda amal qiladigan davrlarning eng katta haftalik yig‘indisi; ketma-ket davrlar qo‘shilib hisoblanmaydi. Almashtiriladigan oldingi soat ham ikkinchi marta qo‘shilmaydi. Guruh darslari har guruh bo‘yicha bir marta hisoblanadi. Me’yordan oshish ogohlantirish va foydalanuvchi tasdig‘i bilan saqlanadi.
- Butun yil, ochiq chorak yoki sana oralig‘i tanlanadi. Yangi o‘zgarishlar bugundan yoki kelgusi sanadan amal qiladi; yopilgan chorak o‘zgartirilmaydi. Mavjud yozuv tanlangan davrda almashtiriladi, oldingi va undan keyingi davrlar saqlanadi. O‘chirish o‘rniga sana bilan tugatish ishlatiladi.
- Saqlashdan oldin ta’sirlanadigan haftalik dars yozuvlari ko‘rsatiladi. Nashrdagi darslar yangi manbalarga o‘tkazilib, o‘qituvchi/xona/sinf to‘qnashuvlari qayta tekshiriladi. Soat yetmasa yoki himoyalangan zamena/jurnal yozuvi o‘zgarishga yo‘l qo‘ymasa, butun tranzaksiya qaytariladi.
- Eski baho va davomat, dars seriyasi va biriktirish tarixi saqlanadi. Jurnal huquqi biriktirish hamda tegishli nashr etilgan dars orqali tekshiriladi; jadvalsiz umumiy sinfga kirish huquqi berilmaydi.
- Xodim tahrirlash oynasida shu manbadan sinflar va haftalik yuklama ko‘rinadi. Yuklama eksporti ish haqi va KPI uchun ma’lumot beradi; ushbu o‘zgarish pul operatsiyasi yoki avtomatik KPI balli yaratmaydi.

## Nusxa va Excel

O‘tgan yil oxiridagi butun sinf biriktirishlari tanlanadi. Moslashtirishni bir xil bosqich (5A → 5A) yoki o‘quvchilar bilan keyingi bosqich (5A → 6A) qilib belgilash mumkin. Sinf belgisi ham mos bo‘lishi kerak. Guruh sxemalari avtomatik nusxalanmaydi. Mos kelmagan sinf yoki o‘qituvchi natijada xato sifatida ko‘rsatiladi; barcha xatolar tuzatilmaguncha saqlash yopiq.

Ilovadagi himoyalangan namuna ishlatiladi: `biriktirish-namuna.xlsx`, versiya `maktabcrm:assignments:v1`. Faqat **Malumotlar** varag‘i import qilinadi.

| Ustun | Qiymat |
|---|---|
| Sinf kodi | Tanlangan yildagi faol sinf, masalan 5A |
| Fan kodi | Faol fan kodi |
| O‘qituvchi kodi | Xodimlar bazasidagi kod, masalan ustoz001 |
| Haftalik soat | Birinchi o‘qituvchiga beriladigan butun son |
| Boshlanish sanasi | YYYY-MM-DD |
| Tugash sanasi | YYYY-MM-DD, shu kun ham kiradi |
| Ikkinchi o‘qituvchi kodi | Ixtiyoriy, birinchidan boshqa mos o‘qituvchi |
| Ikkinchi o‘qituvchi soati | Ikkinchi o‘qituvchi bo‘lsa majburiy |

Bir qatorda jami 1–30 soat, faylda 1–200 qator, hajm 5 MiBgacha. Bitta faylda sinf–fan takrorlanmaydi. Formulalar, makros, tashqi bog‘lanish, faol obyektlar va soxta XLSX mavjud qat’iy ZIP/XML tekshiruvi va cheklangan worker orqali rad etiladi. Asl fayl saqlanmaydi yoki tashqi xizmatga yuborilmaydi.

Natija 15 daqiqalik, foydalanuvchi va maktabga bog‘langan oldindan ko‘rishda saqlanadi. Tasdiqlashda ruxsat, muddat, malaka va joriy ma’lumot izi qayta tekshiriladi. Takror tasdiqlash oldingi natijani qaytaradi. Biriktirishlar va audit bitta tranzaksiyada saqlanadi.

## Ruxsat va tekshiruv

Boshqaruv direktor va amalda ishlayotgan O‘IBDO‘/MMIBDO‘ yordamchisiga serverda tekshiriladi. O‘qituvchi, buxgalter, ota-ona va o‘quvchi boshqaruv ro‘yxati, statistika, import yoki eksportni ocholmaydi. Xodim ma’lumotini tahrirlashning mavjud direktor cheklovi saqlanadi.

`teaching assignment matrix:` API sinovlari ko‘p sinf/split, davr/tarix, yuklama, CSRF/ruxsat, begona ID/preview, audit xatosida rollback, xususiy import, nusxa va jadval bilan bog‘lanishni tekshiradi. Bog‘liq timetable va substitution sinovlari ham regressiya tekshiruvidan o‘tadi. Brauzer tekshiruvlari faqat sun’iy ma’lumot bilan bajariladi.

O‘rnatishda yangi `202610300001_teaching_assignment_matrix` migratsiyasi va Prisma klienti kerak: `npm run db:migrate`, `npm run db:generate`.
