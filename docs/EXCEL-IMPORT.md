# Excel import — talab va qabul shartnomasi

**Sana:** 2026-10-09. **Holat:** o‘qituvchi va o‘quvchi v1 endpointlari va himoyalari implementatsiya qilindi; [xodimlar](XODIMLAR-TEKSHIRUV.md) va [o‘quvchilar](OQUVCHILAR-TEKSHIRUV.md) tekshiruv dalillari. Dars jadvali uchun fan nomlari yoziladigan haftalik matritsa v1 ulandi; foydalanish va himoya chegaralari [dars jadvali yo‘riqnomasida](DARS-JADVALI.md).

**Asos:** TZ v1.1 24.1; foydalanuvchining o‘quvchi, o‘qituvchi va dars jadvali uchun namuna Excel, faqat Excel qabul qilish va API orqali zararli faylni rad etish ko‘rsatmasi. [AGENTS.md](../AGENTS.md) va [XAVFSIZLIK.md](XAVFSIZLIK.md) har bir implementatsiya va sinovda majburiy.

## 1. Qamrov va navbat

O‘quvchi va xodim importi oldingi TZda bor. O‘qituvchi uchun alohida shablon va dars jadvali importi aniqlashtirildi. Qo‘lda kiritish ham ishlaydi. Boshida importni direktor bajaradi; yordamchi admin uchun huquq berish faqat uning server permission modeli tayyor bo‘lganda ulanadi. O‘qituvchi, buxgalter, ota-ona yoki o‘quvchi ushbu boshqaruv importlariga avtomatik ruxsat olmaydi.

Avval o‘quv yili, sinf, fan va xona ma’lumotlari, keyin xodim va o‘quvchi moduli ishlab chiqiladi. O‘quvchi/o‘qituvchi importi tegishli modul bilan birga ulanadi. Jadval importi esa guruh, a’zolik va jadvalning to‘qnashuv tekshiruvlari tayyor bo‘lganda ishlaydi.

## 2. Foydalanuvchi jarayoni

1. Tegishli bo‘limda **«Excel namunasini yuklab olish»** tugmasi.
2. Fayldagi **Malumotlar** varag‘i to‘ldiriladi; **Yoriqnoma** va **Namuna** yordam beradi. Namuna varag‘idagi sun’iy qatorlar import qilinmaydi.
3. **«Excel orqali yuklash»**: `.xlsx` tanlash. Boshqa tur uchun: **«Faqat .xlsx formatidagi Excel faylini yuklash mumkin.»**
4. Server fayl xavfsizligi, shablon versiyasi va ma’lumotlarni tekshiradi. Xato bo‘lsa satr, ustun va tuzatish sababi ko‘rsatiladi; bazaga biznes yozuvi hali kiritilmaydi.
5. Natijada yangi yozuvlar soni, takrorlar, xatolar va kutilayotgan ta’sir oldindan ko‘rsatiladi.
6. **«Tasdiqlab saqlash»**: server vakolat, import egasi, muddati, bog‘lanishlar va joriy baza holatini qayta tekshiradi; yozuvlar va audit tranzaksiyada saqlanadi.
7. Yakuniy natijada qabul/rad soni va import holati ko‘rinadi. Aloqa uzilganda ayni ishning natijasi tekshiriladi; fayl ko‘r-ko‘rona qayta import qilinmaydi.

Boshlang‘ich rejim: barcha qatorlar to‘g‘ri bo‘lmaguncha tasdiqlash yopiq. «Faqat to‘g‘ri qatorlar» va mavjud kartalarni ommaviy yangilash boshlang‘ich rejimga kirmaydi; keyin alohida boshqariladigan imkoniyat bo‘lishi mumkin. Bir xil ishni takror tasdiqlash ayni natijani qaytaradi; yangi o‘quvchi importida bir xil tekshirilgan qatorlar to‘plamini yana saqlashni maktab/yil qamrovidagi doimiy HMAC qaydi to‘sadi; xodimlar va jadval uchun domenning noyob raqamlari/kalitlari tekshiriladi.

## 3. Namuna fayllar va maydonlar

[namunalar](namunalar/) ichidagi **v0.1** fayllar qoralama shartnoma: haqiqiy foydalanuvchi ma’lumoti yo‘q, Malumotlar varag‘i bo‘sh, Namuna varag‘i alohida. v0.1 qoralamalari amaldagi importga mos emas; o‘qituvchi v1 va o‘quvchi v3 shablonlari himoyalangan ilova endpointlaridan olinadi. Ularning ko‘k sarlavha, mos kenglik, chegara va qotirilgan birinchi qator bezagi shablon versiyasi/ustunlarini o‘zgartirmaydi. Barcha kataklar aniq matn bo‘lib qoladi; bezak uchun formula, faol filtr, table qismi yoki tashqi bog‘lanish qo‘shilmaydi. [O‘quvchilar eksporti](OQUVCHILAR-EKSPORT.md) alohida hisobot bo‘lib, import shabloni o‘rniga ishlatilmaydi.

### O‘quvchilar — oquvchilar-v3.xlsx

| Ustun | Qoidasi |
|---|---|
| oquvchi_raqami | CREATE rejimida bo‘sh; tasdiqlashda baza doimiy MAKTAB raqamini beradi. CONTACTS rejimida mavjud kartaning raqami majburiy |
| familiya, ism | Majburiy, har biri 1–100 belgi |
| ota_ismi | Ixtiyoriy, 100 belgigacha |
| tugilgan_sana | Faol sinfga qabul uchun majburiy; YYYY-MM-DD; kelajak sana emas |
| jins | OGIL yoki QIZ; bo‘sh bo‘lsa noma’lum, yashirincha bir jinsga hisoblanmaydi |
| sinf_kodi | Faol sinfga qabul uchun mavjud sinf kodi; o‘quv yili interfeysdagi ruxsatli tanlovdan |
| qabul_sana | Sinfga qabul uchun majburiy; YYYY-MM-DD; o‘quv yili va tarixga mos |

Sinf kodi va qabul sanasi ikkalasi bo‘sh bo‘lsa faqat qabulga tayyor karta ochiladi; bittasi to‘ldirilsa ikkalasi talab qilinadi. Tanlangan yil server import ishida saqlanadi. F.I.Sh.ning o‘zi dublikat kaliti emas. Mavjud raqam ustidan yozilmaydi. O‘quvchining bir davrda ikki faol sinfga a’zoligi taqiqlanadi. Vasiy kartasi va tasdiqlanadigan bog‘lanish alohida oqim; import ota-onaga yashirin kirish vakolati bermaydi.

### O‘qituvchilar — oqituvchilar-v1.xlsx

| Ustun | Qoidasi |
|---|---|
| xodim_raqami | Majburiy, maktabda yagona ichki raqam; matn |
| familiya, ism | Majburiy, har biri 1–100 belgi |
| ota_ismi | Ixtiyoriy, 100 belgigacha |
| telefon | Ixtiyoriy, xalqaro format; matn. +998 bilan boshlanishi formula emas |
| ish_boshlash_sana | Majburiy, YYYY-MM-DD |
| fan_kodlari | Mavjud fan kodlari, ko‘p bo‘lsa nuqtali vergul bilan; fan biriktirishga tegishli tekshiruv |

Bu o‘qituvchi profili shabloni; foydalanuvchi roli fayldan olinmaydi. Login akkaunti, parol berish va huquqlar alohida nazoratli amal. Fan biriktirish barcha sinflarga kirish huquqini bermaydi. Shablonda maosh, bank rekvizitlari, pasport yoki maxfiy autentifikatsiya maydonlari yo‘q.

### Dars jadvali — dars-jadvali-v1.xlsx

Avvalgi v0.1 ustunli fayl qoralama bo‘lib qoladi va yangi importga qabul
qilinmaydi. Amaldagi shablon ilovaning vakolatli endpointidan olinadi.

| Ustun | Mazmuni |
|---|---|
| Dars | Dastur yozgan 1–30 orasidagi dars raqami; matn |
| Dushanba … Juma | Katakka faqat fan nomi yoki bo‘sh qiymat |
| Shanba | Faqat 6 kunlik vaqt tartibida mavjud |

`maktabcrm:schedule:v1:5` yoki `maktabcrm:schedule:v1:6` markerli uch varaq:
Yoriqnoma, Malumotlar, Namuna. Faqat Malumotlar import qilinadi.
Sinf, chorak, amal sanalari va ixtiyoriy umumiy xona interfeys/API scope orqali
aniq tanlanadi va serverda tekshiriladi. Fayldan maktab, rol, actor yoki
o‘qituvchi vakolati berilmaydi. Vaqt va o‘qituvchi amaldagi biriktiruvlardan
olinadi; noaniq guruh/xona oldindan ko‘rishda tanlanib qayta tekshiriladi.

To‘qnashuv va preview/confirm/ownership/TTL/audit shartlari yuqoridagi umumiy
shartnoma bo‘yicha. Bo‘sh katak mavjud darsni o‘chirmaydi. Bir xil mavjud dars
unchanged, boshqasi conflict hisoblanadi. To‘liq foydalanish:
[DARS-JADVALI.md](DARS-JADVALI.md).

## 4. Serverdagi fayl himoyasi

Frontenddagi `accept=".xlsx"` faqat qulaylik. HTTP APIga to‘g‘ridan-to‘g‘ri yuborilgan fayl ham ayni tekshiruvdan o‘tadi:

- Faqat `.xlsx`; `.xls`, `.xlsm`, `.xlsb`, `.csv`, `.zip`, PDF, dastur va boshqa turlar rad etiladi. Kengaytma katta/kichik harf bo‘yicha normallashtiriladi; fayl nomi disk yo‘li sifatida ishlatilmaydi.
- Content-Type va fayl nomi ishonch manbasi emas. ZIP signaturasi, barcha entrylar, haqiqiy OOXML content type, workbook/worksheet va relationship tuzilishi mos bo‘lishi shart. Makrosli workbook `.xlsx` deb nomlanganda ham rad etiladi. Buzilgan yoki shifrlangan/parolli paket ochilmaydi.
- VBA/XLM, VBA loyihalari, macro sheets, OLE/ActiveX, executable/embedded obyektlar, tashqi relationship, external links, data connection/query va DDE rad etiladi. Importga kerak bo‘lmagan noma’lum paket qismlari jim qabul qilinmaydi. Qo‘llab-quvvatlanadigan qismlar uchun ruxsat ro‘yxati bo‘ladi.
- Katak formulasi yoki array/shared formula rad etiladi; formula hisoblanmaydi va keshlangan natija oddiy qiymat sifatida olinmaydi. XML DTD/entity va tashqi resurs yechish taqiqlanadi; parser tarmoqqa chiqmaydi va hech qanday `eval`/buyruq bajarmaydi.
- Microsoft Excel saqlaganda qo‘shadigan cheklangan xizmat metama’lumotlari qabul qilinib, olib tashlanadi: workbookning bitta `Choice → absPath` yozuvi va bo‘sh `revisionPtr`; stylesdagi aniq GUID/namespace bilan barg ko‘rinishidagi standart slicer/timeline uslublari; themedagi aniq GUID/namespace bilan barg ko‘rinishidagi `themeFamily`. Ular faqat o‘zining belgilangan paket qismida, ruxsatli atributlar bilan qabul qilinadi. Yo‘l ochilmaydi, muqobil XML shoxi bajarilmaydi va hujjat IDsi import natijasiga chiqmaydi. Noma’lum kengaytma, qo‘shimcha bola/atribut, boshqa varaqdagi xizmat yozuvi, formula va obyekt rad etiladi; umumiy ZIP/XML/hajm/chuqurlik limitlari bu yozuvlarda ham amal qiladi.
- Excel filtrni olib tashlagandan keyin qoldiradigan `_xlnm._FilterDatabase` nomi faqat workbookdagi bitta `definedNames` ichida, standart namespace va `name/localSheetId/hidden` atributlari bilan qabul qilinadi va olib tashlanadi. Qiymati formulaga aylantirilmaydigan aniq lokal absolyut `A1:G…` yoki `A1:H…` diapazoni, tanlangan shablon ustunlari, varaq indeksi/nomi va satr chegaralariga mos bo‘lishi shart. Har varaq uchun bitta yozuv; noma’lum nom, tashqi manba, funksiya/formula, ortiqcha atribut/bola, noto‘g‘ri scope yoki katta diapazon rad etiladi. Ushbu xizmat nomining `hidden` flagi katak yoki satrni yashirish bilan bir xil emas: haqiqiy yashirilgan satr/ustun/varaq hamda faol `autoFilter` hali rad etiladi. Diapazon import uchun qatorlarni tanlamaydi; barcha Malumotlar qatorlari odatdagi tekshiruvdan o‘tadi.
- Arxiv entrylari diskka foydalanuvchi yo‘llari bilan ochilmaydi. Absolyut yo‘l, `..`, backslash orqali chiqish, symlink, takroriy entry va markaziy/lokal header nomi farqi rad etiladi. ZIP hajmi ochishdan oldin va oqim davomida tekshiriladi; faqat e’lon qilingan hajmga ishonilmaydi.
- 2026-10-09 dagi foydalanuvchi qarori: Excel importi tashqi antivirus xizmatiga bog‘lanmaydi. Qat’iy OOXML tekshiruvi cheklangan workerda bajariladi; faqat shablondagi matn qiymatlari olinadi. Asl fayl saqlanmaydi, qayta tarqatilmaydi yoki bajarilmaydi. Tekshiruv xatosi, worker to‘xtashi yoki vaqt tugashida import rad etiladi; tekshiruvni chetlab o‘tadigan fallback yo‘q. ClamAV, uning bazasi yoki pullik xizmat talab qilinmaydi. Parser paketlari yangilanib, zaifliklar nazorat qilinadi; bu antivirus imzo tekshiruvi yoki barcha zararli fayllarni aniqlash kafolati emas.
- Server faqat shablondagi tanish maydonlarni qabul qiladi. Ortiqcha ustun, takroriy header, noto‘g‘ri shablon versiyasi, yashirin satr/ustun/varaq yoki qo‘llab-quvvatlanmagan tuzilma tushunarli xato beradi. Faqat Malumotlar varag‘idagi qatorlar import qilinadi.
- Katakning matni ma’lumot sifatida olinadi, HTML sifatida bajarilmaydi. Har maydon o‘z formatida tekshiriladi; `+998...` telefon matni avtomatik zararli deb belgilanmaydi. Keyingi Excel eksportida foydalanuvchi matni formula emas, matn tipidagi katakka yoziladi; URL avtomatik faol havolaga aylantirilmaydi.

### Boshlang‘ich texnik limitlar — taklif

| Chegara | Boshlang‘ich qiymat |
|---|---|
| Yuklangan fayl | 5 MiBgacha; reverse proxy va serverda, bufferga olishdan oldin ham |
| ZIP ochilgan jami hajmi | 50 MiBgacha; har bir entry ham cheklangan |
| ZIP entrylari | 512 tagacha |
| Malumotlar qatorlari | 5 000gacha — TZdagi taklif bilan mos |
| Ustunlar | 40gacha; ayni shablonda aniq ruxsatli ustunlar |
| Katak matni | 2 000gacha; ism kabi maydonning 100 belgilik limiti ham saqlanadi |
| Parser ishlashi | Alohida cheklangan worker/process, 128 MiB va 5 soniya boshlang‘ich budjet; oqim/chuqurlik chegaralari ham bo‘ladi |
| Parallel ish | Bir foydalanuvchiga bir faol tekshirish; umumiy navbat va tezlik limiti |
| Preview muddati | 30 daqiqa; muddati tugasa qayta tekshirish |
| Vaqtinchalik shaxsiy fayl/natija | Ish tugagach tez tozalanadi; tugamagan fayl uchun 24 soatlik boshlang‘ich TTL; kerakli audit fayl tarkibisiz qoladi |

Bu limitlar xavfsiz real fayllar va chegaraviy sinov bilan tekshiriladi; tekshiruvsiz ishlaydigan limit deb hisoblanmaydi. Kattaroq import alohida limit/navbat bilan, mavjud tekshiruvlarni olib tashlamasdan tashkil qilinadi.

## 5. Vakolat, saqlash va audit

- Shablon olish, upload, preview, progress/xatolar, natija va confirm yo‘llarining har biri autentifikatsiya hamda import vakolatini tekshiradi. Cookie orqali o‘zgartirishlarda CSRF va Origin himoyasi saqlanadi.
- Import ishini yaratgan shaxs va maktab server sessiyasidan olinadi. Boshqa import IDsi, eski sessiya yoki huquqi bekor qilingan foydalanuvchi orqali preview/confirm/xato hisobotiga kirish taqiqlanadi.
- Qabul qilingan fayl tekshirish vaqtida private RAM bufferida; disk/public katalog yoki ommaviy URL yo‘q. Tekshirishdan keyin buffer tozalanadi; original fayl saqlanmaydi. Vaqtinchalik qator ma’lumotlari shifrlangan previewda; oddiy log va browser localStoragega yozilmaydi.
- Tasdiqlash server saqlagan, tekshirilgan fayl hashiga, shablon versiyasi va normallashtirilgan natijaga bog‘langan. Browser previewni yoki fayl mazmunini almashtirib yozuv saqlata olmaydi; o‘zgarish qayta tekshiruv talab qiladi.
- Confirmda joriy vakolat va mavjud baza holati qayta tekshiriladi. Idempotentlik, noyob kalitlar va tranzaksiya parallel dublikat/tarixni buzishga yo‘l qo‘ymaydi.
- Login/parol, role/permission, securityVersion, actorId, audit, tasdiqlovchi, vasiy kirish doirasi va jadval nashr holati fayldan berilmaydi. Moliya yoki boshlang‘ich qarz bu shablonlarga kirmaydi.
- Auditda server aniqlagan aktyor, import turi/IDsi, vaqt, holat, qabul/rad soni va biznes o‘zgarishlariga bog‘lanish qayd etiladi. To‘liq Excel, barcha bolalar ro‘yxati, maxfiy qiymat yoki zararli faylning raw mazmuni audit/logga ko‘chirilmaydi.
- Xato hisoboti shaxsiy ma’lumot berishi mumkin; u ham ruxsatli endpointdan olinadi. SQL, stack, storage yo‘li va sirlar xato javobiga chiqmaydi.

## 6. Implementatsiya qabul sinovlari

Import tayyor deb hisoblanishi uchun quyidagilar bajariladi; bu ro‘yxat hozir o‘tgan testlar ro‘yxati emas:

1. Tizimga kirmagan yoki vakolatsiz rollarning shablon/upload/preview/progress/confirm/natija so‘rovlari rad etiladi; APIga to‘g‘ridan-to‘g‘ri so‘rov ham.
2. CSRF/Origin xatosi, begona import IDsi, vakolati bekor bo‘lgan sessiya va muddati tugagan preview rad etiladi.
3. EXE/ZIP/PDFni `.xlsx` deb nomlash, MIME soxtalashtirish, shifrlangan/buzilgan OOXML va makrosli paket rad etiladi.
4. VBA/XLM, formula/cached formula, DDE, tashqi relationship, OLE/ActiveX, embedded obyekt va XML entity rad etiladi; server tarmoq so‘rovi/buyruq bajarmaydi.
5. ZIP bomb, path traversal, duplicate entry, declared/actual hajm nomuvofiqligi, ko‘p entry/satr/ustun/katak va timeout resurs cheklovlarida to‘xtaydi.
6. Oddiy shablon, apostrofli o‘zbek ism, matndagi `+998` telefon, boshlang‘ich nolli ichki raqam va YYYY-MM-DD sana to‘g‘ri qabul qilinadi. Katak HTMLga o‘xshash matni brauzerda bajarilmaydi.
7. Majburiy/ortiqcha ustun, noto‘g‘ri sana, mavjud bo‘lmagan sinf/fan/xona, fayldagi va bazadagi dublikat aniq satr xatosi beradi; preview biznes bazasini o‘zgartirmaydi.
8. Student sinf davri hamda o‘qituvchi/xona/o‘quvchi jadval to‘qnashuvi, aralash daraja guruhlari va nusxalangan dars qatorlari serverda tekshiriladi.
9. Previewdan keyin baza o‘zgarsa confirm yangi holatga qarshi tekshiradi; mijoz yuborgan almashtirilgan qatorlar qabul qilinmaydi.
10. Bir ishning ikki parallel/takror tasdig‘i bitta natija beradi; tranzaksiya xatosida biznes yozuvlari va zarur audit qisman qolmaydi. Bir faylni qayta upload qilish ham domen kalitlari bilan dublikat yaratmaydi.
11. Sirlar/shaxsiy qatorlar Git, browser bundle, oddiy log, ochiq fayl URLsi va ruxsatsiz xato/natija hisobotiga chiqmaydi; TTL bo‘yicha private vaqtinchalik ma’lumot tozalanadi.
12. Zarur build/typecheck, modul funksional sinovlari, parser paketlarining zaifliklari va namuna fayllarning xavfsiz tuzilishi tekshiriladi.

## 7. O‘quvchi va vasiy v2 shartnomasi — 2026-10-10

O‘quvchi shabloni A–P orasidagi aniq 16 ustun bilan v2. Qo‘shimcha sakkiz maydon kontakt ma’lumotlari; moliyaviy huquq, bildirishnoma roziligi, akkaunt yoki bot ulanishi fayldan qabul qilinmaydi. Aniq ustunlar va ikkita rejim [foydalanish yo‘riqnomasida](EXCEL-IMPORT-FOYDALANISH.md).

ZIP hajmi, 5 soniya, 128 MiB worker, parallel yuklash, makros/formula/tashqi havola/yashirin satrlarni rad etish saqlanadi. XML tugun va sharedString soni faqat ayni server tanlagan ustunlar soni × 5001 qator chegarasiga mos hisoblanadi. Filtr xizmat nomi faqat ayni shablonning oxirgi ustunigacha ruxsatli; boshqa diapazonlar qabul qilinmaydi. Eski v1 shablonlar va ishlar qayta yuklashni talab qiladi.

CONTACTS mavjud o‘quvchilarni profil yoki sinf tarixini o‘zgartirmasdan to‘ldiradi; raqam va shaxsiy identifikatsiya maydonlari mosligi, mavjud kontakt konflikti, holat o‘zgarishlari, idempotentlik va audit rollback serverda tekshiriladi. Barcha kontakt qiymatlari import preview javobidan chiqariladi; karta tafsiloti auth/rol/maktab qamrovi bilan himoyalangan.

## 8. Avtomatik ichki raqam — v3

A–P ustunlari saqlanadi; `maktabcrm:students:v3` shabloni CREATE uchun bo‘sh raqam, CONTACTS uchun mavjud raqam talab qiladi. Eski v1/v2 fayl yoki tasdiqlanmagan preview yangi qoidalar bilan saqlanmaydi. Yangi namunaga qiymatlarni ko‘chirib qayta tekshirish kerak.

Bazadagi maktab hisoblagichi qator qulfi bilan avtomatik ajratadi. Runtime raqamni INSERT/UPDATE qila olmaydi va hisoblagichni o‘qish, kamaytirish, o‘chirish yoki TRUNCATE vakolatiga ega emas. Raqam va maktab identifikatori DB triggerda ham o‘zgarmas. Ishonchli migrator mavjud identifikatorlarni tiklay olsa ham hisoblagich faqat yuqoriga moslashadi; ilovaning yaratish APIlari bunday maydonni rad etadi.

Raqam faqat tasdiqlangan yozuvda ajratiladi. Import barcha profillar, bog‘lanishlar, sinf tarixi, hisoblagich va zarur audit bilan bitta tranzaksiyada. Xatoda hech bir yangi karta saqlanmaydi. Parallel tasdiqlash hamda bir xil tekshirilgan qatorlar/yilni yangi ish sifatida qayta saqlash doimiy `StudentCreationReceipt` orqali cheklanadi. Unda F.I.Sh. yoki kontakt qiymatlari saqlanmaydi: ajratilgan kalitli HMAC, maktab va import IDsi bor; TTL tozalashi uni o‘chirmaydi. Runtime qaydni UPDATE/DELETE/TRUNCATE qila olmaydi. F.I.Sh. o‘zi noyob kalit emas; aynan takrorlangan fayl qatori rad etiladi, bir xil ismli alohida o‘quvchilar avtomatik birlashtirilmaydi.

CREATE qaydi yil va normalizatsiyalangan o‘quvchi profil to‘plamiga bog‘lanadi. Qator tartibi, vasiy telefoni yoki sinf ma’lumotini almashtirib shu to‘plamni qayta yaratish rad etiladi; mavjud kontakt uchun CONTACTS, sinf uchun karta tarixi ishlatiladi.


## Amalga oshirilgan guruh taqsimlash shabloni — 2026-10-10

`maktabcrm:groups:v2` markerli `guruhlar-v2.xlsx` shabloniga qat’iy besh ustun: `oquvchi_raqami`, `familiya`, `ism`, `otasining_ismi`, `guruh_kodi`. Raqam va F.I.Sh. mavjud kartaga mosligi tekshiriladi. Boshlanish va tugash sanalari guruhdan olinadi; sinf/reja/o‘qituvchi davri ularni to‘liq qamramasa import rad etiladi. Eski v1 namuna va preview yangi import uchun ishlatilmaydi; yangi namuna olib qayta tekshiring. Amaldagi worker ZIP/XML xavfsizlik cheklovlari shu turga ham qo‘llanadi; import schema allowlist kengaytirildi, bajariladigan OOXML tarkibi qabul qilinmaydi. Barcha kataklar matn; mavjud pupil/scheme/group/source periods serverda tekshiriladi. Yangi akkaunt, guruh yoki pupil yaratish, raqamni almashtirish va yashirin avtomatik ko‘chirish bu oqimga kirmaydi.

Preview aynan yuklagan actor/sessiya/maktabga bog‘langan va AES-GCM orqali alohida kontekstda shifrlangan; 30 daqiqada eskiradi. Tasdiqlashda manbalar va sxema/guruh versiyalari qayta tekshiriladi. Qatorlar, preview holati va audit atomar saqlanadi; takroriy tasdiqlash idempotent. [Guruhlar tekshiruv qaydi](GURUHLAR-TEKSHIRUV.md). Bu jadval importi emas; jadval to‘qnashuvlari keyingi modulda amalga oshiriladi.

## 9. 5 000 o‘quvchi importi unumdorligi — 2026-10-14

5 000 yangi o‘quvchini tasdiqlashdagi raqam ajratish va XML xotira xarajati
[unumdorlik tuzatishida](OQUVCHI-IMPORT-UNUMDORLIGI.md) bayon qilingan.
10 soniyalik tranzaksiya, 5 soniyalik/128 MB parser va fayl/qator cheklovlari
saqlangan. Oldindan tayyorlangan parser ko‘pi bilan ikkita va har biri bir
fayldan keyin yopiladi; turli importlar o‘rtasida worker holati qayta ishlatilmaydi.

2026-10-15: 018–019 migratsiyalar bilan [katta import/guruh taqsimlash](GURUH-IMPORT-UNUMDORLIGI.md)
optimallashtirildi. Excel ustunlari/versiyalari, ruxsatlar, fayl/parser limitlari
va atomar audit saqlangan. Umumiy tekshiruv: 313/313 test.

## 10. Fan va xona kataloglari — 2026-10-21

[Fan/xona importi](MAKTAB-SOZLAMALARI.md#fan-va-xona-excel-importi) yangi `maktabcrm:subjects:v1` va `maktabcrm:rooms:v1` shablonlarida ishlaydi. Kod kiritilmaydi. Xona sig‘imi bo‘sh bo‘lsa 24; sinf ixtiyoriy. Faqat direktor, qat’iy `.xlsx` parseri va umumiy resurs/vakolat/preview/atomar audit shartlari qo‘llanadi. Foydalanuvchining shu kataloglar uchun tasdiqlagan dizayniga muvofiq, yangi to‘g‘ri qatorlar alohida tasdiqlanadi, mavjud va xatoli qatorlar o‘tkaziladi. Boshqa importlarning hamma-qator-to‘g‘ri rejimi o‘zgarmaydi.

## 11. Boshqariladigan o‘quvchilar — 2026-10-25

`/imports/pupils` uchun 1000 qator / 5 MiB chegarasi. 17 ta ustunli `maktabcrm:pupils:v1` shabloni saqlanadi, mavjud 500 qatorlik fayllar ham mos. Parserning 5 soniya / 128 MiB, qat’iy ZIP/XML tekshiruvi hamda rol/sessiya/CSRF/preview/audit himoyalari saqlanadi. Faqat pupil turi 1000 qatorgacha kengayadi; xodimlar va sinflar 500, eski o‘quvchi/guruh importi 5000 bo‘lib qoladi. DB chegarasi alohida migratsiya bilan 1000 ga ko‘tariladi. Qo‘llanma va xavfsiz xato kodlari: [O‘quvchilar boshqaruvi](OQUVCHILAR-BOSHQARUVI.md).

## 12. Jadvalning yangi qoralama importi — 2026-10-29

`/timetable/import/template`, `/preview`, `/review` mavjud schedule5/6 shabloni va qat’iy parserdan foydalanadi. UI jadval ostida ochiladi. Oldindan ko‘rish biznes jadvalini o‘zgartirmaydi; qaytgan taklif `/timetable/save` orqali oddiy qo‘lda tahrirlash vakolati, joriy manbalar va versiyaga qarshi qayta tekshirilib faqat private qoralamaga saqlanadi. Nashr alohida. Original XLSX bufferi nolga tozalanadi, tashqi xizmatga yuborilmaydi. Mazmun/ID/maktab/rol/CSRF/audit va parallel parser limitlari saqlangan. To‘liq oqim: [workspace](DARS-JADVALI-WORKSPACE.md).

Fan–o‘qituvchi biriktirish uchun alohida, tekshirilgan XLSX namuna va 200 qatorlik oldindan ko‘rish/tasdiqlash oqimi: [Fan va o‘qituvchi biriktirish](FAN-OQITUVCHI-BIRIKTIRISH.md).

## Moliya uchun tasdiqlangan alohida rejim — 2026-11-07

[Moliya importi](MOLIYA-IMPORT.md): to‘rt varaqli o‘zbekcha namuna, 100 qator, 5 MiB, oldindan tekshirish va atomar tasdiqlash. Faqat finance-* shablonida ruxsatli son ustunlariga cheklangan arifmetika istisnosi bor; boshqa importlarning formula taqiqi saqlanadi. Oylik takrori, bank to‘lov raqami, manba tasdig‘i, joriy qoldiq, yopiq davr, import egasi, vakolat va audit qayta tekshiriladi.
