# O‘quv tuzilmasi — direktor moduli

**Sana:** 2026-10-09. **Qamrov:** bir maktab uchun lokal ishlab chiqish.

## Nimalar ishlaydi

Maktab sozlamalari → **O‘quv tuzilmasi** orqali o‘quv yillari, choraklar, fanlar va xonalar boshqariladi. Chap menyudagi **Sinflar** sahifasida o‘quv yili bo‘yicha sinflar yaratiladi. Bosh sahifadan ham o‘quv tuzilmasiga tez o‘tish mumkin.

| Yozuv | Maydonlar va cheklovlar |
|---|---|
| O‘quv yili | Nom, boshlanish/tugash sanasi, holat. Bir vaqtda bitta faol yil. Nom maktab ichida registr va chetdagi bo‘shliqlarga qaramay yagona. |
| Chorak | Yil, nom, 1–4 tartib, sanalar, holat. Yilda to‘rttagacha chorak. Sanalar yil ichida; davrlar ustma-ust tushmaydi. |
| Fan | Yagona kod, nom, faol/arxiv holati. |
| Xona | Yagona kod, nom, sig‘im 1–5000, tur: dars xonasi/laboratoriya/sport/boshqa, faol/arxiv holati. |
| Sinf | Yil, kod, 1–11 bosqich, belgi, smena, sig‘im 1–500, ixtiyoriy asosiy xona, faol/arxiv holati. Bir yil ichida kod va bosqich/belgi/smena kombinatsiyasi takrorlanmaydi. |

Kodlar 1–40 ta lotin harfi, raqam, `_` yoki `-`dan iborat; birinchi belgi harf yoki raqam. Server kodlarni katta harfga o‘giradi. Sinf belgisi 1–20 ta harf, raqam yoki `-`dan iborat. Sanalar kalendar kuni sifatida PostgreSQL `DATE`da saqlanadi; oxirgi kun ham davrga kiradi. Qo‘llanadigan sana oralig‘i 2000–2099.

Yil dastlab **Qoralama**, chorak **Rejalashtirilgan** holatida yaratiladi. Yil tahriridan **Faol** holat tanlanadi. Faol yilda bir vaqtda bitta **Ochiq** chorak bo‘lishi mumkin. Yilni yopishdan oldin uning mavjud choraklari yopiladi. Yopilgan yil/chorak faqat ko‘riladi; yopilgan yil arxivlanadi. Hozir qayta ochish amali yo‘q. Faol yilni bevosita qoralama yoki arxivga o‘tkazish rad etiladi.

Asosiy xona faol va sinf sig‘imiga yetarli bo‘lishi kerak. Faol yil/qoralamadagi faol sinfga biriktirilgan xonani arxivlash yoki uning sig‘imini sinfnikidan kamaytirish mumkin emas. Avval sinf biriktirishini/sig‘imini o‘zgartirish yoki sinfni arxivlash kerak. Asosiy xona keyingi jadvalda barcha darslarni majburiy shu xonaga bog‘lamaydi.

Ro‘yxatlarda qidiruv, holat filtri va 25 ta yozuvdan sahifalash bor. Choraklar yil bo‘yicha ko‘rsatiladi. Tanlovlar yuklanmasa yaratish bloklanadi; tanlovlar ming yozuvdan oshsa yashirincha qisqartirish o‘rniga ogohlantirish beriladi. Bosh sahifa faol yilning faol sinflari, maktabning faol fanlari va xonalari sonini haqiqiy bazadan oladi.

## Xavfsizlik va ma’lumot oqimi

- Barcha `/api/academic/*` o‘qish, qidiruv, statistika va yozish amallari serverda **faqat direktor** uchun. Anonim so‘rov 401, boshqa rol 403 oladi. Yordamchi vakolatlarini boshqarish keyingi akkauntlar modulida ulanadi.
- Yozishda imzolangan CSRF va aniq origin, qat’iy DTO, sana/sig‘im/kod/ID tekshiruvi bor. Mijozdan `schoolId`, rol, audit muallifi yoki begona maydon qabul qilinmaydi. Qamrov joriy foydalanuvchidan olinadi; bog‘lanishlar ham shu maktabga tekshiriladi.
- Tranzaksiya ichida direktorning joriy faolligi/roli, sessiya va xavfsizlik versiyasi qayta tekshiriladi. Maktab yozuvi qulfi konfiguratsiyadagi parallel yozishlarni ketma-ket qiladi. `version` eskirgan tahrirni 409 bilan rad etadi; noyob indekslar takroriy yaratishni ham to‘xtatadi.
- Har bir muvaffaqiyatli yaratish/tahrirlash server aniqlagan muallif, amal, obyekt, oldingi/yangi qiymatlar bilan HMAC auditga shu tranzaksiyada yoziladi. Audit xatosida biznes yozuvi ham bekor bo‘ladi. Auditdagi kerakli amallar direktorning bosh sahifasi va filtrli tarixida ko‘rinadi.
- API javoblari belgilangan maydonlargina qaytaradi. SQL, baza URLi, stack, parol va TOTP siri qaytarilmaydi. Domen xabarlari doimiy xavfsiz matn; infratuzilma xatosi umumiy matn bilan beriladi.
- Runtime bazada yangi jadvallar uchun SELECT/INSERT va faqat tegishli ustunlarga UPDATE oladi. Quyidagi yangi migratsiya faqat `Subject` va `Room` uchun DELETE beradi; yil/chorak/sinf/auditni o‘chirish, kataloglarni TRUNCATE qilish, maktab/yil egasini va identifikatorlarni almashtirish vakolati yo‘q. Sanalar, yopilgan davrlar, ustma-ust choraklar, xona sig‘imi va yagona faol yil uchun qo‘shimcha DB cheklovlari bor.
- Matn React orqali chiqariladi; HTML sifatida bajarilmaydi. Shaxsiy forma ma’lumoti `localStorage`ga yozilmaydi. Font tashqi serverga so‘rov yubormaydi.

Fan va xonalar uchun quyida tavsiflangan nazoratli o‘chirish bor. Yil/chorak/sinflar tarixi arxiv/holat orqali saqlanadi. Fayl yuklash APIlari yo‘q. Excel uchun kodlar tayyorlandi; haqiqiy import profil/jadval modullari va [Excel xavfsizlik shartnomasi](EXCEL-IMPORT.md) asosida alohida ulanadi.

## Mavjud lokal ilovani yangilash

GitHubdagi o‘zgarishlarni birlashtirgach, ishlayotgan dasturni CMDda `Ctrl + C` bilan to‘xtating. Loyiha papkasida:

```cmd
cd /d D:\maktabCRM
git pull --ff-only
npm ci
npm run db:generate
npm run db:migrate
npm run dev
```

`db:migrate` yangi jadvallar va huquqlarni alohida migratsiya akkaunti orqali qo‘shadi. Mavjud maktab, direktor, sessiya va audit jadvallarini tozalamaydi. `.env`, direktor yoki bazani qayta yaratish shart emas. `migrate reset` ishlatmang.

Brauzerda `http://localhost:3000`dan kiring. Avval yil va choraklarni, keyin fan/xonalarni, so‘ng sinflarni kiriting. Faol yilni tanlash uning sinflarini bosh sahifadagi hisobga ulaydi. Sinflarda o‘quvchilar tarkibi hali ulanmagan.

## Haqiqatda tekshirilgan

- API/web build va TypeScript tekshiruvi.
- Alohida lokal PostgreSQL 18 test bazasida **30 ta test**, shundan yangi modul uchun 9 ta integratsion test. Migratsiyalar tartib bilan boshidan qo‘llandi.
- Anonim/noto‘g‘ri rol, origin/CSRF, ortiqcha maydon, noto‘g‘ri sanalar/ID/kod/sig‘im, yopilgan davr va eskirgan versiya rad etilishi.
- Parallel yil faollashtirish va sinf yaratishda yagona natija; qidiruv/sahifalash; ruxsatli javob maydonlari; audit xatosida rollback; DBning DELETE/TRUNCATE/qamrov almashtirishni rad etishi; audit HMAC zanjiri.
- Clouddagi mavjud lokal ishlab chiqish bazasiga ikkinchi migratsiya qo‘llandi; boshlang‘ich direktor va maktab konfiguratsiyasi saqlandi.
- Haqiqiy lokal API bilan brauzerda yil/chorak/fan/xona/sinf yaratish, yil faollashtirish, chorak ochish, sinf tahriri, takroriy kod va kichik xona rad etilishi, qidiruv, audit filtri/tafsiloti va haqiqiy bosh sahifa hisoblagichlari bajarildi.
- 1440/390/320 px sahifalar, mobil forma va Escape, saqlangan HTML matnining bajarilmasligi, tashqi so‘rov yo‘qligi, anonim APIga kirish va brauzer xatolari tekshirildi. Sinov ma’lumotlari sun’iy; login va sessiya fayllari Gitdan chiqarilgan.

## Qolgan qamrov

Xodim/o‘quvchi kartalari, sinf tarkibi, yordamchi huquqlari, vasiylik, guruhlar, jadval, davomat, baholar, moliya va Excel importi keyingi modullardir. Yil/chorak holatini yopish hozir konfiguratsiyani qulflaydi; yakuniy baho, moliyaviy hisob yoki attestatsiya mavjudligini tasdiqlamaydi. Ularning to‘liqligi va qayta ochish vakolatlari tegishli modulda qo‘shiladi.

Production infratuzilmasi va masofadagi GitHub Actions natijasi alohida tekshiriladi. Ushbu lokal natijalar mutlaq xavfsizlik yoki tayyor production deploy kafolati emas.

## 2026-10-09: fan va xonalarni o‘chirish

**Fanlar** va **Xonalar** jadvalida tahrirlash yoniga **O‘chirish** qo‘shildi. Foydalanuvchi tasdiqlash oynasida yozuv kodini va 5–300 belgili sababni kiritadi. Bekor qilish yoki Escape yozuvni o‘zgartirmaydi. Sabab va kod brauzerning doimiy xotirasiga saqlanmaydi. Bu amal fizik o‘chirish: foydalanilmagan xato yozuv olib tashlanadi, kodi qayta ishlatilishi mumkin. API orqali qayta tiklash amali yo‘q; o‘chirilgan qiymatlar auditda qoladi.

`DELETE /api/academic/subjects/:id` va `DELETE /api/academic/rooms/:id` faqat direktor uchun. So‘rov `{version, confirmation, reason}`dan iborat; server barcha maydonlar, kodning joriy yozuvga mosligi, CSRF/origin, joriy sessiya/vakolat va maktab qamrovini tekshiradi. Begona maydonlar rad etiladi. Yozuv o‘zgargan bo‘lsa 409, mavjud bo‘lmasa 404 beriladi. Jismoniy o‘chirish va `SUBJECT_DELETED`/`ROOM_DELETED` auditi bitta tranzaksiyada bajariladi; audit xatosi o‘chirishni bekor qiladi. Javob faqat `{id, deleted: true}`.

Sinfga biriktirilgan xona **hech qaysi holatda** o‘chirilmaydi: faol sinf, arxivlangan sinf va yopilgan eski yilning sinfi ham hisobga olinadi. Bog‘lanish uzilmaydi, boshqa yozuvlar kaskad orqali o‘chirilmaydi. PostgreSQL FK `ON DELETE RESTRICT` himoyasi ham qoladi. Fanlar hali boshqa o‘quv moduliga biriktirilmagan; keyingi fan/xona bog‘lanishlarida ham `ON DELETE RESTRICT` saqlanishi kerak. Bog‘langan obyektni o‘chirishdagi FK xatosi xavfsiz 409 xabariga aylantiriladi.

Uchinchi migratsiya — `202610090003_catalog_delete` — faqat ikkita katalogga DELETE vakolatini qo‘shadi. Oldingi migratsiyalar o‘zgartirilmagan. Yangilashda yuqoridagi buyruqlardagi **`npm run db:migrate`ni bajaring**.

Audit tarixi va bosh sahifada “Fan o‘chirildi”/“Xona o‘chirildi” ko‘rinadi. Tafsilotda eski qiymatlar, o‘chirilgan holat va sabab chiqariladi. Texnik ID/versiya qiymatlari qisqa o‘zgarish mazmuniga qo‘shilmaydi; audit obyekt identifikatori saqlanadi. Sabab va nomlar HTML sifatida bajarilmaydi.

Qo‘shimcha tekshiruvlar: barcha beshta boshqa rol va anonim foydalanuvchi; yo‘q/noto‘g‘ri CSRF/origin, kod, sabab va versiya; ortiqcha maydon/ID; bekor qilingan sessiya; arxiv va tarixdagi xona bog‘lanishi; audit xatosida rollback; eskirgan va parallel o‘chirish; sinf yaratish bilan o‘chirish poygasi; qolgan DB DELETE/TRUNCATE cheklovlari va HMAC zanjiri. **36 ta avvalgi/yangi test hamda audit ko‘rinishining 1 ta qo‘shimcha testi — jami 37 ta test — o‘tdi.** Build va TypeScript ham o‘tdi.

Haqiqiy lokal API bilan brauzerda faol/arxiv fan va bo‘sh xonani o‘chirish, bog‘langan xonani rad etish, bekor qilishda so‘rov yuborilmasligi, audit sababi/eski qiymatlar, HTML matnining bajarilmasligi, hisoblagichlarning yangilanishi va 1440/390/320 px ko‘rinishlar tekshirildi. Sinovlar faqat sun’iy ma’lumot bilan bajarildi.
