# MaktabCRM — majburiy maxfiylik va xavfsizlik siyosati

**Tasdiqlangan talab:** foydalanuvchining 2026-10-08 dagi ko‘rsatmasi.

**Qamrov:** har bir kod o‘zgarishi, API, ma’lumotlar bazasi, fayl, eksport, audit, ishlab chiqish muhiti va production infratuzilmasi.

**Holat:** ishlab chiqish va chiqarish mezonlari; hujjatning mavjudligi bu himoyalar allaqachon amalga oshirilganini anglatmaydi.

## 1. Asosiy qoida

Maktab o‘quvchilari, ota-onalari, xodimlari va moliyaviy ma’lumotlar faqat vakolatli foydalanuvchiga, uning vazifasi uchun zarur qamrovda beriladi. Maxfiylik va xavfsizlik qo‘shimcha imkoniyat emas, har bir vazifaning majburiy qabul mezonidir.

Har bir o‘zgarishdan oldin [AGENTS.md](../AGENTS.md) va ushbu hujjat o‘qiladi. Har bir o‘zgarish yakunida tegishli xavfsizlik tekshiruvlari bajariladi va natijasi qayd etiladi. Mutlaq xavfsizlik kafolatlanmaydi; aniqlangan jiddiy zaifliklar yashirilmaydi va chiqarishdan oldin bartaraf qilinadi.

## 2. Autentifikatsiya va sessiyalar

- Parollar faqat Argon2id xeshi sifatida saqlanadi; tiklab olinadigan parol saqlanmaydi.
- Direktor va buxgalter uchun TOTP autentifikatori talab qilinadi. TOTP siri shifrlanadi; tiklash kodlari himoyalanadi va bir marta ishlatiladi.
- Login, MFA va parolni tiklash urinishlari cheklanadi. Akkaunt mavjudligini oshkor qiladigan javoblardan saqlaniladi.
- Sessiyalar muddati, bekor qilish va huquq o‘zgarganda sessiyani qayta tekshirish mexanizmi bo‘ladi.
- Sessiya cookie’lari `Secure`, `HttpOnly` va tegishli `SameSite` bilan sozlanadi. Cookie orqali bajariladigan o‘zgartirishlarda CSRF himoyasi bo‘ladi.
- MFA yoki sessiyani tiklash odatiy himoyani chetlab o‘tish yo‘liga aylanmasligi kerak.
- Direktorning amaldagi sessiyasida odatiy moliya ko‘rish so‘rovlari qayta 2FA talab qilmaydi. Huquq o‘zgartirish, eksport va himoyalangan amallarda amalga bog‘langan tasdiq ishlaydi. Bosh sahifaning moliyaviy ko‘rsatkichlari maktab va ko‘rish vakolati, moliya faollik muddati hamda favqulodda rejim tekshiruvidan o‘tganda qaytadi.
- Direktor bergan moliya ruxsatiga ega o‘rinbosarning kirishdagi 2FA tasdig‘i odatiy moliya ko‘rish uchun shu sessiya davomida amal qiladi. Server ruxsatni, sessiya muddati va faolligini, favqulodda rejimni hamda eksport va himoyalangan amallar uchun alohida tasdiqni tekshiradi.

## 3. API va ma’lumotga kirish

- Maxfiy ma’lumotli barcha endpointlar serverda autentifikatsiya va vakolat tekshiradi. Ruxsat aniq belgilanmagan bo‘lsa, so‘rov rad etiladi.
- Tekshiruv amal, obyekt, maydon va bog‘lanish darajasida bajariladi. Faqat rol tekshirish yetarli emas.
- O‘qituvchi o‘ziga biriktirilgan sinf/guruh bilan ishlaydi. Ota-ona faqat bog‘langan farzandiga, o‘quvchi faqat ruxsat berilgan o‘z ma’lumotiga kira oladi.
- Bir foydalanuvchida bitta rol bo‘ladi. Yordamchi huquqlarini faqat vakolatli direktor sozlaydi; foydalanuvchi o‘z huquqini oshira olmaydi.
- Mijoz yuborgan foydalanuvchi, rol, egasi, tasdiqlovchi va obyekt IDlari serverdagi ishonchli ma’lumot bilan tekshiriladi.
- Ro‘yxat, qidiruv, hisoblagich, dashboard, diagramma, eksport, fon vazifalari va jonli yangilanishlar ham ayni qamrov bilan cheklanadi.
- Javoblar ruxsat berilgan maydonlardan tuziladi. ORM obyektini barcha ichki maydonlari bilan qaytarish mumkin emas.
- Kesh kalitlari tegishli foydalanuvchi/ruxsat qamrovini hisobga oladi; bir foydalanuvchining ma’lumoti boshqasiga berilmaydi.
- Login va minimal health kabi zarur ochiq endpointlar shaxsiy/moliyaviy ma’lumot, sir yoki infratuzilma tafsilotini oshkor qilmaydi.
- CORS, menyuni yashirish yoki manzilni bilmaslik autentifikatsiya/vakolat tekshiruvini almashtirmaydi.

## 4. Kiritiladigan ma’lumot va xatolar

- Kiruvchi ma’lumotlar turi, chegarasi, formati va hajmi tekshiriladi; boshqariladigan maydonlarni mijoz erkin o‘zgartira olmaydi.
- SQL parametrli so‘rovlar yoki xavfsiz Prisma amallari bilan bajariladi. Tekshirilmagan qiymat SQL satriga qo‘shilmaydi.
- XSS, CSRF, xavfli URL, yo‘l bo‘ylab chiqish va ortiqcha resurs sarflashga qarshi tegishli himoyalar bo‘ladi.
- Production javoblari stack trace, SQL, baza manzili, token yoki konfiguratsiyani oshkor qilmaydi.
- Oddiy loglar sezgir so‘rov/javob tanasi, hujjat, parol, sessiya yoki MFA qiymatlarini yozmaydi.

## 5. Fayllar va eksport

- O‘quvchi hujjatlari, moliyaviy fayllar va eksportlar ommaviy statik katalogda saqlanmaydi.
- Fayl olish/yaratish/yuklab olishda foydalanuvchi va obyektga ruxsat tekshiriladi.
- Fayl mazmuni, haqiqiy turi, hajmi va nomi tekshiriladi; nom bajariladigan yo‘l sifatida ishlatilmaydi. Ishonchsiz fayllar xavfga mos zararli mazmun tekshiruvidan o‘tadi.
- Vaqtli havolalar zarur bo‘lsa, qamrovi cheklangan va qisqa muddatli bo‘ladi; doimiy ommaviy havola berilmaydi.
- CSV va boshqa eksportlarda ruxsatdan tashqari maydonlar chiqarilmaydi; formula injection kabi format xavflari hisobga olinadi.
- O‘quvchi, xodim/o‘qituvchi va jadval importida faqat `.xlsx` qabul qilinadi. `.xls`, `.xlsm`, `.xlsb`, CSV, arxiv yoki boshqa fayl `.xlsx` deb nomlanganida ham server haqiqiy mazmunni tekshiradi va rad etadi. Bu cheklov boshqa bo‘limlardagi ruxsatli profil rasmi yoki hujjat turlarini bekor qilmaydi.
- XLSX ichidagi VBA/XLM makroslari, katak formulalari, DDE, tashqi manbalar/bog‘lanishlar, OLE/ActiveX va ichiga joylangan obyektlar rad etiladi. Formula bajarilmaydi, uning keshlangan natijasi ham oddiy ma’lumot sifatida olinmaydi. Parser tashqi URL, XML entity yoki foydalanuvchi kodini bajarmaydi.
- ZIP/XML tuzilishi, arxivdagi yo‘llar, yozuvlar soni, ochilgan hajm, satr/ustun/katak va ishlash vaqti cheklanadi. Import fayli private karantinda bo‘ladi; tekshiruv bajarilmasa yoki zararli mazmun aniqlansa saqlashga o‘tilmaydi. Shaxsiy fayl tashqi ommaviy virus tekshiruv xizmatiga yuborilmaydi.
- 2026-10-09 dagi foydalanuvchi qaroriga ko‘ra, faqat ma’lumot ajratadigan Excel importi ClamAVga bog‘liq emas. Server ruxsatli OOXML qismlarini qat’iy tekshiradi va cheklangan workerda matn qiymatlarini oladi; asl XLSX saqlanmaydi yoki qayta berilmaydi. Parser xatosida/timeoutda import rad etiladi. Antivirusni chetlab o‘tuvchi rejim yo‘q; bu oqimning tekshiruvi ZIP/XML va maydon tekshiruvlaridir. Boshqa hujjat/rasm yuklash oqimlari uchun xavfga mos himoya alohida belgilanadi.
- Shablon olish, yuklash, oldindan ko‘rish, natija/xatoni olish va tasdiqlashning har biri serverda vakolat va tegishli import ishiga egalikni tekshiradi. To‘g‘ridan-to‘g‘ri API orqali yuborish bu tekshiruvlarni chetlab o‘tmaydi.
- Tekshirilgan ma’lumotlar qayta tekshirilgach tranzaksiyada saqlanadi; qayta tasdiqlash yoki parallel so‘rov dublikat yaratmaydi. Importda parol, rol/permission, sessiya, server aktyori, audit va vasiy kirish vakolati kabi boshqariladigan maydonlar qabul qilinmaydi.
- Amaldagi shartnoma va salbiy sinovlar: [EXCEL-IMPORT.md](EXCEL-IMPORT.md). Hujjatdagi talablar implementatsiya va sinov dalilisiz ishlayotgan himoya deb ko‘rsatilmaydi.

## 6. Sirlar, ma’lumotlarni saqlash va infratuzilma

- Sirlar Git, brauzer kodi, konfiguratsiya namunasi, chat yoki oddiy logga yozilmaydi. Faqat tegishli maxfiy saqlash mexanizmi ishlatiladi.
- Ishlab chiqish, test va dizayn namunalarida sun’iy ma’lumotlar ishlatiladi. Haqiqiy maktab ma’lumotlari sinov uchun ko‘chirib olinmaydi.
- Faqat zarur ma’lumot yig‘iladi; saqlash muddati, o‘chirish va arxivlash qoidalari productiondan oldin belgilanadi. Auditda ham keraksiz sezgir ma’lumot saqlanmaydi.
- Tashqi trafik HTTPS orqali bo‘ladi. Baza, boshqaruv, debug va maxfiy API hujjatlari ommaga ochilmaydi.
- Baza va servis akkauntlari eng kam zarur vakolat bilan ishlaydi.
- Sezgir saqlangan ma’lumot va zaxiralar tegishli shifrlash bilan himoyalanadi; kalitlar ma’lumotdan alohida saqlanadi. Kalit almashinuvi va kirish nazorati rejalashtiriladi.
- Zaxira nusxalari cheklangan kirish bilan saqlanadi; zaxiradan tiklash amalda tekshiriladi.
- TLS, paket imzosi yoki checksum tekshiruvi muammoni chetlab o‘tish uchun o‘chirilmaydi.
- Deploy dalilisiz ushbu infratuzilma himoyalari ishlayapti deb aytilmaydi.

## 7. Moliyaviy operatsiyalar va audit

- Pul PostgreSQL `NUMERIC` va Prisma `Decimal` bilan saqlanadi; suzuvchi nuqtali sonlar moliyaviy hisob uchun ishlatilmaydi.
- Tegishli moliyaviy yozuvlar va zarur audit bitta tranzaksiyada saqlanadi. Qisman bajarilgan operatsiya muvaffaqiyatli hisoblanmaydi.
- Idempotentlik, noyob cheklovlar va tegishli parallel ishlash nazorati bir operatsiyaning takror bajarilishini oldini oladi.
- Chegirma, qaytarish, qayta hisoblash va boshqa tasdiqlanadigan amallar serverdagi vakolat va tasdiq qoidalariga bo‘ysunadi.
- Audit barcha rollarning muhim o‘zgarishlarini, jumladan baho, davomat, moliya, huquq, jadval va maktab sozlamalarini qamrab oladi.
- Audit aktyori va vaqti serverda aniqlanadi. Amal, obyekt, tegishli oldingi/yangi qiymatlar va zarur sabab saqlanadi.
- Parol, token, MFA siri, tiklash kodi va boshqa sirlar auditdagi oldingi/yangi qiymatlarga ham tushmaydi.
- Ilova foydalanuvchilari, shu jumladan direktor, audit yozuvlarini UI/API orqali tahrirlay yoki o‘chira olmaydi. Auditni ko‘rish va eksport qilish vakolat bilan cheklanadi.
- Bosh sahifa so‘nggi yozuvlarni, alohida jurnal esa vakolatli foydalanuvchiga filtrlangan tarixni beradi.
- Autentifikatsiya va ruxsat rad etilishi kabi xavfsizlik hodisalari sirlarni oshkor qilmasdan qayd etiladi.
- Cheklanmagan infratuzilma administratori qarshisida texnik jihatdan mutlaq o‘zgarmaslik va’da qilinmaydi.

## 8. Vaqt va jurnalni qayta ochish

- Baholash/davomatning 20:00 cheklovi serverda `Asia/Tashkent` bo‘yicha tekshiriladi; mijoz soati yoki yopiq maydon yetarli emas.
- Qayta ochish ruxsati vakolatli direktor/yordamchi tomonidan beriladi va qamrov, sabab, boshlanish/tugash va auditni talab qiladi.
- Ruxsat tugashi serverda har bir tegishli amal uchun tekshiriladi; ruxsat boshqa foydalanuvchi yoki darsga tarqalmasligi kerak.

## 9. Har bir o‘zgarish uchun tekshiruv

O‘zgarish ta’sir qilgan qismlar bo‘yicha quyidagilar ko‘rib chiqiladi:

- Tizimga kirmagan foydalanuvchi maxfiy endpointga kira olmasligi.
- Noto‘g‘ri rol yoki boshqa sinf/farzand/obyekt IDsi orqali ma’lumot olish/o‘zgartirish rad etilishi.
- Maydon, qidiruv, statistika, kesh, fayl va eksport orqali ortiqcha ma’lumot chiqmasligi.
- Kiruvchi so‘rov huquq, egasi yoki tasdiqlovchini yashirincha almashtira olmasligi.
- Sessiya, CSRF, login/MFA cheklovi va tiklashdagi tegishli salbiy holatlar.
- Takroriy/parallel moliyaviy so‘rovning ikkinchi to‘lovni yaratmasligi, xatoda tranzaksiya qaytishi va auditning mosligi.
- 20:00, vakolatsiz qayta ochish va muddati tugagan ruxsat holatlari.
- Bog‘liq dependency zaifliklari hamda mavjud build, typecheck va funksional tekshiruvlar.

Tekshiruvlar o‘zgarishga mos tanlanadi. Kosmetik o‘zgarish uchun keraksiz takroriy test yozilmaydi, ammo maxfiy ma’lumotning ko‘rinishi tekshiriladi. Natijada bajarilgan, muvaffaqiyatsiz, o‘tkazib yuborilgan va to‘siq sababli bajarilmagan tekshiruvlar ajratiladi. Nol test yoki bajarilmagan buyruq muvaffaqiyat deb ko‘rsatilmaydi.

## 10. Chiqarish va keyingi xizmat

- O‘zgartirilgan qismdagi jiddiy xavfsizlik kamchiligi tuzatilmaguncha productionga chiqarilmaydi.
- Xavfsizlik tekshiruvlari o‘chirib qo‘yilmaydi va sun’iy muvaffaqiyat bilan almashtirilmaydi.
- Productiondan oldin infratuzilma, kalitlar, zaxira/tiklash, ma’lumot saqlash muddati va monitoring alohida tekshiriladi.
- Ishga tushgandan keyin yangilanishlar, zaifliklarni kuzatish, sessiya/kalitlarni bekor qilish va hodisaga javob jarayoni davom etadi.
- Har bir ish yakunida nima o‘zgargani, qanday xavfsizlik tekshiruvlari bajarilgani va nimalar hali tasdiqlanmagani ochiq yoziladi.

### Dars davomati uchun alohida vaqt qoidasi (2026-10-30)

Foydalanuvchining yangi davomat rejasi bo‘yicha `Davomat` bo‘limida belgilash dars boshlanishidan kun oxirigacha, o‘qituvchi/sinf rahbarining sababli tuzatishi keyingi 2 kun ichida ochiq. Keyin faqat amaldagi zavuch yoki direktor sabab bilan tuzatadi. Yopilgan chorak/arxiv himoyasi, o‘z darsi/sinfi qamrovi va atomar audit saqlanadi. Baholashning 20:00 cheklovi o‘zgarmaydi. Ishlash tafsilotlari: [Dars davomati](DARS-DAVOMATI.md).

### Elektron jurnalning yangi baholash muddati (2026-10-30)

Foydalanuvchining elektron jurnal bo‘yicha aniq talabi asosida baholar uchun eski 20:00 chegarasi dars sanasidan keyingi 3 kalendar kun oxirigacha (Asia/Tashkent) o‘zgartirildi. Yangi siyosatda bu muddat faqat qisqartiriladi. Dars egasi va amaldagi biriktirish serverda tekshiriladi; muddatdan keyingi tuzatish darsga bog‘langan vaqtli ruxsat va sabab talab qiladi. Yopilgan chorak uchun faqat direktor qayta ochishi mumkin. Davomatning 2 kunlik muddati bundan alohida, o‘zgarmaydi. Baho, audit va xabarnoma navbati atomar saqlanadi; yo‘qlikdagi o‘quvchiga ball qo‘yish standarti serverda to‘siladi. Yangi siyosat eski choraklarning saqlangan natijalarini qayta yozmaydi.

### Rasmiy sababli yo‘qlik — 2026-11-01

Foydalanuvchining yangi talabi bo‘yicha, tasdiqlangan sababli yo‘qlik arizasi oxirgi 7 kun ichidagi ABSENT yozuvlarini EXCUSED ga rasmiy asos va audit bilan o‘tkazishi mumkin. Bu umumiy davomat tuzatish oynasini kengaytirmaydi. 3 kungacha faqat o‘z sinf rahbari, uzoq muddatga amaldagi O‘IBDO‘ yoki direktor tasdiqlaydi; yopilgan chorakka tasdiq orqali yashirincha o‘zgartirish kiritilmaydi. Oddiy fan o‘qituvchisi tibbiy ariza/hujjatga kira olmaydi; unga faqat natijaviy S va o‘z darsida erta kelishni tasdiqlash imkoni beriladi. Hujjat shifrlangan, yuklab olish qamrovli va xususiy. Batafsil: [Sababli yo‘qliklar](SABABLI-YOQLIKLAR.md).

### Moliya importidagi cheklangan arifmetika — 2026-11-07

Foydalanuvchi tasdiqlagan [moliya importi rejasi](MOLIYA-IMPORT.md) bo‘yicha faqat moliya shablonining Ma’lumotlar varag‘idagi ruxsatli son ustunlarida cheklangan arifmetik ifoda qabul qilinadi. Sonlar, + - * /, qavs va shu qatordagi oddiy son kataklari alohida cheklangan parserda Decimal bilan hisoblanadi; Excel bajarilmaydi va keshlangan natija ishlatilmaydi. Funksiya, makros, tashqi manba, boshqa qator/varaq, formulalar zanjiri va xavfli tuzilmalar taqiqi saqlanadi. O‘quvchi, xodim, jadval va boshqa importlarning katak formulasi taqiqi o‘zgarmaydi. Moliyaviy tasdiq, KPI, audit muallifi/vaqti va vakolatlar fayldan olinmaydi.

### Ota-ona kabinetida To‘lovlarni ko‘rsatish — 2026-11-20

Foydalanuvchining yangi talabi bo‘yicha ota-ona kabinetidagi hisob, to‘lov tarixi, kvitansiya va shartnoma uchun direktor boshqaradigan `FinancePolicy.parentPaymentsVisible` qo‘llanadi (standart yoqilgan). Faol maktab tasdiqlagan kabinet bog‘lanishi va moliya moduli/qarz maydonining ko‘rish ruxsati saqlanadi; boshqa farzand yoki maktabga kirish berilmaydi. Ko‘rinish o‘chirilganda API va eksport ham rad etiladi. Bu qoida billing/to‘lovchi huquqini bermaydi: eski moliya endpointlari va to‘lovchi tanlashdagi `financialAccess` o‘zgarmaydi. Sozlama faqat direktor tomonidan versiya, sabab, CSRF, qayta tasdiq va atomar audit bilan o‘zgartiriladi. Onlayn to‘lov tizimi ulanmaydi.

### O‘IBDO‘ning akademik nazorat kabineti — 2026-11-20

Foydalanuvchi aniqlashtirishiga ko‘ra yangi kabinet O‘IBDO‘ uchun; MMIBDO‘ning mavjud cheklovlari va eski domen vakolatlari o‘zgarmaydi. Akademik nazorat o‘quvchi/ota-ona yoki xodim hisobini yaratish, moliyani yuritish va KPI yakuniy tasdig‘ini bermaydi. O‘IBDO‘ uchun eski qo‘shimcha ruxsat moliya yoki xodim hisoblari bo‘limini ochmaydi. Kompozit statistika va tasdiqlash ro‘yxatlarida ham modul/maydon ruxsati serverda qayta tekshiriladi. O‘qituvchining jurnal tuzatish so‘rovi faqat o‘z darsi uchun; O‘IBDO‘ qarori vaqtli grant va majburiy audit bilan atomar saqlanadi, yopilgan chorak himoyasini chetlab o‘tmaydi. Batafsil: [O‘rinbosar kabineti](ORINBOSAR-KABINETI.md).

### Xodimlarga direktor yaratadigan login/parol kartalari — 2026-11-21

Foydalanuvchi tasdiqlagan yangi oqimda xodimlar uchun taklif o‘rniga faqat direktor mavjud kadr yozuvidan avtomatik login va vaqtinchalik parol yaratadi; bitta yoki tanlangan xodimlarning kartalarini himoyalangan PDFda tarqatadi. Doimiy/shaxsiy parol faqat Argon2id xeshida qoladi. Tasdiqlangan vaqtinchalik tarqatish nusxasi egasi, amaldagi sessiya va xavfsizlik versiyasiga bog‘langan shifrlangan 10 daqiqalik paketda saqlanishi mumkin; u eski umumiy paket yo‘llarini ochmaydi. Ishlayotgan hisoblar paroli o‘zgarmaydi. Qabul qilinmagan amaldagi xodim taklifi faqat aniq preview va direktor tasdig‘idan keyin shu hisobning o‘zida vaqtinchalik parolga o‘tkaziladi; eski havola/sessiyalar bekor qilinadi. Birinchi kirishda parol almashtirish, tegishli MFA, CSRF, so‘rovga bog‘langan qayta tasdiq, atomar audit va eksport himoyalari saqlanadi. [Amaldagi tartib](XODIM-LOGIN-PAROL-KARTALARI.md).

### Login kartalarini bir bosishda tarqatish — 2026-11-21

Foydalanuvchining yangi aniq ko‘rsatmasi bo‘yicha direktorning xodim/ota-ona loginini yaratishi va shu vaqtinchalik kartalarni PDF qilib olishi qo‘shimcha sabab hamda so‘rovga bog‘langan autentifikator oynasisiz bajariladi. Istisno faqat `POST /staff-logins/create`, `POST /staff-logins/cards/pdf`, `GET /staff-logins/packages/:id/pdf`, `POST /parent-access/issue` (ISSUE rejimi) va `POST /parent-access/packages/export` uchun. Oddiy tizimga kirishdagi MFA, boshqa xavfli amallar/tiklashning qayta tasdig‘i, direktor vakolati, faol sessiya/versiya, CSRF, yozuv/maktab/paket qamrovi, eksport ruxsati, favqulodda rejim, limit va atomar audit saqlanadi. Audit uchun amal tavsifi serverda beriladi. Oldingi bo‘limdagi umumiy qayta tasdiq talabi shu aniq yo‘llarga qo‘llanmaydi. Yangi xodim loginlari ism-familiyadan olinadi; ishlayotgan mavjud hisob loginlari yashirincha almashtirilmaydi.

### Direktor va o‘rinbosarlar uchun kunlik eksport soni — 2026-11-21

Foydalanuvchining yangi ko‘rsatmasi bo‘yicha direktor, O‘IBDO‘ va MMIBDO‘ uchun kuniga 5 ta eksport cheklovi olib tashlandi. O‘rinbosar turi serverdagi xodim profilidan aniqlanadi; oddiy yordamchi, o‘qituvchi va boshqa rollar ushbu istisnoga kirmaydi. Bu qoida yangi modul/ma’lumot vakolati bermaydi: mavjud ruxsat/qamrov, fayl hajmi/qator chegarasi, katta eksport uchun tasdiq, audit, favqulodda rejim va bir vaqtda bajarish himoyalari saqlanadi. Umumiy eksport, xavfsizlik studiyasi eksporti va hisob importining PDF natijasi bir xil kunlik qoidadan foydalanadi.

### Direktorning tasdiqlashlar markazi — 2026-11-21

Foydalanuvchi tasdiqlagan markaz direktor qarorini kutayotgan xavfsizlik, chorak KPI, taqdirlash/komissiya va moliya yozuvlarini o‘z manbalaridan ko‘rsatadi. Mavjud autentifikator bilan so‘rovga bog‘langan qayta tasdiq saqlanadi; SMSga o‘tilmaydi. Direktor roli bilan birga yangi modul/maydon ruxsatlari, maktab qamrovi, CSRF, versiya va sabab tekshiriladi; yashirilgan manbaning hisoblagichi ham berilmaydi. Xom payload, token, taklif havolasi va ish haqi satrlari javobga ko‘chirilmaydi. Chorak KPI ning CLOSED yakuniy qarori faqat direktor uchun; markazda yopish va e’lon qilish audit bilan atomar. O‘IBDO‘ning dastlabki REVIEW vakolati saqlanadi. Boshqa domenlarning ikki kishilik qarori, pul to‘lashdan alohida tasdiq va arxiv himoyalari chetlab o‘tilmaydi. [Amaldagi tartib](DIREKTOR-TASDIQLASHLARI.md).

## 2026-11-22: direktor tasdiqlagan operatsion qo‘shimchalar

Foydalanuvchi direktorga mavjud rol chegaralaridan tashqari operatsion modul huquqlarini rol, bitta xodim, tanlanganlar yoki filtrdagi barchaga berishni aniq topshirdi. O‘qituvchining biriktirilgan qamrovi va O‘IBDO‘ning moliya cheklovi dastlabki holat sifatida saqlanadi. Faqat direktor belgilagan, serverda tekshirilgan qo‘shimcha huquq operatsion qamrovni kengaytirishi mumkin; haqiqiy rol direktor qilib almashtirilmaydi.

Shaxsiy qo‘shimcha kadr yozuviga bog‘lanadi va hisob keyin ochilsa ham ishlaydi. Shaxsiy qo‘shimchalar uchun so‘rovga bog‘langan qayta autentifikatsiya, maydon maxfiyligi, moliyaviy yaxlitlik, majburiy audit va sessiyani bekor qilish qo‘llanadi. Hisob va huquq boshqaruvi shu mexanizm orqali berilmaydi. To‘liq foydalanish va cheklovlar: [Xodimga qo‘shimcha huquqlar](XODIM-QOSHIMCHA-HUQUQLARI.md).


### Xodimning shaxsiy huquqlarini direktor tasdiqlashi — 2026-11-25

Foydalanuvchi topshirig‘i bo‘yicha direktor xodimga shaxsiy huquq, shu jumladan moliya va eksport huquqi berganda, izoh va amalga bog‘langan 2FA tasdig‘i bilan huquq darhol qo‘llanadi. Oldindan ko‘rish egasi, sessiya, versiya, oluvchilar va maktab qamrovi serverda tekshiriladi. Eski navbatdagi shaxsiy so‘rovni uni yuborgan direktor yangi 2FA va izoh bilan yakunlashi mumkin. Baza faqat amaldagi direktor va o‘z so‘rovining yozuvlariga ruxsat beradi. Rol bo‘yicha umumiy yuqori xavfli o‘zgarishlar va domen qarorlari amaldagi ikki shaxs tartibiga bo‘ysunadi.


### Xodimning sahifa bo‘yicha vakolati va direktor hisobi

Rol va shaxsiy operatsion qo‘shimchalarda ichki sahifa hamda amal alohida tekshiriladi. Modul ruxsati, yozuv egasi, qamrov va maxfiy maydon qoidalari ham amal qiladi. Direktor roli nusxalanmaydi va boshqa hisobga tayinlanmaydi. Direktor hisobini bloklash, o‘chirish, boshqa rolga o‘tkazish hamda unga biriktirilgan kadr yozuvi orqali hisobni cheklash baza darajasida rad etiladi. Direktor o‘z ma’lumotlari uchun maydon maxfiyligi sozlamalarini boshqarishi mumkin.

### O‘quvchining parolini direktor tiklashi — 2026-12-02

Direktor **O‘quvchilar → Kirish hisoblari** tabida faol o‘quvchi hisobining parolini sabab bilan darhol tiklaydi. Shu amal uchun tizimga kirishdagi 2FA bilan ochilgan amaldagi direktor sessiyasi yetarli. Taklif havolasi yuborilmaydi. Maktab, o‘quvchi, hisob, xavfsizlik versiyasi va CSRF serverda tekshiriladi. Yangi parol Argon2id bilan xeshlanadi. Oldingi parol, sessiyalar va autentifikatsiya so‘rovlari bekor qilinadi. Bir martalik parol 72 soat ichida ishlatiladi va birinchi kirishda almashtiriladi. Parolning tarqatish nusxasi shifrlangan, egasi va sessiyasiga bog‘langan 10 daqiqalik paketda beriladi. Sabab auditga yoziladi. Tiklash va paket yaratish bitta tranzaksiyada bajariladi.

Sinf bo‘yicha yaratishda server Toshkent sanasidagi amaldagi a’zolikni tekshiradi, tanlovni tasdiqlashda qayta solishtiradi va mavjud hisoblarni o‘tkazib yuboradi. 100 tadan katta tanlov bir tasdiq bilan ketma-ket paketlarga bo‘linadi. Qayta yuborilgan paket so‘rovi hisoblarni takror yaratmaydi.

### Buxgalter kabineti — 2026-12-02

Buxgalter moliyaviy sahifalarni tizimga kirishda TOTP orqali ochilgan sessiyada ko‘radi. Sessiya faoliyati, maktab qamrovi, moliyaviy grantlar, CSRF va favqulodda rejim serverda tekshiriladi. Eksport uchun amaldagi amalga bog‘langan qayta tasdiq hamda mustaqil direktor qarori talab etiladi. Ruxsat bitta so‘rov va foydalanuvchi versiyasiga bog‘lanadi va bir marta ishlatiladi.

Xato to‘lov yozuvi sabab bilan teskari operatsiya orqali bekor qilinadi. Asl yozuv, qarz taqsimoti va audit tarixi saqlanadi. Pulni qaytarish alohida tasdiqlanadigan amal. Kassir faqat biriktirilgan kassasi va o‘zi qabul qilgan to‘lov bo‘yicha murojaat yuboradi. Kassa farqi tasdiqlanishi kassa qoldig‘iga avtomatik yozuv kiritmaydi.

Buxgalter chiqimni hujjat bilan yuboradi. 5 000 000 so‘mdan yuqori chiqim direktor tasdig‘idan keyin amalda to‘langan sifatida qayd qilinadi. Excel’dan hujjatsiz yuklangan chiqim qoralama holatida saqlanadi. To‘lov rejasi amaldagi muddati o‘tgan qarzga bog‘lanadi. U pul o‘tkazmasi yoki yangi hisob yaratmaydi. Buxgalter eslatmasi faqat moliyaviy ruxsati tasdiqlangan qabul qiluvchiga yuboriladi. Kabinet va SMS xabarida qarz summasi keltirilmaydi.

### Kassir kabineti

Kassir faqat faol biriktirilgan naqd kassada ishlaydi. O‘quvchi ro‘yxatida qidiruvga zarur maydonlar va qarz holati chiqadi. Qarz summasi va ochiq hisoblar bitta tanlangan o‘quvchi uchun olinadi. Maktab va kassa qamrovi serverda tekshiriladi; bank va karta to‘lovi kassir vakolatiga kirmaydi.

Naqd o‘quvchi to‘lovi amaldagi smena, pul daftari, order va audit bilan bitta tranzaksiyada qayd etiladi. Smena yopilganda server sanalgan kupyura, hisoblangan qoldiq va farqni saqlaydi. Farq buxgalter navbatiga tushadi. Buxgalter tasdiqlagan topshirish kirim-chiqimi ikkala kassaga teng yoziladi. Mayda xarajat biriktirilgan kichik kassada, 500 000 so‘mgacha va himoyalangan chek bilan qayd etiladi.

Naqd ish haqi topshirig‘i direktor tasdiqlagan vedomostdan, qaytarish esa buxgalter so‘ragan va direktor tasdiqlagan naqd to‘lovdan olinadi. Xarid avansini buxgalter tayinlaydi, 20 mln so‘mdan yuqori avansni direktor tasdiqlaydi. Pulni olgan xodim yoki moliyaviy vakolati bor ota-ona o‘z kabinetida tasdiqlaydi. Kassir faqat unga tayinlangan yozuvni yakunlaydi. Avans hisoboti chek bilan yopiladi, foydalanilmagan qoldiq kirimga yoziladi. Ish haqi vedomostining qolgan qismi hisoblanganda kassir orqali berilgan summa hisobdan ayriladi. SMS va Telegram kanallarini ulash alohida integratsiya hisoblanadi.
