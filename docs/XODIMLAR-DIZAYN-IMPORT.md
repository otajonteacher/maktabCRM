# Xodimlar: ro‘yxat, modal, import va eksport

2026-10-24 dagi maket va talablar. Sinflar, eski xodim kodlari, akkauntlar va biriktirishlar saqlanadi. Yangi dizayn `/dashboard/staff` sahifasida ishlaydi.

Ro‘yxat standart 25 tadan sahifalanadi; 25/50/75/100 tanlanadi. Markazda faqat “Oldingi / Keyingi” tugmalari bor. Hajm yoki filtr o‘zgarsa birinchi sahifaga qaytiladi. API ham faqat shu to‘rtta hajmni qabul qiladi. Qidiruv butun ro‘yxatdagi ism, familiya, ota ismi, telefon va kodni qamrab oladi. Ish turi va ish holati filtrlanadi. Uzoq ismlar o‘raladi; tor ekranlarda kartali ko‘rinish bor. Telefon faqat direktorga ochiq yangi directory DTOda qaytariladi; eski `/staff` ro‘yxati telefonlarni bermaydi.

Yangi xodim modalida ism, familiya va telefon majburiy. Ota ismi bo‘lmasa tegishli checkbox belgilanadi: bazada bo‘sh qiymat va mavjud emas belgisi, interfeys/eksportda “Mavjud emas” ishlatiladi. Boshlash sanasi Asia/Tashkent bo‘yicha bugungi sana; o‘zgartirish mumkin. Xodim turi: o‘qituvchi, MMIBDO‘, O‘IBDO‘, buxgalter, kassir, boshqa. Faqat o‘qituvchiga ko‘p tanlovli faol fanlar beriladi; tanlangan belgilarni X bilan olib tashlash mumkin.

Foydalanuvchi tasdiqlagan to‘rtta holat qo‘lda va importda bir xil: **faol, ta’tilda, sinovda, ishdan ketgan**. Ishdan ketgan holatida ketgan sana majburiy; boshlanishdan oldin yoki bugundan keyin bo‘lmaydi. Faol/ta’tilda/sinovda karta amaldagi ish munosabatini saqlaydi. Ishdan ketish bog‘langan akkauntni bloklab, sessiyalarini bekor qiladi; 2026-11-06 qoidasi bo‘yicha kartani tiklash faqat ish holati sababli qo‘yilgan blokni oladi, qo‘lda qo‘yilgan blok saqlanadi. Amaldagi fan/guruh/jadval rejalarini yakunlash qoidalari saqlanadi.

## Telefon, kod va moslik

Yangi interfeys va importda telefon majburiy, E.164 formatiga keltiriladi. Masalan `90 123 45 67`, `998901234567` va `+998 (90) 123-45-67` ayni `+998901234567` hisoblanadi. Bir maktabda yangi yoki o‘zgartirilgan telefon qaytarilmaydi; ishdan ketgan karta ham raqamni egallab turadi. Telefon kelgusidagi login/SMS oqimi uchun ma’lumot sifatida saqlanadi; ushbu o‘zgarish mavjud parol/MFAni almashtirmaydi, SMS orqali kirishni yoqmaydi.

Qo‘shish/tahrirlash modali baland va past ekranlarda markazda, tashqi bo‘shliq bilan ochiladi; uzun mazmun ichkarida skroll qilinadi. Yangi O‘zbekiston raqamida `+998` o‘chmaydigan alohida prefiks, kiritiladigan qism esa 9 ta raqam. To‘liq raqamni qo‘yish prefiksni ikki marta qo‘shmaydi; serverga to‘liq E.164 yuboriladi. Avval saqlangan boshqa davlat raqamlari tahrirda majburan `+998`ga o‘zgartirilmaydi.

Kod serverda `ustoz001`, `ustoz002` … shaklida, barcha ish turlari uchun yagona ketma-ketlikdan olinadi. Mijoz kod, sequence, schoolId, userId yoki rol yubora olmaydi. Parallel amallar maktab blokirovkasi va hisoblagich bilan ketadi; audit xatosi hisoblagichni ham qaytaradi. O‘chirilgan raqam qayta berilmaydi; eski `USTOZ...` raqamlari ham hisobga olinadi. Eski erkin kodlar qayta nomlanmaydi.

`202610240001_staff_directory` mavjud kontaktlarni o‘zgartirmaydi. Avvalgi bo‘sh yoki takror telefonli kartalar saqlanadi; ularning boshqa maydonlarini tahrirlash mumkin. Shu raqam bilan yana yangi karta yaratish yoki boshqa kartaga berish DB triggerida ham rad etiladi. Yangi unique phoneKey va case-insensitive kod indeksi, ish turi/holati metama’lumotlari hamda hisoblagich qo‘shiladi. Eski API/shablonlar moslik uchun qoladi; taqdim etilgan telefonlar ularda ham takrorlanmaydi. Legacy API bo‘sh kontaktni saqlash shartnomasini saqlaydi; yangi managed API va xodimlar shablonida majburiy maydonlar qat’iy tekshiriladi.

Xodim turi kirish roli emas: buxgalter/kassir yoki o‘qituvchi tanlash akkaunt, parol, moliyaviy yoki jurnal huquqini bermaydi. Kirish akkauntlari mavjud alohida modulda boshqariladi.

Eski kartaning erkin yozilgan lavozimi ism/telefon kabi boshqa ma’lumotlarni tahrirlashda saqlanadi. Xodim turi aniq o‘zgartirilganda lavozim yangi tur nomiga moslanadi.

## Import

“Excel’dan import” pastdagi import maydonini ochib, unga skroll qiladi. Faqat qat’iy tekshirilgan `.xlsx`, 5 MiB va **500 qatorgacha**. Maketdagi CSV import yozuvi oldingi xavfsizlik kelishuvi sabab qo‘llanmaydi; CSV faqat eksportda mavjud. Yangi shablon `xodimlar.xlsx`, `maktabcrm:staff:v1`; eski teachers v1 shabloni boshqa oqimga tegishli va yangi endpointda rad etiladi.

| Ustun | Qoida |
| --- | --- |
| Ism | Majburiy |
| Familiya | Majburiy |
| Otasining ismi | Ixtiyoriy; bo‘sh, “yo‘q”, “Mavjud emas” bo‘lsa mavjud emas |
| Telefon raqam | Majburiy; normallashtiriladi |
| Xodim turi | Majburiy; oltita tur |
| Ishni boshlash sanasi | Ixtiyoriy; bo‘sh bo‘lsa tekshirish kunidagi sana |
| Fan kodlari | Faol fan kodlari; vergul yoki nuqtali vergul; faqat o‘qituvchi uchun, 30 tagacha |
| Holati | Ixtiyoriy; standart faol; to‘rtta holat |
| Ketgan sanasi | Faqat ishdan ketgan holatida majburiy |

Sana matn sifatida `DD.MM.YYYY` yoki `YYYY-MM-DD`. Xodim kodi import ustuni emas. Namuna varag‘idagi uchta qator import qilinmaydi.

Yangi to‘g‘ri qator yashil, mavjud telefonli karta sariq, xato qizil. Fayldagi takror telefon xato. Faqat yangi to‘g‘ri qatorlar atomar import qilinadi; mavjud kartalar o‘zgarmaydi. Xatolar alohida Excelga olinadi. Tekshirish va tasdiqlashda telefon/fanlar qayta tekshiriladi; manbalar o‘zgarsa yangi preview talab qilinadi. Bo‘sh sananing tekshirish kunidagi standarti 30 daqiqalik preview davomida o‘zgarmaydi. Takroriy/parallel confirm dublikat yaratmaydi.

Preview AES-256-GCM bilan, alohida HKDF konteksti va ish IDsiga bog‘lab shifrlanadi. Har bir yo‘l direktor, maktab, aktyor va yaratuvchi sessiyani tekshiradi. 30 daqiqa TTL, bekor qilish/yakunlashda shaxsiy preview o‘chiriladi. Importlar umumiy parallel slot va urinish chegaralarini ishlatadi. ZIP/XML worker, formulalar/makroslar/tashqi resurslar taqiqi va resurs limitlari saqlangan. Audit faqat son va holatni oladi, telefon va to‘liq import qatorlarini olmaydi.

## Eksport va o‘chirish

Eksport dropdowni Excel/CSV, joriy filtr yoki barcha xodimlar, telefon/kodni qo‘shish tanloviga ega. Barcha sahifalar olinadi; 10000 yozuv va 16 MiB chegarasi oshsa kesilgan fayl berilmaydi, filtrni aniqlashtirish kerak. Excel kataklari explicit text; CSVda formula boshlangan qiymatlar zararsizlantirilib, UTF-8 BOM bilan beriladi. Fayl private xotirada tuziladi, public katalogga yozilmaydi; auditda son/format/qamrov bor. Akkaunt/sirlar eksport qilinmaydi.

Faqat ishlatilmagan karta kod, sabab va joriy versiya bilan o‘chiriladi. Uning boshlang‘ich faol fan belgilari ham shu tranzaksiyada olinadi. Yakunlangan fan biriktirish tarixi, sinf, reja, guruh, jadval, jurnal, imtihon, xabar yoki kirish akkaunti bo‘lsa o‘chirilmaydi. Bazadagi FK va tor `staff_delete_unused` funksiyasi himoya qiladi; runtimega umumiy profile/qualification DELETE berilmaydi. Audit xatosi karta va fanlarini qaytaradi.

## API

- GET `/api/staff/directory?page=1&limit=25&q=...&staffType=...&employmentStatus=...` — direktorga ro‘yxat; limit 25/50/75/100.
- POST `/api/staff/managed`, PATCH `/api/staff/:id/managed` — server kodi va versiyali tahrirlash.
- DELETE `/api/staff/:id` — `{version, confirmation, reason}`.
- POST `/api/staff/directory/export` — `{format:XLSX|CSV, scope:FILTERED|ALL, includeContact, q?, staffType?, employmentStatus?}`.
- `/api/imports/staff/template`, `/current`, POST `/`, GET `/:id?page=1&result=NEW|EXISTS|ERROR`, GET `/:id/errors`, POST `/:id/confirm`, POST `/:id/cancel`.

Barcha xususiy yo‘llarda direktor/sessiya/maktab tekshiruvi, yozish va eksportda Origin/CSRF bor. Managed yozuvlar, hisoblagich, qualification va audit bitta tranzaksiyada. Ruxsatsiz, boshqa maktab/sessiya IDsiga oid yoki ortiqcha maydonli so‘rovlar rad etiladi.

Dependency tekshiruvida `body-parser` 2.4.0, `multer` 2.5.0 va `fast-uri` 3.1.9 xavfsizlik tuzatishlari pin qilindi. NestJS Express adapteri rootda ham ayni 12.1.2 versiyada berilgan: npm workspace dependency daraxtida multipart parser override’i qo‘llanishini ta’minlaydi. Lockfile, toza `npm ci`, haqiqiy multipart so‘rovlari va dependency audit bilan tekshiriladi. Eski va yangi importlar template versiyasi bilan alohida saqlanadi; boshqa oqimdagi job IDsi rad etiladi.

## Tekshiruvlar

`tests/director.test.ts`dagi `managed staff directory, protected export and mixed staff import`, `tests/staff-xlsx.test.ts` va mavjud xodim/import/security to‘plamlari. Migratsiya sinovi eski takror telefonlar, kodlar va profil qiymatlarini oldingi/keyingi snapshot bilan solishtiradi. Yakuniy build, typecheck, to‘liq CI va brauzer natijalari PR tavsifida qayd etiladi.

2026-11-06: xodim XLSX shabloni v2 bo‘ldi; oxirida ixtiyoriy `Tug‘ilgan sana` ustuni qo‘shildi. [Hisoblar va tug‘ilgan kunlar](XODIMLAR-HISOBLAR-TABRIKLAR.md).
