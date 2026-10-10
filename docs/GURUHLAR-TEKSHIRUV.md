# Guruhlar va fan rejasi — 2026-10-10

Direktorning **Guruhlar** menyusi ishga tushdi. Fan, sinf va o‘qituvchi avval mavjud bo‘lishi kerak. Profil yaratish yoki guruhga biriktirish akkaunt, moliyaviy vakolat yoki vasiylik huquqi bermaydi.

## Ishlash tartibi

1. O‘quv yilini tanlang. Faol yoki qoralama yil tahrirlanadi; yopilgan yil tarixi ko‘riladi.
2. **Fan rejasi**da butun sinf uchun fan, o‘qituvchi va davrni belgilang. **Guruh sxemalari**da sinf ichidagi guruh uchun bitta sinf, daraja guruhi uchun bir yoki bir nechta sinfni tanlang. Masalan, 7-A, 8-A va 9-A bir ingliz tili sxemasiga kiradi. Sxema yaratish tanlangan sinflarning fan rejalarini birga saqlaydi.
3. Sxemada kod, nom, ixtiyoriy daraja, sig‘im (1–500), o‘qituvchi va davr bilan guruh yarating. O‘qituvchi faol va shu fanga biriktirilgan bo‘lishi, ish davri guruhni qamrashi kerak.
4. O‘quvchilarni taqsimlash ro‘yxatida 25 tadan ko‘rsatiladi. Sahifadagi bir yoki bir nechta o‘quvchini tanlab, maqsad guruhga **Biriktirish**ni tasdiqlang. Sabab majburiy. **Ko‘chirish** uchun tanlanganlar bitta boshlang‘ich guruhdan bo‘lsin. **Yakunlash** ularning a’zoligini bugundan tugatadi.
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

`202610100004_groups`, `202610100005_group_sources`, `202610100006_group_limits` va `202610100007_group_cancelled_teachers` migratsiyalari yangi jadvallar va himoyalarni qo‘shadi; mavjud o‘quvchilar, vasiylar yoki ichki raqamlarni qayta yaratmaydi. `.env`/maxfiy kalitlarni almashtirmang va bazani reset qilmang. Paketlar o‘zgarmagan, ushbu yangilanishning o‘zi uchun qayta `npm install` talab qilinmaydi. Menyuda **Guruhlar** ochiladi; haqiqiy ma’lumotlar avtomatik taqsimlanmaydi.


## Sinf ichidagi guruhlar bo‘yicha tuzatishlar

- Bir fan/sinf sxemasining ustma-ust davrli faol guruhlariga bir o‘qituvchini takror biriktirish create va teacher-change amallarida rad etiladi. Boshqa sinfga yoki daraja guruhiga biriktirish mumkin. Alohida davrlar to‘qnashuv emas.
- Jami faol guruh sig‘imi sinfning **haqiqiy faol o‘quvchilari soni** bilan cheklanadi; sinfning xona sig‘imi hisoblanmaydi. Hisoblash sanasi guruh davriga keltirilgan bugungi sana (kelgusi guruh uchun boshlanish, tugagan guruh uchun oxirgi kun). Guruh davri ichidagi boshqa guruhlar sig‘imining eng yuqori yig‘indisi olinadi. 24 o‘quvchi uchun 12+12 yoki 6+6+6+6 mumkin. Uchinchiga joy qolmasa rad etiladi. Yangi shakl qolgan sig‘imni avtomatik yozadi; admin uni kichikroq belgilashi mumkin. Bu faqat sinf ichidagi rejimga tegishli.
- O‘quvchi ketishi yoki sinf almashishi avvalgi guruhlar/sig‘im tarixini buzmaydi. Avval ortiqcha yaratilgan guruhlar migratsiyada saqlanadi; keyingi yangi, sig‘imi oshirilgan yoki qayta faollashtirilgan guruh tekshiriladi. Eski guruh nomini tahrirlash, sig‘imini tarixiy a’zolikdan past bo‘lmagan miqdorga kamaytirish va arxivlash mumkin.
- `O‘chirish` faqat o‘quvchi biriktirish tarixi yo‘q guruh uchun: sabab va versiya talab qilinadi, o‘qituvchi davrlari bekor qilinadi, guruh `deletedAt` bilan yashiriladi va sig‘imi bo‘shaydi. Guruh va o‘qituvchi davrlarining oldingi qiymatlari ham auditga yoziladi. Fizik DELETE yo‘q; kod qayta ishlatilmaydi, direktor audit va o‘qituvchi tarixini saqlab qoladi. Ishlatilgan guruh uchun a’zolikni yakunlash va arxivlash kerak.
- Guruh amallari nomlar o‘rniga oralig‘i ochiq ikonlar bilan: tahrirlash, o‘qituvchi, tarix, o‘chirish. Har birining tooltip va accessibility nomi bor.
- Biriktirilmaganlar birinchi jadvalda; har guruh tarkibi pastda alohida nomlangan jadvalda. Har biri mustaqil server sahifalashi (25 ta), qidiruv/sana filtri va tanlash/ko‘chirish/yakunlash amallariga ega. Global sahifani brauzerda bo‘lish ishlatilmaydi. Biriktirilmaganlar qolmasa jadval sarlavhagacha qisqaradi.
- Excel v2 besh ustunli. Ism tekshiruvi NFC, bo‘shliq, harf registri va o‘zbek apostrofi ko‘rinishlarini moslashtiradi; noto‘g‘ri shaxsga biriktirish rad etiladi va xatoda bazadagi F.I.Sh. chiqarilmaydi. Sana va tugash guruhdan olinadi; qabul/guruh davri mos kelmasa avtomatik qisqartirilmaydi. Tekshirilgan preview nomlar bilan ham AES-GCM shifrlanadi; aynan aktor/sessiyaga tegishli. Eski v1 preview tasdiqlanmaydi.
- Cheklovlar server tranzaksiyasi va PostgreSQL triggerlarida bor. Maktab yozuvini qulflash parallel operatsiyalarni tartiblaydi. Audit yozilmasa guruh o‘chirish/biriktirish ham qaytadi. Yangi maxfiy endpointlar direktor sessiyasi, CSRF, DTO va maktab/obyekt qamroviga bo‘ysunadi.
