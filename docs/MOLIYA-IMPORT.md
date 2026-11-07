# Moliya Excel importi va doimiy ish haqi stavkalari

Foydalanuvchining 2026-11-07 dagi tasdiqlangan rejasi. Barcha sahifalardagi **Excel’dan import** tugmasi import maydonini sahifa pastida ochib, unga skroll qiladi. Modal ochilmaydi. Shriftlar, jadvallar va tugmalar mavjud ixcham moliya dizaynida.

## Namuna va ishlash

Har bir tur uchun ilovadan o‘zbekcha `.xlsx` namuna olinadi. To‘rtta varaq: **Yo‘riqnoma**, **Ma’lumotlar**, **Namuna**, **Ma’lumotnoma**. Faqat Ma’lumotlar import qilinadi. Namuna sun’iy misol, to‘lov topshirig‘i emas; kodlarni o‘zingizga ruxsatli Ma’lumotnomadan oling. Xodim va o‘quvchi ism bilan yashirin bog‘lanmaydi. Kassa/bankning doimiy kodi `H-…` ko‘rinishida avtomatik beriladi.

Namuna → fayl tanlash → tekshirish → qatorlar/summalar/ta’sirni ko‘rish → asos yozib tasdiqlash. Yangi yashil, yangilanadigan sariq, mavjud kulrang, xato qizil. Har bir qatorning ustunlarini ochib ko‘rish mumkin. Xatolar XLSX qilib yuklanadi; xatolar bor fayl saqlanmaydi. Oldindan ko‘rishda biznes yozuvlari saqlanmaydi. Tasdiqlashda barcha qatorlar, huquqlar, joriy qoldiq va manbalar yana tekshiriladi; manba o‘zgarsa import qayta tekshiriladi. Saqlash va audit bir tranzaksiyada.

Chegara: 100 qator, 5 MiB, 30 daqiqalik tekshiruv muddati; bir foydalanuvchiga bir yuklash va umumiy ikki parser, 15 daqiqada beshta yuklash. XLSX parseri amaldagi ZIP/XML/namespace/fayl/hajm tekshiruvlari va 5 soniya/128 MiB ishchi chegaralarini saqlaydi. Asl fayl saqlanmaydi; vaqtinchalik ma’lumot shifrlanadi. 24 soatdan eski import payloadlari shu foydalanuvchining keyingi yuklashlarida tozalanadi, qo‘llangan import kvitansiyasi va audit qoladi.

## Import turlari

| Tur | Natija |
|---|---|
| Xizmatlar | Direktor xizmat kodi va nomini yaratadi; mavjud kod boshqa nomga yashirin o‘zgarmaydi. |
| Kassa/bank hisoblari | Direktor yangi hisob va boshlang‘ich mablag‘ini kiritadi. Bu tushum emas; mavjud nomli hisobning qoldig‘i qayta yozilmaydi. |
| Doimiy ish haqi stavkalari | Xodim kodi, amal boshlanish oyi, asosiy haq, asos. Shu oydan keyingi oylarga olinadi. O‘zgarish yangi, o‘zgarmas versiya. |
| Oylik tuzatmalar | Xodim/oy, asosiy haq nazorati, qo‘shimcha haq, ushlanma va asos. Bir xodim/oyga bitta yozuv. KPI kiritilmaydi; ish haqi keyin Hisoblash orqali tayyorlanadi. |
| Ish haqi to‘lovlari | Faqat tasdiqlangan oylik hisobining barcha xodimlari bir martadan. Bir oy to‘plamida manba hisobi, sana va to‘lov hujjati bir xil; summalar hisobdagi yakuniy oyliklarga teng. To‘plam bir marta to‘lanadi. |
| Xarajat so‘rovlari | Qoralama yoki Yuborish holati. Pul chiqimi hali yo‘q. |
| Haqiqiy chiqimlar | Tasdiqlangan xarajat raqami, summa, sana, hujjat va asos; faqat haqiqiy to‘lovni qayd etadi. |
| Kirimlar | O‘quvchi, to‘lovchi, summa, sana/usul, hisob, hujjat, ixtiyoriy hisob raqami/taqsimlash. Ortiqcha mablag‘ avansda qoladi. |
| Shartnomalar | O‘quvchi, vakolatli to‘lovchi, yil, xizmatlar va to‘lanadigan oylar. Takroriy xizmat/oy shartnomasi rad etiladi. |
| Hisoblar | Shartnoma va oy bo‘yicha qoralama hisob. Ixtiyoriy nazorat summasi server hisobiga teng bo‘lsin. Hisob chiqarish alohida amal. |
| O‘quv tariflari | Xizmat, sinf bosqichlari, narx va muddat. Direktor tasdiqlaydi yoki buxgalter so‘rov yuboradi. Eski chiqarilgan hisob o‘zgarmaydi. |
| Chegirmalar | Shartnoma/xizmat, Foiz yoki Summa, qiymat, muddat va sabab. Direktor tasdig‘i va ustma-ust chegirma cheklovi saqlanadi. |
| Budjetlar | Direktor oy/toifa bo‘yicha reja summasi kiritadi; bu pul chiqimi emas. |
| Qaytarishlar | Asl to‘lovga bog‘langan so‘rov. Tasdiq va haqiqiy pul qaytarish alohida. |
| Ichki o‘tkazmalar | Ikki hisob orasidagi haqiqiy o‘tkazma. Umumiy tushum/xarajatni oshirmaydi. |
| O‘quvchi boshlang‘ich qoldig‘i | Oldingi tizimdagi qarz/avans, tegishli tasdiq bilan. Boshqa moliyaviy tarixdan oldin, bir marta; yangi tushum emas. |

Mavjudlarni yangilash faqat stavka, oylik tuzatmalari va budjetda ishlaydi. Tasdiqlangan/to‘langan hisobni fayl orqali qayta yozib bo‘lmaydi. Hisobotlar, balans, tasdiqlash vakolati va audit sana-soati Excel’dan olinmaydi.

## Doimiy stavka va har oylik hisob

Asosiy stavka bir marta belgilanadi, har oy qayta yozish shart emas. Amal boshlanish **oyi** tanlanadi; kunbay yashirin hisoblash qilinmaydi. Yangi oyda Hisoblash bosilganda amaldagi stavka asosida oylik yozuvi tayyorlanadi. Qo‘shimcha haq va ushlanmalar oldingi oydan ko‘chirilmaydi.

Yangi stavka yangi versiya sifatida saqlanadi. Ochiq hisobdagi manba o‘zgarsa eski hisobni qayta hisoblash talab qilinadi. To‘langan oyga ta’sir qiluvchi orqa sanali stavka o‘zgarishi rad etiladi. Avvalgi versiyadagi eng so‘nggi asosiy haq migratsiyada doimiy stavka asosiga ko‘chiriladi; oylik qo‘shimcha/ushlanma ko‘chirilmaydi, tarixiy oyliklar qayta yozilmaydi.

## Arifmetik formulalar: faqat moliya istisnosi

Foydalanuvchi tasdiqlagan istisno **faqat `finance-*` shablonlarining Ma’lumotlar varag‘idagi belgilangan son ustunlari** uchun. Boshqa importlarning formula taqiqi o‘zgarmaydi. Excel yoki boshqa tashqi hisoblash dvigateli ishga tushirilmaydi.

Ruxsat: son, `+ - * /`, qavs, shu qatordagi boshqa oddiy son katagiga murojaat (`=5000000*0.5`, `=(C2+D2)/2`). Qabul qilinmaydi: SUM/IF/boshqa funksiyalar, boshqa qator/varaq/fayl, makros, DDE, tashqi manba, formulali katakka zanjir/o‘ziga murojaat, daraja/operator kengaytmalari, nolga bo‘lish, chegaradan chiqqan qiymat. Ifoda 200 belgi, amallar va chuqurlik cheklangan.

Katakdagi `<f>` ifodasi cheklangan arifmetik parserda qayta hisoblanadi; `<v>` keshlangan natijasi ishonchli deb olinmaydi. Matn ko‘rinishidagi `=...` ham faqat belgilangan son ustunida shu hisoblagichga o‘tadi. Pul Decimal bilan hisoblanib, oxirida ROUND_HALF_UP bo‘yicha ikki kasrga yaxlitlanadi; formula, tayanch qiymatlar va hisoblangan natija auditda qayd etiladi. Xato XLSX eksportida formulalar matn bo‘lib qoladi.

## Sana, takrorlar va uzilgan javob

Operatsiya sanasi Excel’dan; bo‘sh sana tekshirish paytida bugungi Toshkent sanasi bilan to‘ldiriladi va tasdiqlashgacha o‘zgarmaydi. Tizimga kiritilgan haqiqiy sana-soat server tomonidan alohida yoziladi. Tarixiy operatsiyaning noma’lum soati bugungi soat bilan almashtirilmaydi.

Bir xil nom/summa xarajat bir necha haqiqiy operatsiya bo‘lishi mumkin. Har biri yangi raqam va kiritilgan sana-soat bilan saqlanadi. Bir importni takror tasdiqlash esa o‘sha kvitansiyani qaytaradi. Oldingi fayl yana yuklansa ogohlantirish chiqadi; yangi xarajat/kirim/o‘tkazma uchun alohida tanlov va asos talab qilinadi. Bankning oldin qayd etilgan to‘lov operatsiyasi raqami takror qo‘llanmaydi. Oylik xodim/oy va oylik to‘plami cheklovlari yangi fayl bilan ham chetlab o‘tilmaydi.

Javob uzilsa forma bloklanadi, **Ayni import natijasini tekshirish** o‘sha kalit va mazmunni qayta yuboradi. Natija aniqlanmaguncha yangi pul amali ochilmaydi. Kvitansiya, xato fayli va tekshiruvni faqat import egasi, joriy vakolati bilan oladi; kassir hisobi ruxsati bekor qilinsa eski importi ham ochilmaydi.
