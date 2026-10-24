# Guruhlar va fan rejasi — 2026-10-10

Direktorning **Guruhlar** menyusi ishga tushdi. Fan, sinf va o‘qituvchi avval mavjud bo‘lishi kerak. Profil yaratish yoki guruhga biriktirish akkaunt, moliyaviy vakolat yoki vasiylik huquqi bermaydi.

## Ishlash tartibi

1. O‘quv yilini tanlang. Faol yoki qoralama yil tahrirlanadi; yopilgan yil tarixi ko‘riladi.
2. **Fan rejasi**da butun sinf uchun fan, o‘qituvchi va davrni belgilang. **Guruh sxemalari**da sinf ichidagi guruh uchun bitta sinf, daraja guruhi uchun bir yoki bir nechta sinfni tanlang. Masalan, 7-A, 8-A va 9-A bir ingliz tili sxemasiga kiradi. Sxema yaratish tanlangan sinflarning fan rejalarini birga saqlaydi.
3. Sxemada kod, nom, ixtiyoriy daraja, sig‘im (1–500), o‘qituvchi va davr bilan guruh yarating. O‘qituvchi faol va shu fanga biriktirilgan bo‘lishi, ish davri guruhni qamrashi kerak.
4. O‘quvchilarni taqsimlash ro‘yxatida dastlab 8 qator, kengaytirilganda sahifada 25 tagacha ko‘rsatiladi. Sahifadagi bir yoki bir nechta o‘quvchini tanlab, maqsad guruhga **Biriktirish**ni tasdiqlang. Sabab majburiy. **Ko‘chirish** uchun tanlanganlar bitta boshlang‘ich guruhdan bo‘lsin. **Yakunlash** ularning a’zoligini bugundan tugatadi.
5. **Tarix**da oldingi o‘qituvchilar, o‘quvchilar va a’zolik davrlari saqlanadi. Ro‘yxat sanasini o‘zgartirib oldingi tarkib ko‘riladi. O‘quvchi asosiy sinfi va doimiy ichki raqami o‘zgarmaydi.

Bir fan/sinfning ustma-ust fan rejalariga yo‘l qo‘yilmaydi. Bir o‘quvchi bir sxemada bir vaqtda bitta guruhga kiradi; boshqa fan sxemasidagi a’zolik alohida. Hozirgi amaliyotda ko‘chirish, a’zolik/rejani yakunlash va o‘qituvchi almashtirish **bugungi sana** bilan bajariladi. Interfeysdagi qo‘lda taqsimlash ham bugundan boshlanadi. Excel v2 bilan sanalar guruhdan olinadi; guruh davri manba sinf/reja/o‘qituvchi davriga to‘liq mosligi va mavjud a’zolik bilan to‘qnashmasligi tekshiriladi.

Kiritiladigan tugash sanasi shu kunni ham qamraydi. Baza `[boshlanish, tugash)` davridan foydalanadi: yangi a’zolik 10-oktabrdan boshlangan bo‘lsa, oldingi a’zolik 9-oktabrgacha ko‘rsatiladi. Bir kunda boshlanib bekor qilingan yozuv bo‘sh davr sifatida tarixda qoladi, joriy tarkib/sig‘imga kirmaydi.

Sinf almashtirilsa yoki o‘quvchi holati sabab sinf a’zoligi yakunlansa, shu qabulga bog‘liq guruh a’zoliklari ham yakunlanadi. Yangi sinf guruhiga alohida biriktiriladi. Fan rejasi yopilishi ham tegishli a’zoliklarni tugatadi. Kelgusi fan rejasi bor yilni yopish, fan/sinfni arxivlash yoki kerakli o‘qituvchini/fan biriktirishini bekor qilish rad etiladi. Avval bog‘liq rejani yakunlash, o‘qituvchini almashtirish yoki tugagan guruhni arxivlash kerak. Fan rejasi yakunlangan bo‘lsa ham kelgusi guruh o‘qituvchisi bor yil/fanni yopish rad etiladi; guruhni ham arxivlang. Sig‘im tarixiy eng yuqori bir vaqtdagi a’zolikdan kichiklashtirilmaydi.

## Excel taqsimlash

Ilovadan `guruhlar-v2.xlsx` namunasi olinadi. `Malumotlar` varag‘ini A2 dan to‘ldiring; `Namuna` saqlanmaydi. Barcha kataklar matn:

| oquvchi_raqami | familiya | ism | otasining_ismi | guruh_kodi |
| --- | --- | --- | --- | --- |
| MAKTAB1 | O‘rinov | Namuna | Sinov o‘g‘li | DARAJA1 |

Bu fayl yangi o‘quvchi/guruh yaratmaydi va boshqa guruhdan avtomatik ko‘chirmaydi. Tanlangan sxemada mavjud kodlar ishlatiladi. Ko‘chirish yuqoridagi alohida, sababli amalda bajariladi. Bir xil mavjud a’zolik qayta import qilinsa o‘zgarishsiz hisoblanadi. Bitta xato bo‘lsa ham butun import saqlanmaydi.

5 MiB fayl, 50 MiB ochilgan arxiv va 5 000 qator chegarasi mavjud. Qat’iy ZIP/XML allowlist, CRC, yo‘l/munosabat nazorati va matn kataklari tekshiruvi mavjud workerda ishlaydi; worker 128 MiB va 5 soniya bilan cheklanadi. Makros, formula, tashqi bog‘lanish, joylangan obyekt, filtr/hidden ma’lumotlari rad etiladi. ClamAV yoki tashqi fayl tekshirish xizmati talab qilinmaydi. Namuna ko‘k sarlavha, matn formatlari, ustun kengliklari va qotirilgan birinchi qator bilan yaratiladi.

Oldindan ko‘rish 30 daqiqa amal qiladi va faqat yuklagan direktorning **shu sessiyasi**da ochiladi. Qatorlar 25 tadan, xatolar 50 tadan sahifalanadi. Serverdagi preview AES-GCM bilan alohida kalit kontekstida shifrlanadi; yakunlash/bekor qilishda o‘chiriladi. Asl fayl diskka yoki public papkaga yozilmaydi; multipart buferi tozalanadi. Import tezligi 15 daqiqada 5 tekshirish, barcha import turlari uchun bir direktorga bitta va jarayonga ikkita parallel tekshirish bilan cheklanadi.

## Xavfsizlik va tekshiruv

- Guruhlar, fan rejasi, tarkib/tarix, namuna va import APIlarida amaldagi sessiya va DIRECTOR vakolati serverda tekshiriladi. O‘qituvchi kabinetiga kirish bu bosqichda ochilmagan.
- Yozishda Origin/CSRF, DTO maydonlari, maktab/manba qamrovi, sanalar, faollik va versiya tekshiriladi. Foydalanuvchi/sessiya qayta tekshiriladi; maktab yozishlari seriallanadi.
- Guruh ro‘yxati/tarix va Excelda telefon, tug‘ilgan sana, vasiy rekvizitlari yoki hisob siri qaytarilmaydi. Faqat taqsimlashga kerakli F.I.Sh., ichki raqam, sinf/guruh va sanalar bor. Audit server aktyori, IDlar, davrlar va zarur sonlarni saqlaydi; importning to‘liq qatorlari auditga kirmaydi.
- A’zolik manba sinf qabuli va fan rejasiga FK bilan bog‘langan. PostgreSQL trigger, davr exclusion va tor UPDATE grantlari tarix/manba/sig‘imni himoya qiladi. Ilova roli guruh, a’zolik, reja va o‘qituvchi tarixini DELETE/TRUNCATE qila olmaydi.
- Import tasdiqlanishida preview qatorlari, manbalar va sxema/guruh versiyalari qayta tekshiriladi. O‘zgargan ma’lumot uchun fayl qayta tekshiriladi. Takror/parallel tasdiqlash dublikat yaratmaydi; a’zolik, import holati va majburiy audit atomar yoziladi.

180 ta test o‘tdi: 144 ta oldingi regressiya, 23 ta guruh sinovi va 13 ta sinf ichidagi guruh tuzatishlari bo‘yicha sinov. Ular noto‘g‘ri rol, noma’lum/boshqa maktab ID/cursor, CSRF/Origin, ortiqcha maydon, sig‘im, parallel yozish, tarix, manba o‘zgarishi, auditdagi xato bilan rollback, sessiya/preview muddati, fayl tuzilishi, bufer tozalash va 5 000 qatorni 10 soniyalik tranzaksiya ichida saqlashni qamraydi. Ikkinchi maktab qamrovi faqat alohida lokal test bazasida vaqtincha singleton cheklovini olib tashlab sun’iy yozuvlar bilan tekshirildi; cheklov test yakunida qayta tiklanadi.

Build/TypeScript va production dependency audit (0 zaiflik) tekshirildi. Chromiumda guruh sxemasi/guruhlar, biriktirish/ko‘chirish/yakunlash, o‘qituvchi tarixi, Excel namunasini openpyxl orqali mustaqil ochib to‘ldirish va import, butun sinf rejasi/yakunlash tekshirildi. 1440, 390 va 320 px ekranlarda sahifa tashqariga chiqmaydi; jadvallar ichida gorizontal skroll mavjud. Guruh DOM/APIlarida kontakt/tug‘ilgan sana chiqmasligi, tashqi so‘rovlar va brauzer storage bo‘lmasligi tekshirildi.

**Chegara:** bu bosqich guruhlar va fan rejasi uchun. Dars jadvali, vaqt/xona/o‘qituvchi to‘qnashuvlari, davomat, jurnal va baholar keyingi bosqich. Production infratuzilmasi va yakuniy xavfsizlik tekshiruvi o‘rnini bosmaydi.

## Merge qilingandan keyin Windows CMD

Ishlayotgan dasturda `Ctrl+C` bosing, keyin:

```cmd
cd /d D:\maktabCRM
git switch main
git pull --ff-only
npm run db:generate
npm run db:migrate
npm run dev
```

`202610100004_groups`, `202610100005_group_sources`, `202610100006_group_limits` `202610100007_group_cancelled_teachers` `202610100008_empty_group_delete` va `202610110009_scheme_delete` migratsiyalari yangi jadvallar va himoyalarni qo‘shadi; mavjud o‘quvchilar, vasiylar yoki ichki raqamlarni qayta yaratmaydi. `.env`/maxfiy kalitlarni almashtirmang va bazani reset qilmang. Paketlar o‘zgarmagan, ushbu yangilanishning o‘zi uchun qayta `npm install` talab qilinmaydi. Menyuda **Guruhlar** ochiladi; haqiqiy ma’lumotlar avtomatik taqsimlanmaydi.


## Sinf ichidagi guruhlar bo‘yicha tuzatishlar

- Bir fan/sinf sxemasining ustma-ust davrli faol guruhlariga bir o‘qituvchini takror biriktirish create va teacher-change amallarida rad etiladi. Boshqa sinfga yoki daraja guruhiga biriktirish mumkin. Alohida davrlar to‘qnashuv emas.
- Jami faol guruh sig‘imi sinfning **haqiqiy faol o‘quvchilari soni** bilan cheklanadi; sinfning xona sig‘imi hisoblanmaydi. Hisoblash sanasi guruh davriga keltirilgan bugungi sana (kelgusi guruh uchun boshlanish, tugagan guruh uchun oxirgi kun). Guruh davri ichidagi boshqa guruhlar sig‘imining eng yuqori yig‘indisi olinadi. 24 o‘quvchi uchun 12+12 yoki 6+6+6+6 mumkin. Uchinchiga joy qolmasa rad etiladi. Yangi shakl qolgan sig‘imni avtomatik yozadi; admin uni kichikroq belgilashi mumkin. Bu faqat sinf ichidagi rejimga tegishli.
- Faol o‘quvchilar soni 0 bo‘lsa, shakl “avval O‘quvchilar bo‘limida o‘quvchilarni sinfga biriktiring” deb tushuntiradi. Bu holat joylar boshqa guruhlarga to‘liq taqsimlangan vaziyatdan ajratiladi. Bo‘sh sinf uchun guruh yaratish API va DBda rad etiladi; daraja guruhiga ichki sinf budjeti qo‘llanmaydi.
- O‘quvchi ketishi yoki sinf almashishi avvalgi guruhlar/sig‘im tarixini buzmaydi. Avval ortiqcha yaratilgan guruhlar migratsiyada saqlanadi; keyingi yangi, sig‘imi oshirilgan yoki qayta faollashtirilgan guruh tekshiriladi. Eski guruh nomini tahrirlash, sig‘imini tarixiy a’zolikdan past bo‘lmagan miqdorga kamaytirish va arxivlash mumkin.
- `O‘chirish` amaldagi yoki kelgusi, bo‘sh bo‘lmagan a’zoliklari yo‘q guruh uchun: sabab va versiya majburiy. O‘quvchilarni avval ko‘chirish yoki a’zoliklarini yakunlash talab etiladi. Tugagan o‘quvchi tarixi o‘chirishga to‘sqinlik qilmaydi. O‘qituvchining tugagan davri saqlanadi, davom etayotgani bugundan tugaydi, kelgusi davri bo‘sh bekor qilingan yozuvga aylanadi. Guruh `deletedAt` bilan yashiriladi va sig‘imi bo‘shaydi. Oldingi qiymatlar, server sanasi, sabab va yakunlangan/bekor qilingan o‘qituvchi davrlari soni auditga yoziladi. Fizik DELETE yo‘q; tarix saqlanadi, kod qayta ishlatilmaydi. API va PostgreSQL cheklovi `Asia/Tashkent` sanasida bir xil tekshiradi.
- Guruh amallari nomlar o‘rniga oralig‘i ochiq ikonlar bilan: tahrirlash, o‘qituvchi, tarix, o‘chirish. Har birining tooltip va accessibility nomi bor.
- Biriktirilmaganlar birinchi jadvalda; har guruh tarkibi pastda alohida nomlangan jadvalda. Har biri mustaqil server sahifalashi (25 ta), qidiruv/sana filtri va tanlash/ko‘chirish/yakunlash amallariga ega. Global sahifani brauzerda bo‘lish ishlatilmaydi. Biriktirilmaganlar qolmasa jadval sarlavhagacha qisqaradi.
- Excel v2 besh ustunli. Ism tekshiruvi NFC, bo‘shliq, harf registri va o‘zbek apostrofi ko‘rinishlarini moslashtiradi; noto‘g‘ri shaxsga biriktirish rad etiladi va xatoda bazadagi F.I.Sh. chiqarilmaydi. Sana va tugash guruhdan olinadi; qabul/guruh davri mos kelmasa avtomatik qisqartirilmaydi. Tekshirilgan preview nomlar bilan ham AES-GCM shifrlanadi; aynan aktor/sessiyaga tegishli. Eski v1 preview tasdiqlanmaydi.
- Cheklovlar server tranzaksiyasi va PostgreSQL triggerlarida bor. Maktab yozuvini qulflash parallel operatsiyalarni tartiblaydi. Audit yozilmasa guruh o‘chirish/biriktirish ham qaytadi. Yangi maxfiy endpointlar direktor sessiyasi, CSRF, DTO va maktab/obyekt qamroviga bo‘ysunadi.

## Daraja va sinf guruhlari interfeysi, eksport — 2026-10-10

**Guruhlar** ostida **Sinf guruhlari** (`/dashboard/groups/internal`), **Daraja guruhlari** (`/dashboard/groups/level`) va **Fan rejasi** (`/dashboard/groups/plans`) bor. Eski `/dashboard/groups` manzili sinf guruhlariga yo‘naltiradi. Sxemalar serverda tanlangan tur bo‘yicha filtrlanadi; alohida **Fan rejasi** sahifasi butun sinf va guruhli rejalarni birga ko‘rsatadi. Guruh sahifalaridagi takroriy tab olib tashlangan. Yangi sxema turi sahifadan olinadi. Sinf tanlovi bo‘yi cheklanmagan, ichki vertikal skrol yo‘q; kichik ekranda umumiy dialog skroli qoladi.

Sxema tanlovi va guruhlar sarlavhasi haqiqiy fan, manba sinflar va turdan tuziladi. Avval xato yozilgan sxema nomi daraja guruhini «1A sinf guruhi» deb ko‘rsatmaydi. Saqlangan nom **Sxema nomi** ostida qoladi va odatdagi tahrirlash/audit orqali o‘zgartiriladi; mavjud nom yoki tarix avtomatik almashtirilmaydi. Yangi guruhning kod/nom maydonlari server taklifi bilan to‘ldiriladi: sxema kodi + ketma-ket son, fan/manba sinflar + «birinchi guruh» yoki «birinchi daraja». Barcha saqlangan, arxivlangan va o‘chirilgan guruhlar ketma-ketlikda hisobga olinadi. Taklif 40/100 belgi chegaralariga mos va saqlashdan avval tahrirlanadi. Taklif kodni band qilmaydi; parallel bir xil kodli yaratish bazaning unique cheklovi bilan rad etiladi, dublikat hosil bo‘lmaydi. Tahrirlashda haqiqiy qiymatlar ko‘rsatiladi.

Har bir tarkib jadvali dastlab **8 qator** ko‘rsatadi. **Yana N ta o‘quvchini ko‘rsatish** shu sahifadagi qolgan qatorlarni ochadi (sahifada ko‘pi bilan 25). **8 ta qatorgacha qisqartirish** dastlabki holatga qaytaradi. Guruhlar mustaqil ochiladi; jami va ko‘rinayotgan son yoziladi. Qisqartirishda tanlov tozalanadi, «barchasini tanlash» faqat ko‘rinayotgan qatorlarga tegishli. Sahifa almashtirilganda yana 8 qator ko‘rinadi. Qatorlar taxminan 46px; uzun matn zarur bo‘lsa o‘raladi. Kichik ekranda ustunlar siqilib ketmasligi uchun jadvalni gorizontal surib ko‘rish mumkin. Bo‘sh biriktirilmagan jadval faqat sarlavhaga qisqaradi, bo‘sh guruh jadvali yashiriladi. Har ikki turda amallar ikonli va tooltip/aria-label bilan.

Daraja guruhida bir o‘qituvchi bir nechta guruhga biriktirilishi mumkin. Yaratish/almashtirishda tanlangan o‘qituvchining shu sxema va davrdagi boshqa faol guruhlari soni ixcham xabarda ko‘rsatiladi. O‘chirilgan yoki nol davrli bekor qilingan biriktirishlar hisoblanmaydi. Bu dars vaqtlarining to‘qnashuv tekshiruvi emas; jadval moduli hali ulanmagan. Sinf ichidagi o‘qituvchi takrorlash cheklovi saqlanadi.

### Importga mos eksport

- Taqsimlash bo‘limi tepasidagi Excel/yuklash ikoni tanlangan sxemaning manba sinflaridagi **barcha o‘quvchilarni** oladi; qidiruv va sahifa uni toraytirmaydi.
- **Yakunlash**dan keyingi ikon ayni jadvalning **barcha sahifalarini**, amaldagi qidiruv va sanaga mos oladi: biriktirilmagan jadvalda kod bo‘sh, guruh jadvalida guruh kodi yozilgan.
- ALL faylida mavjud biriktirish kodlari saqlanadi; biriktirilmaganlar bo‘sh. Faqat `guruh_kodi`ni to‘ldirish yetarli. Boshqa guruhdagi o‘quvchini avtomatik ko‘chirishga yo‘l qo‘yilmaydi; sababli **Ko‘chirish**dan foydalaning.
- Har fayl importning o‘ziga mos `maktabcrm:groups:v2`, `Yoriqnoma/Malumotlar/Namuna` va aniq besh ustunda: `oquvchi_raqami,familiya,ism,otasining_ismi,guruh_kodi`. Sanalar importda guruhdan olinadi. Jadval ko‘k sarlavhali, A2 qotirilgan, matn katakli. Filtr/yashirish/formula qo‘shmang. Tarixiy sanadan eksport ayni sana tarkibini ko‘rsatadi; import bugungi biznes qoidalarini qayta tekshiradi.
- Eksport faqat direktorning himoyalangan `POST /api/groups/schemes/:id/export` so‘rovi orqali: sessiya, CSRF, maktab/sxema/guruh qamrovi va DTO serverda tekshiriladi. Sessiya/rol tranzaksiya qulflari ichida qayta tekshiriladi. `GROUP_EXPORT_PREPARED` audit yozilmaguncha fayl qaytmaydi. Audit faqat qamrov/sana/guruh va sonni saqlaydi, F.I.Sh./qidiruv matnini ko‘chirmaydi.
- Vasiy kontaktlari, telefon, tug‘ilgan sana, huquq va sirlar eksportga kirmaydi. Qaytgan kataklar explicit matn: `=`, `+`, `@`, URL va XML belgilar formula/hyperlinkka aylantirilmaydi. Fayl ommaviy papkaga yozilmaydi, `private, no-store` va `nosniff`; xatoda yoki javob tugagach bufer tozalanadi.
- Chegara: 5000 qator, Malumotlar XMLi 4 MiB, XLSX 5 MiB, 5 urinish/aktyor/15 daqiqa, bitta aktyor uchun 1 va servisda 2 parallel eksport. Limitdan oshsa aniq xato beriladi; ma’lumot qisqartirilmaydi.

Ushbu yangilanish yangi dependency yoki DB migratsiyasini talab qilmaydi. Avvalgi 006/007 migratsiyalari deploy qilingan bo‘lishi kerak.

### Yakuniy tekshiruv dalili

190 test / 8 fayl o‘tdi (avvalgi 180 va 10 yangi eksport/tur/o‘qituvchi sinovi). Begona maktab, boshqa sxema va o‘chirilgan guruh IDlari alohida qayta tekshirildi. TypeScript va to‘liq API/Next build o‘tdi; production dependency auditida 0 zaiflik topildi. Sun’iy ma’lumotli brauzer tekshiruvi daraja va sinf menyulari, 22+ sinfning ichki skrolsiz tanlovi, bo‘sh nom/kod va placeholder, darajada takror o‘qituvchi xabari, ikon/o‘chirish, 8/25 qator va sahifalash, ALL/GROUP/UNASSIGNED eksportlari, eksportdan import va qo‘lda biriktirishni qamradi. Sinf guruhida haqiqiy 15 o‘quvchiga 8+7 sig‘im va boshqa o‘qituvchi tanlovi saqlandi. 1440/390/320px da oddiy tarkib qatori 46px, umumiy sahifa gorizontal toshmaydi; mobil jadvalning o‘zi yon tomonga suriladi. DTO, brauzer storage/tashqi tarmoq va JS xatolari tekshirildi. Haqiqiy maktab fayllari fixture yoki Gitga qo‘shilmadi.


## Bo‘sh guruhlar va mobil boshqaruv — 2026-10-10

`202610100008_empty_group_delete` oldingi ma’lumotlarni qayta yozmaydi; faqat o‘chirish triggerining shartini yangilaydi. Pulldan so‘ng `npm run db:migrate` talab qilinadi. Bazani reset qilmang.

Har bir tarkib jadvali alohida chegarali kartada, guruh nomi uning sarlavhasida. Maqsad guruh ushbu jadvaldagi guruhga dastlab tanlanadi; biriktirilmaganlar jadvali bo‘sh tanlov bilan ochiladi. Ko‘chirish uchun boshqa maqsad tanlash kerak. Dastlab 8 qator va 25 talik sahifalash saqlanadi.

Guruhlar ro‘yxatida bugungi, tarkib sarlavhasida tanlangan sanadagi bandlik chiqadi: sig‘im, biriktirilganlar, bo‘sh o‘rinlar va progress. Hisob barcha sahifalarni qamraydi va F.I.Sh. qidiruvi bilan kamaymaydi. Faqat maktab/guruh qamrovidagi sonlar qaytariladi, kontaktlar qo‘shilmaydi.

Guruhlar yon menyusi barcha sahifalarda dastlab ochiq; qo‘lda yig‘ish mumkin. Mobil yon menyuda alohida yopish tugmasi bor. Navbar sticky bo‘lib, modal va yon menyu qatlamlari ostida qoladi.


Ushbu yangilanish tekshiruvi: 196 test / 8 fayl o‘tdi. Bo‘sh guruhni ko‘chirish/yakunlashdan keyin o‘chirish, tarix va kodni saqlash, audit xatosida rollback, band guruhga API/DB cheklovi, kelgusi o‘qituvchi davrini bekor qilish, parallel o‘chirish/biriktirish, avtomatik nom/kod va qidiruvdan mustaqil bandlik tekshirildi. Mavjud auth/rol/CSRF/begona ID/fayl/eksport sinovlari ham o‘tdi. TypeScript, to‘liq API/Next build va production dependency audit (0 zaiflik) muvaffaqiyatli. Sun’iy ma’lumotli Chromium tekshiruvi avtomatik sinf/daraja nomlari, tahrirni saqlash, band guruh ogohlantirishi, ko‘chirish/bo‘sh o‘chirish/tarix, o‘z jadvalidagi maqsad tanlovi, bandlik, alohida kartalar, 8 qator, mobil yopish/Escape, sticky navbar va barcha sahifalarda dastlab ochiq menyuni qamradi. 1440/390/320 px da tarkib qatori 46 px, sahifa gorizontal toshmaydi; DTOda kontaktlar, tashqi so‘rovlar yoki browser storage yo‘q. Production infratuzilmasi ushbu lokal tekshiruv bilan tasdiqlanmaydi.

## Sxema kartalari va qator orqali tanlash — 2026-10-11

- Sinf va daraja guruhlarida sxema selecti o‘rniga barcha yuklangan sxemalar kartalarda ko‘rinadi. Har kartada fan, manba sinflar, kod, davr va faol/arxiv holati bor. Tanlangan kartaning chegarasi, foni va belgisi ajraladi. Fan, sinf, nom yoki kod orqali qidirish lokal ishlaydi; qidiruvni tozalash barcha kartalarni qaytaradi.
- Kartani tanlash uning guruhlarini ochadi. Bo‘sh sxemada birinchi guruhni yaratish yo‘li ko‘rsatiladi; yangi yaratilgan sxema avtomatik tanlanadi. Shu kartani qayta bosish mavjud guruhlarni tozalab yubormaydi. Sxemalar orasida almashish avvalgi o‘quvchi tanlovini bekor qiladi.
- O‘quvchi qatorini bosish checkboxni bir marta almashtiradi va qator fonini belgilaydi. Checkboxning klaviatura orqali tanlovi saqlanadi. Qatordagi boshqaruv/linkni bosish yoki matnni nusxalash uchun belgilash o‘quvchi tanlovini almashtirmaydi. Arxivlangan sxema, yopiq o‘quv yili, tarixiy sana yoki yuklanayotgan tarkibda yozish yopiq qoladi.
- Kartalar 1440/900/390/320 px ekranlarda mos ravishda 4/2/2/1 ustunda tekshirildi. Sahifa va kartalar gorizontal toshmaydi. Kartalar oddiy klaviatura bilan ishlaydigan buttonlar, tanlangan holat `aria-pressed` orqali ham bildiriladi; harakatni kamaytirish sozlamasi qo‘llanadi.
- Yangi API, migratsiya yoki dependency qo‘shilmadi. Sessiya, rol, maktab qamrovi, CSRF, versiya va audit tekshiruvlari mavjud server yo‘llarida saqlanadi. Nomlar React matni sifatida chiqariladi; HTMLga o‘xshash sun’iy nom brauzerda bajarilmasligi tekshirildi. Kontaktlar yoki tug‘ilgan sana kartalarga/taqsimlash jadvaliga qo‘shilmadi.

Ushbu UI yangilanishida guruhlarga oid **52 ta test o‘tdi**; tanlangan test filtriga kirmagan 114 ta test ishga tushirilmadi. TypeScript va to‘liq API/Next build o‘tdi, production dependency auditida 0 zaiflik topildi. Sun’iy ma’lumotli Chromium tekshiruvi sinf/daraja kartalari, qidirish, yangi sxemani tanlash, bo‘sh/arxiv holati, qator/checkbox/klaviatura, nusxalash/boshqaruv istisnolari, tarixiy sana, 8/12 qator, haqiqiy auditli biriktirish, sxema almashishi hamda DOM/DTO/storage/tarmoq cheklovlarini qamradi. Haqiqiy o‘quvchi ma’lumotlari ishlatilmadi.

### CI test vaqti — 2026-10-11

PR #19 dagi GitHub tekshiruvida 5 000 qatorli guruh importining end-to-end testi umumiy 20 soniyalik Vitest limitidan oshgan; qolgan 195 ta test o‘tgan. Bu limit o‘nta sinf/guruh yaratish, 5 000 sun’iy o‘quvchini tayyorlash, XLSXni yaratish/tekshirish, tasdiqlash va yakuniy ro‘yxat tekshiruvining barchasini qamraydi. Faqat shu testga 60 soniya berildi; boshqa testlarning 20 soniyalik limiti, parser cheklovlari, serverning 10 soniyalik tranzaksiya limiti va tasdiqlashning `< 10000 ms` assertioni o‘zgarmadi. Test o‘tkazib yuborilmadi va retry qo‘shilmadi; ilova kodi o‘zgarmadi.

Lokal bosqich o‘lchovi: tayanch fixture 843 ms, sinf/guruhlar 521 ms, 5 000 yozuvni tayyorlash 1 937 ms, workbook/preview 1 606 ms, tasdiqlash 3 122 ms, sonlar/ro‘yxat tekshiruvi 219 ms. Bu lokal o‘lchov GitHub runneridagi tezlik kafolati emas. Diagnostik log faqat sun’iy test vaqtlarini ko‘rsatdi va Gitga kiritilmadi.

Tuzatishdan so‘ng `npm test`: **196 ta test / 8 fayl o‘tdi**, test o‘tkazib yuborilmadi. API build shu buyruq tarkibida muvaffaqiyatli bajarildi. GitHubdagi buyruqqa mos `npm audit --audit-level=high` ham o‘tdi: barcha dependencylar bo‘yicha 0 zaiflik. GitHub Actions/PR holatini o‘qish bu muhitda `Forbidden` bilan cheklangan; lokal natija yangi CI natijasi deb ko‘rsatilmaydi.


## Ixcham kartalar, sxemani o‘chirish va alohida fan rejasi — 2026-10-11

Kelishilgan 1-variant: karta tepasida kitob ikoni yonida sinf chiplar, o‘ngda holat/tanlash belgisi; keyingi qatorda fan va kod, pastda davr va ochish strelkasi. Takroriy «Guruhlarni ko‘rish» footer qatori/chizig‘i olib tashlandi. Ko‘p sinf uchun dastlab ikkita chip va `+N` ko‘rsatiladi; to‘liq sinflar kartaning accessible nomi va tanlangan sxema ma’lumotida qoladi. Uzun fan/kod mobil ekranda o‘raladi. Butun karta button sifatida, klaviatura va `aria-pressed` bilan ishlaydi.

**Fan rejasi** Guruhlar menyusining uchinchi sahifasidir. Uch tartib izohlangan, tugma «Butun sinfga fan biriktirish» deb nomlangan. Sinf/fan/tartib filtrlari serverda, sahifalash bilan ishlaydi. Guruhli reja «O‘qituvchi guruhlarda belgilanadi» deb ko‘rsatiladi va «Guruhlarni ko‘rish» havolasi ayni sxemani tanlab ochadi. Faol/rejalashtirilgan/yakunlangan/bekor qilingan holatlar ajraladi. Yopilgan yil tahrirlanmaydi. Sxema yaratish hali ham guruhli fan rejalarini atomar yaratadi; mavjud rejalar yoki butun sinfga o‘qituvchi biriktirish qoidalari o‘zgarmadi.

Yangi sxemada fan/sinf tanlovi haqiqiy kod/nom inputlarini server taklifi bilan to‘ldiradi: `Matematika + 3A → MATE_3A / Matematika — 3A sinf guruhi`; `Rus tili + 7A, 9A → RUS_7A_9A / Rus tili — 7A, 9A daraja guruhlari`. Tanlov o‘zgarsa ikkalasi yangilanadi; saqlashdan oldin tahrirlash mumkin. Saqlangan sxemani tahrirlashda uning haqiqiy kodi/nomi saqlanadi. Ma’lum fan qisqartmalari barqaror; boshqa fan uchun nomdan xavfsiz qisqartma olinadi. Uzun ko‘p-sinf kodi 40 belgiga deterministik hash bilan qisqartiriladi, nom 100 belgidan oshmaydi. Band/arxivlangan/o‘chirilgan kodga ketma-ket qo‘shimcha taklif qilinadi. Taklif kodni band qilmaydi; parallel yaratish unique chekloviga bo‘ysunadi.

**Sxemani o‘chirish** tanlangan sxemaning tahrirlash tugmasi yonidagi ikon orqali. Sabab (5–300 belgi) va versiya majburiy. Hali guruh yaratilmagan yoki barcha guruhlari tugagan/arxivlangan/o‘chirilgan sxema o‘chiriladi. Amaldagi yoki kelgusi, bo‘sh bo‘lmagan o‘quvchi/o‘qituvchi biriktirishlari va tugamagan faol guruhlar o‘chirishni bloklaydi. Oyna faqat sonlarni ko‘rsatadi; server ularni tasdiqlashda qayta tekshiradi.

O‘chirishda faqat shu sxemaning tugamagan fan rejalari bugundan yakunlanadi, kelgusilari nol davrli bekor qilingan yozuvga aylanadi; oldin tugagan davr o‘zgarmaydi. Tugamagan import ishlari bekor qilinib shifrlangan preview tozalanadi. Sxema `deletedAt` bilan yashiriladi, kodi unique bo‘lib qoladi. Guruhlar, o‘quvchi/o‘qituvchi tarixlari fizik o‘chirilmaydi; direktorning mavjud guruh tarixi yo‘li saqlanadi. Ro‘yxat va eksport/import kabi ish yo‘llari o‘chirilgan sxemani qaytarmaydi. `GROUP_SCHEME_DELETED` auditida sabab, server sanasi, oldingi sxema qiymatlari, fan rejalarining oldingi/yangi tugash sanalari va bekor qilingan import soni yoziladi. Audit xatosida barcha o‘zgarishlar rollback bo‘ladi.

Yangi yo‘llar ham `@Director` sessiya/rol, maktab qamrovi, UUID/DTO va yozuvlarda CSRF/Origin himoyalariga ega. Yozish ichida aktyor/sessiya qayta tekshiriladi va maktab bo‘yicha seriallanadi. `202610110009_scheme_delete` bazada faol bog‘lanishli o‘chirish, o‘chirilgan sxemani qayta ochish va uning tarixini o‘zgartirishga qarshi triggerlar qo‘shadi. Mavjud satrlarni qayta yaratmaydi. Pulldan keyin `npm run db:migrate` talab qilinadi; bazani reset qilmang.

Tekshiruv: **206 test / 8 fayl o‘tdi**, skip yo‘q (196 mavjud va 10 yangi sxema/default/filter sinovi). Begona maktab IDlari, barcha noto‘g‘ri rollar, CSRF/Origin, ortiqcha maydon, sabab/versiya, yopiq yil, audit rollback, preview tozalash, parallel create/delete, DB guardlari, tarix/kod, defaultlarning tartibi/uzunligi va minimal DTO tekshirildi. 5 000 qatorli importning 10 soniyalik tasdiqlash talabi ham o‘tdi. TypeScript va to‘liq API/Next build muvaffaqiyatli; barcha dependencylar auditida 0 zaiflik. Sun’iy ma’lumotli Chromiumda avtomatik inputlar/fan-sinf almashtirish/tahrirni saqlash, karta joylashuvi, uchinchi menyu, filtr/havola/butun sinf rejasi yaratish, bo‘sh sxemani o‘chirish va band sxema ogohlantirishi tekshirildi. 1440/900/390/320 px da sahifa/kartalar toshmaydi; telefon jadvallari ichida gorizontal surish mavjud. Guruh DTOlarida kontakt/tug‘ilgan sana, brauzer storage yoki tashqi so‘rov aniqlanmadi. Haqiqiy maktab fayllari/ma’lumotlari ishlatilmadi. Production infratuzilmasi ushbu lokal tekshiruv bilan tasdiqlanmaydi.

## 2026-10-13 — sxemani qayta yaratish

Sinf/fan davri tekshiruvi endi boshlanishi va tugashi bir xil bo‘lgan bekor
qilingan rejani sanamaydi. Kod/nom taklifi oxirgi yakunlangan haqiqiy reja
bo‘yicha mos boshlanish sanasini ham qaytaradi. Forma qo‘lda tahrirlangan
sanani avtomatik taklif bilan almashtirmaydi. Oldingi tarixga to‘g‘ri keluvchi
sana va amaldagi boshqa reja hali rad etiladi. Tarixli sinf/daraja guruhlarini
yakunlab/o‘chirib, sxemani olib tashlab qayta yaratish salbiy/ijobiy sinovlari
qo‘shildi; o‘chirilgan yozuvlar qayta faollashtirilmaydi.
