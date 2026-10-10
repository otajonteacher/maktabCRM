# O‘quvchilar — amalga oshirilgan modul va tekshiruvlar

**Sana:** 2026-10-10, Asia/Tashkent. Direktor kabinetining navbatdagi qismi. [Majburiy xavfsizlik siyosati](XAVFSIZLIK.md) va [Excel shartnomasi](EXCEL-IMPORT.md) amal qiladi.

## Qamrov

- O‘quvchi kartasi: maktab ichida yagona raqam, familiya, ism, ixtiyoriy otasining ismi va tug‘ilgan sana, jins. Pasport, tibbiy ma’lumot, manzil va hujjat nusxalari yig‘ilmaydi.
- Qo‘lda qo‘shishda o‘quv yili, faol sinf va qabul sanasi tanlanadi. Sinf tanlansa karta, vasiy va boshlang‘ich qabul bir tranzaksiyada yaratiladi; karta **Faol** bo‘ladi. Sinf belgilanmasa **Qabulga tayyor** holatda ochiladi. Tug‘ilgan sana sinfga qabul qilish uchun talab qilinadi. Jins ko‘rsatilmasa alohida noma’lum sifatida hisoblanadi.
- Ro‘yxat 25 tadan sahifalanadi; ism/raqam, holat va hozirgi sinf bo‘yicha qidirish barcha ruxsatli kartalarga ishlaydi. Ro‘yxatda tug‘ilgan sana yoki login bog‘lanishi qaytarilmaydi.
- Karta ichida ma’lumot tahriri, sinfga qabul/o‘tkazish, sinf tarixi, holat va vasiylar boshqariladi. Ism, familiya va tug‘ilgan sanasi bir xil boshqa kartalar haqida ogohlantiriladi; ular avtomatik birlashtirilmaydi. Noyob ichki raqam takrorlanishi rad etiladi.
- Holatlar: READY — qabulga tayyor; ACTIVE — faol; PAUSED — vaqtincha to‘xtatilgan; WITHDRAWN — chiqarilgan; GRADUATED — bitirgan. Faollashtirish sinfga qabul orqali bajariladi. Tiklash READY holatiga qaytaradi, eski sinfga yashirincha qabul qilmaydi.
- Bosh sahifada haqiqiy faol o‘quvchilar, o‘g‘il/qiz/noma’lum sonlari va faol o‘quv yilining sinf to‘lishi ko‘rinadi. Faol karta soni bilan bugungi sinf a’zolari soni turli ko‘rsatkichlar; yil almashganda avtomatik sinf ko‘chirish bajarilmaydi.

## Qo‘lda qo‘shishda sinf tanlash

1. O‘quvchilar → O‘quvchi qo‘shish oynasida profilni kiriting. Ichki raqam saqlashda avtomatik beriladi.
2. «Sinfga qabul» bo‘limida ochiq o‘quv yilini va shu yilning faol sinfini tanlang. Ro‘yxat 1 → 11 tartibida. Qabul sanasi bugungi maktab sanasi bilan boshlanadi, o‘quv yili tugagan bo‘lsa uning oxirgi kunidan oshmaydi; kerakli sanani tekshirib o‘zgartiring.
3. O‘quv yili almashtirilsa oldingi sinf va qabul sanasi tozalanadi. Yopilgan/arxivlangan yillar tanlovga kirmaydi. Hali boshlanmagan yil uchun hozir faqat sinfsiz READY kartasi yaratiladi. Sinflar yuklanmasa xato va qayta yuklash tugmasi ko‘rinadi.
4. Bitta asosiy vasiy kontaktini kiriting va saqlang. Sinf tanlangan bo‘lsa tug‘ilgan sana ham majburiy; profil tahriridagi sinf o‘zgarishlari kartaning «Sinf va tarix» bo‘limida bajariladi.

`POST /students` ixtiyoriy `enrollment: {classId, startDate}` obyektini qabul qiladi. Yil sinfning serverdagi bog‘lanishidan aniqlanadi; mijoz actor, schoolId, studentId, status, version yoki audit sababini boshqara olmaydi. Noto‘g‘ri nested obyekt, null/array, yetishmagan juft maydon va ortiqcha maydonlar rad etiladi. Qo‘lda yangi kartadagi boshlang‘ich qabul va mavjud kartaning qabul/o‘tkazish amali ayni tekshiruvlardan foydalanadi.

Yozuv paytida direktor sessiyasi, maktab qamrovi, sinf/yil holati, sanalar va davr bo‘yicha sig‘im qayta tekshiriladi. O‘quvchi, vasiy, bog‘lanish, sinf tarixi, ichki raqam hisoblagichi va STUDENT_CREATED/STUDENT_ENROLLED auditi atomar. Qabul yoki audit xatosida qisman yozuv va ajratilgan raqam qolmaydi. Profil javobiga va rosterga vasiy kontaktlari qo‘shilmaydi.

## Sinf tarixi va sana qoidalari

Har bir a’zolik `[boshlanish, tugash)` davri bilan saqlanadi: boshlanish kuni kiradi, tugash kuni kirmaydi. Qabulning odatiy tugashi o‘quv yilining oxirgi kunidan keyingi kun. O‘tkazishda oldingi a’zolik yangi sinfning boshlanish sanasida tugaydi. Shu kuni bekor qilingan qabul bo‘sh davr sifatida tarixda qoladi. Tarixni DELETE bilan yo‘qotish yoki yopilgan davrni qayta yozish ilova vakolatiga kirmaydi.

Qabul sanasi kelajakda bo‘lmasligi, tug‘ilgan sana va o‘quv yili chegaralariga mos bo‘lishi kerak. Sinf faol, yil qoralama yoki faol bo‘lishi talab qilinadi. Bir o‘quvchining davrlari boshqa asosiy sinf bilan kesishmaydi. API tranzaksiyasi va PostgreSQL exclusion constraint parallel amallarda ham shu qoidani saqlaydi. Bir kunning o‘zida sinf almashtirish mumkin, oxirgi qabul barqaror tartibda aniqlanadi.

Sinf sig‘imi taklif qilinayotgan davrdagi maksimal a’zolar soniga qarshi tekshiriladi; faqat bugungi son bilan cheklanmaydi. Oxirgi joyga parallel qabul, mavjud a’zolar bor sinfni arxivlash yoki sig‘imini yetmaydigan miqdorga kamaytirish rad etiladi. Yil sanalari mavjud tarixni tashqarida qoldiradigan qilib toraytirilmaydi. Yilni uzaytirish mavjud a’zolik tugash sanalarini avtomatik qayta yozmaydi.

Kelajakdagi qabulni rejalashtirish, keyingi yilga ommaviy ko‘chirish va daraja guruhlari bu modulga kirmaydi; keyingi o‘quv jarayoni moduli tarix va a’zolik qoidalaridan foydalanadi.

## Ota-ona / vasiy

Yangi o‘quvchi kartasi bitta ota-ona/vasiy bilan bir tranzaksiyada yaratiladi: familiya, ism, asosiy xalqaro telefon va FATHER/MOTHER/GUARDIAN qarindoshligi majburiy. Otasining ismi, qo‘shimcha telefon, email va Telegram ixtiyoriy. Telegram faqat tekshirilgan @username matni; bot bog‘lanishi emas. Kontaktlar ro‘yxat, qidiruv, dashboard, o‘quvchi asosiy detaili yoki import previewga chiqmaydi; interfeysda faqat o‘quvchi kartasining Ota-ona / vasiy bo‘limida ko‘rinadi. Direktor aniq bosgan himoyalangan Excel eksportida amaldagi kontaktlar ham beriladi. Bir vasiy bir nechta farzandga aniq tasdiq bilan bog‘lanishi mumkin. Har bir o‘quvchiga bitta faol kontakt; yangi INSERTlar server va Student qatorini qulflaydigan DB trigger bilan cheklanadi. Migratsiya eski bir nechta bog‘lanishni o‘chirmaydi; qo‘shishdan oldin ortiqcha faol bog‘lanishlar kartada bekor qilinadi.

Bog‘lanish sabab bilan direktor tomonidan alohida tasdiqlanadi. Yangi yagona kontakt avtomatik asosiy aloqa bo‘ladi; moliyaviy ma’lumot vakolati va bildirishnomalar standart holatda o‘chiq. Bir o‘quvchida faqat bitta amaldagi asosiy aloqa bo‘ladi. Bog‘lanish bekor qilinganda tarix, tasdiqlagan shaxs va amal sanalari saqlanadi; bog‘lanish o‘chirilmaydi. Amaldagi bog‘lanishi bor vasiy kartasini faolsizlantirish rad etiladi.

**Profil yoki bog‘lanish yaratish login akkaunti yaratmaydi.** Ota-ona kabineti hali yo‘q. Keyinchalik akkaunt berish alohida nazoratli oqim bo‘ladi; har bir farzand/ma’lumot so‘rovida faol akkaunt, maktab, faol vasiy va amaldagi tasdiqlangan bog‘lanish tekshirilishi kerak. Hozir tasdiqlangan moliyaviy flag tayyor moliya endpointi yoki ota-ona sessiyasi mavjudligini anglatmaydi. Vasiy kontaktini tahrirlash uning barcha bog‘langan farzandlaridagi shu kartaga ta’sir qiladi.

## Excel oqimi

Direktor **O‘quvchilar** sahifasida o‘quv yilini tanlaydi va `oquvchilar-v3.xlsx` shablonini ilovadan oladi. Versiya `maktabcrm:students:v3`; o‘qituvchi shabloni o‘quvchi endpointiga qabul qilinmaydi. O‘n olti ustun [foydalanish yo‘riqnomasi](EXCEL-IMPORT-FOYDALANISH.md)da keltirilgan.

`sinf_kodi` va `qabul_sana` birgalikda to‘ldiriladi. Ikkalasi bo‘sh bo‘lsa faqat READY kartasi; to‘ldirilsa tug‘ilgan sana, aynan tanlangan yilning faol sinfi, sana va barcha qatorlarning yig‘ma sig‘imi tekshiriladi. O‘quv yili serverdagi import ishiga bog‘lanadi; keyin interfeys tanlovini almashtirish tasdiqlanadigan ish yilini o‘zgartirmaydi.

Tekshirish → 25 tadan preview → direktor tasdig‘i → atomar saqlash. Bir qator xatosida butun import saqlanmaydi. Tasdiqlash joriy baza, kalendar, sinf sig‘imi va normallashtirilgan qiymatlarni qayta tekshiradi. Takror yoki parallel tasdiq ayni natijani qaytaradi. Importdan akkaunt, parol, rol, vasiy yoki moliyaviy vakolat berilmaydi.

O‘qituvchi bilan bir xil qat’iy ZIP/XML worker qo‘llanadi. 5 MiB fayl, 50 MiB ochilgan arxiv, 5 000 qator, 5 soniyalik parser; bir foydalanuvchiga bitta va barcha import turlari bo‘yicha jami ikkita parallel upload. Har tur uchun 15 daqiqada 5 urinish. Makros/formula/tashqi havola/embedded obyekt/DTD/entity rad etiladi; original fayl diskka yoki public URLga yozilmaydi. Buffer yakunda tozalanadi. ClamAV va pullik xizmatga bog‘liqlik yo‘q, tekshiruvsiz fallback yo‘q.

Preview AES-256-GCM bilan, o‘quvchi uchun alohida HKDF konteksti va ish IDsi bilan himoyalangan. Faqat yaratgan direktorning ayni sessiyasi 30 daqiqa davomida ko‘ra oladi. Tasdiq/bekor qilishda qatorlar olib tashlanadi; muddati o‘tgan ishlar daqiqalik tozalashdan o‘tadi.

## Maxfiylik va yozish vakolatlari

Hozir barcha o‘quvchi/vasiy CRUD, tarix, qidiruv, statistika va import endpointlari serverda **DIRECTOR** rolini talab qiladi. Boshqa kabinetlar tayyor bo‘lmagani uchun yordamchi admin ham avtomatik vakolat olmaydi. Frontenddagi tugma mavjudligi ruxsat manbasi emas. Cookie bilan yozishda Origin/CSRF; tranzaksiyada aktyor, sessiya va securityVersion qayta tekshiriladi. Maktab/akkaunt/egasi/rol/import IDsi mijozdan profil maydoni sifatida olinmaydi.

Profil, sinf, holat va vasiy o‘zgarishlari zarur audit bilan bir tranzaksiyada. Audit xatosida biznes amal ham ortga qaytadi. Auditga o‘quvchi ichki raqami, holat, jins, bog‘lanish IDlari, sana, ruxsat flaglari va o‘zgargan maydonlarning nomlari kerakli miqdorda yoziladi; F.I.Sh., tug‘ilgan sana yoki telefonning nusxalari yozilmaydi. Sabab maydoniga maxfiy rekvizitlarni yozmaslik interfeysda eslatiladi. Import auditi son/holatni oladi, bolalar ro‘yxatini emas.

Runtime DB roli scope/userId/importId va bog‘lanish huquqlarini o‘zboshimchalik bilan qayta yozolmaydi; profil/tarix/bog‘lanishlarni o‘chirish yoki truncate qilish huquqi yo‘q. Maktabni qamrab oluvchi composite foreign key va DB triggerlari bog‘lanish, sana, sig‘im va tasdiqlovchi rolini himoyalaydi. `btree_gist` trusted PostgreSQL kengaytmasi migratsiyada o‘rnatiladi; ClamAV kabi alohida servis kerak emas.

## Bajarilgan tekshiruvlar

- 7 fayldagi **95 test** o‘tdi. Eski auth/akademik/xodim/OOXML himoya testlari ham shu hisobga kiradi.
- Bevosita HTTP orqali anonim va barcha boshqa 5 rol, CSRF/Origin, ortiqcha maydonlar, begona/yo‘q ID, boshqa sessiya va preview TTL tekshirildi.
- Oxirgi o‘ringa parallel qabul, kesishuvchi tarix, eskirgan versiya, sinf arxivi/sig‘imi, yil va tug‘ilgan sana qoidalari; DBdagi o‘chirish/huquq oshirish cheklovlari tekshirildi.
- Bir vasiyga ikki farzand, takror va ikkinchi asosiy aloqa rad etilishi, noto‘g‘ri farzanddagi linkni bekor qilish, revocation tarixi va audit rollback tekshirildi.
- 200 karta sakkiz sahifada; importda 5 000 yangi karta va ulardan 200 tasini sinfga qabul qilish atomar saqlandi. Office metama’lumotlari bilan haqiqiy XLSX worker, noto‘g‘ri shablon, formula/makros/DTD, encrypted preview, shared upload slot va buffer tozalash tekshirildi.
- Previewdan so‘ng sinf to‘lishi yoki yil sanasi o‘zgarishida tasdiq to‘xtadi; birorta qisman karta/a’zolik saqlanmadi. Parallel/takror confirm va audit rollback tekshirildi.
- API/web production build va ikkala TypeScript tekshiruvi o‘tdi. Paket auditi shu vaqtda 0 ma’lum zaiflik ko‘rsatdi.
- Haqiqiy lokal brauzerda qo‘lda profil, sinfga qabul/o‘tkazish/tarix, vasiy yaratish/tahrirlash/tasdiqlash/bekor qilish va chiqarish/tiklash bajarildi. Serverdan olingan shablon mustaqil openpyxl orqali 28 sun’iy qator bilan qayta saqlanib, preview va ro‘yxat sahifalanishi, tasdiq, qayta ochishda natija, formula rad etilishi va bosh sahifa sonlari tekshirildi. 1440/390/320 px sahifalarda gorizontal chiqish, JavaScript xatosi, tashqi so‘rov yoki localStorage/sessionStorage yozuvi yo‘q; HTMLga o‘xshash katak matni bajarilmadi. Kichik ekran kartasi va import ko‘rinishi vizual ko‘rib chiqildi. Windowsdagi Microsoft Excel ilovasi yoki production deploy bu brauzer sinoviga kirmaydi.

Sinovlar alohida lokal test bazasi va sun’iy ma’lumotlar bilan bajarildi. Foydalanuvchi yuborgan haqiqiy bolalar/xodimlar fayli test yoki yangi fixture sifatida ishlatilmadi. Production HTTPS, disk/backup shifrlashi, kalit aylantirish, tiklash sinovi va monitoring ushbu lokal tekshiruv bilan tasdiqlanmaydi; productionga tayyorgarlik alohida bosqich.

### 2026-10-10 — Excel filtr xizmat nomi bilan moslik

Yuborilgan faylda 528 qator matn kataklari, formula va yashirilgan satr/ustun yo‘q; rad etilish sababi workbookda qolgan `_xlnm._FilterDatabase` xizmat nomi bo‘ldi. Faqat standart atributlar, lokal absolyut diapazon, shablon ustunlari, to‘g‘ri varaq indeksi/nomi va mavjud satr limitlari bilan bu yozuv olib tashlanadi. Erkin named formula, tashqi manba, faol filtr yoki haqiqiy yashirilgan ma’lumot qabul qilinmaydi.

Yuborilgan asl fayl yangi qat’iy workerda o‘qish diagnostikasidan o‘tdi: 528 qator; fayl o‘zgartirilmadi, shaxsiy qiymatlar log/test/Gitga ko‘chmadi, bazaga import qilinmadi. Bu foydalanuvchining lokal sinflari, sig‘imi, sanalari yoki dublikatlari tasdiqlandi degani emas: ular ilovada qayta Tekshirish orqali baholanadi.

Sun’iy metadata bilan o‘quvchi va o‘qituvchi worker/HTTP upload → preview → confirm sinovlari ishlaydi. Yangi uchta test orqali noto‘g‘ri nom/scope/namespace, tashqi yoki formula diapazoni, ortiqcha atribut/bola, katta diapazon, takroriy nom, boshqa XML qismiga ko‘chirish, haqiqiy hidden row va faol filtr rad etilishi tekshirildi. Bo‘sh standart `definedNames` konteyneri ham qo‘llab-quvvatlanadi; oldingi mustaqil openpyxl orqali qayta saqlangan 28 qatorlik sun’iy o‘quvchi/o‘qituvchi fayllari ikkala workerda qayta o‘qildi. Jami **7 fayldagi 98 test** o‘tdi. Yangi paket, migratsiya yoki frontend o‘zgarishi yo‘q; yangilash uchun `git pull --ff-only` va `npm run dev` yetarli. Toza checkoutda paketlarni o‘rnatish talabi qoladi.

## Lokal yangilash — Windows CMD

Branch main’ga birlashtirilgandan so‘ng ishlayotgan devni Ctrl+C bilan to‘xtating:

```cmd
cd /d D:\maktabCRM
git pull --ff-only
npm run db:migrate
npm run dev
```

`npm run dev` Prisma clientni avtomatik generatsiya qiladi. Bu modulda yangi paket yo‘q; toza checkoutda `npm ci` zarur, mavjud checkoutdagi lockfile o‘zgarmagan bo‘lsa qayta o‘rnatish shart emas. `.env`, baza va mavjud direktorni qayta yaratmang. Yangi migratsiya eski ma’lumotlarni tozalamasdan jadvallar/himoyalarni qo‘shadi. Hostingda kengaytma o‘rnatish bloklangan bo‘lsa, migratsiyani superuser bilan ilovani ishga tushirish orqali chetlab o‘tmang: migratsiya bosqichida `btree_gist`ni DB administratori o‘rnatadi.

### 2026-10-10 — bitta vasiy bilan yaratish va mavjud kartalarni to‘ldirish

- `202610100001_guardian_contacts` va `202610100002_guardian_import_trace` migratsiyalari Guardian kontakt maydonlari va StudentImport rejimi/o‘zgarishsiz sonini qo‘shadi. Mavjud kartalar, kontaktlar, kirish huquqlari va tarix o‘chirilmaydi; yangi maydonlar bo‘sh qiymatda. Production yoki lokal yangilashda `npm run db:migrate` bajariladi; bazani reset qilish kerak emas.
- `POST /students` ichidagi `guardian` haqiqiy obyekt va majburiy; ichki maydonlar ham whitelist/format bilan tekshiriladi. O‘quvchi + kontakt + bog‘lanish + audit atomar. Vasiysiz eski kartaga `POST /students/:id/contact` orqali versiya/sabab bilan atomar kontakt qo‘shiladi. Akkaunt yaratilmaydi, financialAccess/notifications false; primaryContact true.
- XLSX v2 CREATE va CONTACTS rejimlari aniq ajratilgan, rejim ishda saqlanadi. CONTACTS raqam bilan mavjud o‘quvchini topadi, F.I.Sh./tug‘ilgan sana/jins mosligini tekshiradi. Mavjud vasiy bir xil bo‘lsa o‘zgarishsiz; farqli bo‘lsa xato. Confirm profil/vasiy ID-versiyalarini va bazani yana tekshiradi; previewdan keyingi o‘zgarishlarda tasdiqlash rad etiladi. Qisman import yo‘q.
- Vasiy preview maydonlari shifrlangan server snapshotida qoladi; browserga faqat dastlabki sakkiz o‘quvchi maydoni va hasGuardian holati qaytariladi. Audit faqat maydon nomlari/sonlar/IDlar; telefon, email yoki Telegram qiymatlari emas. StudentGuardian.importId server bergan import IDsi orqali o‘zgargan kartalarni snapshot TTL tugagandan keyin ham completion auditga bog‘laydi; mijoz uni kiritishi/o‘zgartirishi mumkin emas.
- Roster uchun qamrovli parametrli SQL butun to‘plamni avval sinfning sonli grade, label, shift/code va F.I.Sh. bo‘yicha tartiblaydi, keyin sahifalaydi. Hozir sinfsiz kartalar oxirida. Qidiruvdagi %/_ literal hisoblanadi; count ham ayni to‘plamdan. RepeatableRead bir sahifadagi IDs/count/detailni bitta snapshotda ushlab turadi.
- Karta menyusi aria-selected va brand fon orqali faol holatni ko‘rsatadi; klaviaturada ArrowLeft/ArrowRight/Home/End ishlaydi.

Yakuniy tekshiruv dalillari:

- `npm test`: 7 fayl, **111 sinov o‘tdi**. Yangi majburiy nested kontakt, optional maydonlar, malformed/overposted huquqlar va manzillar, bitta faol kontakt, eskirgan versiyalar, profil/audit rollback, mavjud kontaktni almashtirmaslik va qayta import idempotentligi tekshirildi.
- 5 000 yangi o‘quvchi + 5 000 vasiy + 200 qabul atomar import qilindi. Alohida 528 sun’iy eski profil CONTACTS bilan to‘ldirildi: o‘quvchi IDlari saqlandi, yangi o‘quvchi/akkaunt yoki sinf tarixi yaratilmagan, barcha yangi bog‘lanishlarda financialAccess/notifications false va server importId mavjud.
- Butun roster sinfning sonli grade/label va ism bo‘yicha bir nechta sahifada tekshirildi: 1-A → 1-B → 2-B → 10-B → 11-B → sinfsiz. Qidiruv, limit, yagona IDlar va parametrli SQL salbiy matnlari tekshirildi.
- `npm run build`: API va Next.js production build o‘tdi. `npm run typecheck --workspaces` o‘tdi. Yangi migratsiyalar alohida test bazasida va lokal sun’iy development bazasida bajarildi; foydalanuvchining lokal PostgreSQL bazasiga ulanish bo‘lmagan.
- Haqiqiy lokal Chromiumda birgalikda qo‘shish, ixtiyoriy kontaktlarni tahrirlash, bitta kontakt, faqat kartada ko‘rinish, faol tab va ArrowLeft/ArrowRight/Home/End tekshirildi. Ilovadan yuklangan v2 shablon mustaqil openpyxl bilan 28 sun’iy eski o‘quvchi uchun to‘ldirilib, preview sahifalari, tasdiq va sahifa qayta ochilganda ishning CONTACTS rejimi tiklanishi sinovdan o‘tdi. Sinf tarixi o‘zgarmadi. 1440/390/320 px ko‘rinishlar vizual ko‘rib chiqildi; gorizontal chiqish, JavaScript xatosi, tashqi so‘rov yoki browser storage yozuvi yo‘q. Ismdagi HTMLga o‘xshash matn bajarilmadi.
- Windows Microsoft Excel dasturi va production deploy bu tekshiruvlarga kirmaydi; shaxsiy maktab fayllari sinovga ishlatilmadi.

## Doimiy avtomatik raqam va tartib

Qo‘lda yangi karta yaratishda raqam kiritilmaydi; tahrirda raqam o‘qish uchun ko‘rinadi. `studentNo` create/PATCH DTOga kirmaydi va API orqali ustidan yozish rad etiladi. `StudentNumberCounter` migratsiyada barcha mavjud MAKTAB raqamlarining eng kattasidan keyingi qiymatga o‘rnatiladi; raqamlar/IDlar va eski kartalar o‘zgarmaydi. INSERT trigger yangi raqamni beradi, UPDATE trigger identifikator/maktabni almashtirishni taqiqlaydi. Counter runtimega yopiq; Studentning raqam ustunida INSERT/UPDATE vakolati bekor qilinadi. Bitirgan/chiqarilgan o‘quvchi raqami saqlanadi va qayta ishlatilmaydi; tiklash eski kartada bajariladi. Sinf yoki o‘quv yili almashganda raqam saqlanadi.

Ro‘yxat butun maktab qamrovini avval sinfning sonli grade, label, shift/code; keyin ichki raqam prefiksi va oxirgi son qismi bo‘yicha saralaydi, so‘ng sahifalaydi. `MAKTAB2 < MAKTAB9 < MAKTAB10 < MAKTAB19 < MAKTAB100`; F.I.Sh. raqam tartibini o‘zgartirmaydi. Eski boshqa prefiksli raqamlar ham saqlanadi va prefiks/son bo‘yicha barqaror saralanadi. Sinfsiz kartalar oxirida. Jurnalning kelajakdagi sinf ichidagi tartib raqami bu doimiy maktab identifikatoridan alohida.

Excelning v3 CREATE rejimida A ustuni bo‘sh, CONTACTS rejimida hozirgi raqam majburiy. Yangi raqam previewda va bekor qilingan ishda ajratilmaydi, saqlashda ajratiladi. Profil UUIDlari serverda oldindan berilgani uchun importdagi har bir vasiy va sinf tarixi o‘z qatorining o‘quvchisiga bog‘lanadi. Counter va doimiy HMAC import qaydi biznes yozuv/audit bilan birga rollback qiladi.

Avtomatik raqamlash tekshiruvlari (2026-10-10):

- `npm test`: 7 faylda 120 sinov. Haqiqiy migratsiya oldidan 528 sun’iy karta, jumladan bitirgan/chiqarilgan kartalar yaratilgan; migratsiya ularning barcha qiymat va IDlarini saqlagan, keyingi raqam 529.
- Bir vaqtdagi 30 to‘g‘ridan-to‘g‘ri runtime INSERT turli raqam oladi. Noto‘g‘ri maktab FKsi rad etiladi; API o‘z maktab qamrovida qoladi. Counterga SELECT/UPDATE/DELETE/TRUNCATE va raqamga INSERT/UPDATE vakolati yopiq. Trusted migrator UPDATE ham raqamni almashtira olmaydi.
- Qo‘lda yaratish/import umumiy hisoblagichdan foydalanadi; raqam previewda ajratilmaydi. Chiqarish/bitirish/tiklash va profil tahriri raqamni saqlaydi. Sinf va tabiiy son tartibi sahifa chegaralarida tekshirildi.
- 5000 ta yangi karta+vasiy va 200 sinfga qabul importi o‘tdi. 528 eski kartaning CONTACTS rejimi regressiyasi o‘tdi. Parallel confirm/idempotentlik, bir xil CREATE ishini qayta yuklash, TTLdan keyingi doimiy qayd va audit xatosida counter/qayd/biznes rollback tekshirildi.
- API/web production build va ikkala workspace TypeScript tekshiruvi o‘tdi. Migratsiya alohida sintetik lokal dev bazada ham qo‘llandi.
- Haqiqiy Chromiumda raqamsiz qo‘lda yaratish, raqamni saqlaydigan profil tahriri, himoyalangan v3 shablonni yuklab mustaqil openpyxl bilan qayta saqlash, uch qatorli raqamsiz import va har qatorning o‘z vasiysiga bog‘lanishi tekshirildi. Preview «Avtomatik beriladi» ko‘rsatadi; rosterda kontaktlar yo‘q, takroriy yuklash rad etiladi. 1440/390/320 px ko‘rinishlarda gorizontal chiqish, tashqi so‘rov, browser storage yozuvi yoki JavaScript xatosi yo‘q.

Bu dalillar sun’iy lokal bazalardan; Windows Microsoft Excel ilovasi va production deploy bu bosqichda sinovdan o‘tkazilmadi. Haqiqiy maktab ma’lumotlari test yoki Gitga ko‘chirilmadi.

### 2026-10-10 — qo‘lda yaratishning o‘zida sinfga qabul

- Jami **7 fayldagi 130 test** o‘tdi. Yangi 10 test qo‘lda ACTIVE yaratish yoki sinfsiz READY saqlash, qoralama yil, nested DTO/shakl/ortiqcha maydon, anonim va barcha besh boshqa rol, CSRF/Origin, maktab bilan chegaralangan sinf qidiruvi, arxiv/yopilgan yil, sanalar va majburiy tug‘ilgan sanani tekshirdi.
- Oxirgi o‘ringa parallel ikki yaratishdan biri muvaffaqiyatli, ikkinchisi 409; rad etilganda ortiqcha karta/vasiy/a’zolik yoki raqam qolmadi. Sig‘im qabulning to‘liq davrida tekshirildi. STUDENT_CREATED yoki STUDENT_ENROLLED auditlaridan biri yiqilsa barcha biznes yozuvlari, boshqa audit va raqam hisoblagichi rollback qildi.
- API va web production build, ikkala workspace TypeScript tekshiruvi o‘tdi.
- Haqiqiy Chromiumda yil/sinf/sana tanlash, sinflarning sonli tartibi, yil almashtirishda tanlovni tozalash, kelajak/yopilgan yil, sana chegaralari, tanlovdan keyin sinf to‘lishida rad etish va boshqa sinfni tanlab saqlash bajarildi. Qabul tarixi va faqat vasiy tabida kontakt ko‘rinishi, raqamni o‘zgartirmaydigan profil tahriri, sinfsiz/tug‘ilgan sanasiz READY yaratish ham tekshirildi.
- Sinflar yuklash xatosi, qayta yuklash va kechikkan eski yil javobining yangi tanlovni almashtirmasligi tekshirildi. 1440/390/320 px da sahifa va modal gorizontal chiqishsiz; ko‘rinish vizual ko‘rib chiqildi. JavaScript xatosi, tashqi so‘rov yoki browser storage yozuvi aniqlanmadi.

Bu o‘zgarishda yangi migratsiya yoki dependency yo‘q. Oldingi yangilanishlar qo‘llangan bo‘lsa, merge ortidan ishlayotgan `npm run dev`ni Ctrl+C bilan to‘xtatib, CMDda `git switch main`, `git pull --ff-only`, `npm run dev` bajarish yetarli. Mavjud `.env`, direktor, o‘quvchilar va baza qayta yaratilmaydi. Tekshiruvlar lokal sun’iy bazalarda; production deploy va Windows Microsoft Excel bu tuzatishda sinovga kirmaydi.

## 2026-10-10 — To‘liq Excel eksporti va namuna bezagi

[Eksport qamrovi, ustunlari va limitlari](OQUVCHILAR-EKSPORT.md). Qidirishdan keyingi icon-only tugma barcha kartalarni amaldagi vasiy bilan chiqaradi; qidiruv maydoni qisqartirildi. O‘qituvchi v1/o‘quvchi v3 import shablonlari va eksport umumiy matn kataklari, ko‘k/oq sarlavha, ustun kengliklari, yupqa chegaralar va A2 da qotirilgan birinchi qatorni ishlatadi. Tayyor ma’lumot qatorlari navbatma-navbat och fon bilan yoziladi. O‘quvchi shablonining HTTP fayl nomi ham ichidagi v3 versiyasiga moslashtirildi. Qat’iy parserning ruxsatlari kengaytirilmadi, yangi paket/migratsiya yo‘q.

Tekshiruv dalillari:

- `npm test`: **8 fayl, 144 test o‘tdi**. Yangi eksport sinovlari 25 tadan sahifalangan 28 kartani to‘liq eksport qilish, sinf/raqamning tabiiy son tartibi, bo‘sh qiymatlar, chiqarilgan karta, umumiy vasiy va bekor qilingan/bog‘lanmagan kontaktlarni chiqarib yubormaslikni tekshirdi. Alohida 5 000 sun’iy karta barcha qatorlari bilan tranzaksiya vaqt chegarasida eksport qilindi.
- Anonim va beshta boshqa rol, CSRF/Origin xatosi, tugagan sessiya, o‘zgargan rol/securityVersion, ortiqcha scope/filtr/maktab/aktyor/maydon IDlari va query parametrlari rad etildi. Auditdagi sonlardan tashqari shaxsiy qiymatlar yo‘q; majburiy audit xatosida fayl berilmadi, buffer tozalandi va parallel slot bo‘shadi. Ikki direktor sessiyasidan parallel eksport, 15 daqiqalik limit va uning muddatdan keyin tiklanishi tekshirildi. Limitdan katta ro‘yxat qisqartirilgan fayl o‘rniga aniq xato berdi.
- OOXMLning matn kataklari, XML escape, ustun indeksi, XML hajm chegarasi, sarlavha/chegara/fon/freeze bezagi va ikki shablonning worker bilan qayta o‘qilishi tekshirildi. `=HYPERLINK(...)`, `+`, `-`, `@`, boshlang‘ich nollar, URL va HTMLga o‘xshash qiymatlar formula yoki faol havola sifatida yozilmadi.
- Haqiqiy lokal Chromiumda icon-only nomlangan tugma, qisqargan qidiruv, eksport xatosidan keyin qayta urinish va bo‘sh filtrlangan ro‘yxatdan barcha kartalarni haqiqiy yuklab olish tekshirildi. Filtrlar saqlandi, kontaktlar roster DOMiga chiqmadi. Yuklangan fayl mustaqil openpyxl bilan ochildi: to‘liq qatorlar, 21 ustun, telefon/formulaga o‘xshash ismning matnligi, blue/white header, border, stripe, kenglik va freeze tekshirildi. Ilovadan yuklangan yangi o‘quvchi v3 va o‘qituvchi v1 shablonlari shu dasturda to‘ldirilib, haqiqiy UI upload → preview → confirm orqali saqlandi.
- 1440/390/320 px da gorizontal chiqish yo‘q; desktop va telefon filtr/tugma ko‘rinishi vizual ko‘rib chiqildi. JavaScript xatosi, tashqi so‘rov yoki localStorage/sessionStorage yozuvi yo‘q. `npm audit --omit=dev` production bog‘liqliklarida **0 zaiflik** qaytardi.
- Yakuniy `npm run build` API va Next.js production buildni tugatdi; `npm run typecheck` ikkala workspace uchun o‘tdi. Staged fayllar va yig‘ilgan brauzer JS/CSS/map fayllari lokal kalitlar, baza/parol va autentifikatsiya qiymatlari sizishi bo‘yicha tekshirildi.

Sinovlar sun’iy lokal dev va alohida test bazalarida bajarildi; foydalanuvchining 528 haqiqiy kartasi yoki shaxsiy fayllari ishlatilmadi. Dastlab to‘xtagan lokal PostgreSQL xizmati qayta ishga tushirildi; dastlabki boshlanmagan testlar muvaffaqiyat deb sanalmadi. Windows Microsoft Excel ilovasi va production HTTPS/infratuzilmasi bu tekshiruvga kirmaydi.
