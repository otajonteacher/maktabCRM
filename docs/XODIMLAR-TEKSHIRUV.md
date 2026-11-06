# Xodim va o‘qituvchi kartalari — birinchi bosqich

2026-10-24 dagi yangi dizayn, managed kartalar, telefon/kod yaxlitligi va xodim import/eksporti: [Xodimlar dizayni va importi](XODIMLAR-DIZAYN-IMPORT.md). Quyida eski API va shablonning saqlangan moslik shartnomasi keltirilgan.

2026-10-09. Asos: TZ 7.3/26.3, tasdiqlangan xavfsizlik siyosati va Excel import shartnomasi.

## Ishlaydigan qism

Direktorning **Xodimlar** sahifasi: ichki raqam, F.I.Sh., xalqaro telefon, xodim turi, lavozim, ish boshlash sanasi, o‘qitadigan fanlar. Faol/arxiv va tur bo‘yicha filtr, qidirish, 25 kartalik sahifalar. Bosh sahifada faol xodim/o‘qituvchilar soni haqiqiy bazadan olinadi.

Karta login akkaunti emas. Profil yaratish, shu jumladan Excel orqali yaratish, User, login/parol yoki sinf/guruh vakolati yaratmaydi. Maosh, pasport va bank ma’lumotlari bu bosqichga kirmaydi. Haftalik yuklama, vaqt mavjudligi va sinf rahbarligi dars/jadval biriktirishlari bosqichida ulanadi.

- Ichki raqam 1–40: `A–Z`, `0–9`, `_`, `-`; maktabda yagona, boshlang‘ich nollar saqlanadi.
- Familiya/ism 1–100, ota ismi 0–100, lavozim 1–100 belgi.
- Telefon bo‘sh yoki `+` va 8–15 raqam; masalan `+998901234567`.
- Sana haqiqiy `YYYY-MM-DD`, 2000–2099. Faol kartada tugash sanasi bo‘lmaydi.
- Fan faqat o‘qituvchiga, ko‘pi bilan 30 ta, takrorsiz. Yangi biriktirish mavjud faol fanlardan tanlanadi. Oldindan biriktirilgan arxiv fani kartani boshqa maydon bo‘yicha tahrirlashda saqlanishi mumkin; qayta yangi biriktirilmaydi.
- Fan olib tashlansa, eski bog‘lanish yakunlanadi, o‘chirilmaydi. Tarixda ishlatilgan fan ham `ON DELETE RESTRICT` orqali o‘chirishdan himoyalangan.
- Arxivlash uchun sabab (5–300 belgi) va tugash sanasi kerak; boshlanishdan oldingi sana rad etiladi. Profil/fan tarixi saqlanadi. Bog‘langan akkaunt mavjud bo‘lsa, DB trigger uning kirishini bloklab, sessiya/challenge’larini bekor qiladi. Hozir akkaunt bog‘lash interfeysi hali yo‘q.
- 2026-11-06 yangilanishida ishga qaytish faqat ish holati sababli qo‘yilgan blokni oladi; qo‘lda qo‘yilgan blok saqlanadi. [Yangi qoidalar](XODIMLAR-HISOBLAR-TABRIKLAR.md).

## API va saqlash

| Yo‘l | Amal |
|---|---|
| GET `/api/staff` | Qidirish/filtr/sahifalar; telefon ro‘yxatda qaytmaydi |
| GET `/api/staff/summary` | Faol o‘qituvchi, boshqa xodim va arxiv soni |
| GET `/api/staff/:id` | Ruxsatli karta va joriy fanlar |
| POST `/api/staff` | Karta yaratish |
| PATCH `/api/staff/:id` | To‘liq biznes maydonlar va joriy `version` bilan tahrirlash |
| POST `/api/staff/:id/archive` | `version`, `reason`, `endDate` |
| POST `/api/staff/:id/restore` | `version`, `reason` |

Barcha yo‘llar faqat faol direktor sessiyasiga ochiq. O‘zgarishda Origin/CSRF, tranzaksiya ichida qayta vakolat tekshirish, maktab doirasi, versiya va noyob kalitlar bor. Mijozning `schoolId`, `userId`, `role`, `actorId`, maosh va boshqa ortiqcha maydonlari rad etiladi.

Profil va audit atomar. Audit F.I.Sh./lavozim/sana/fan IDlari va zarur holat o‘zgarishini saqlaydi; telefon raqami auditga ko‘chirilmaydi, o‘zgargani alohida belgi bilan qayd etiladi. Akkaunt/sir maydonlari javobga chiqmaydi. Runtime DB akkaunti profil/fan tarixini DELETE/TRUNCATE, egasi yoki akkaunt bog‘lanishini UPDATE qila olmaydi.

## O‘qituvchi importi

Yakuniy shablon — ilovadagi **Excel namunasini olish**, `oqituvchilar-v1.xlsx`. Eski `docs/namunalar/*-v0.1.xlsx` qoralamalari import uchun mos emas. Qatorlar matn kataklarida; raqamli/sana tipidagi kataklar yashirin o‘zgartirish o‘rniga rad etiladi. Excelda ustun formatini **Text / Текст** qilib, sanani YYYY-MM-DD matni bilan yozing.

`GET /api/imports/teachers/template`, `POST /api/imports/teachers`, `GET /api/imports/teachers/current`, `GET /api/imports/teachers/:id?page=1`, `POST .../:id/confirm`, `POST .../:id/cancel` — barchasi direktor uchun. Confirm/cancel tanasi faqat `{ "version": 1 }`; browser qator yoki rol yubora olmaydi.

Yuklash 5 MiB, bitta API jarayonida foydalanuvchiga bitta faol tekshirish, jami ko‘pi bilan ikkita; navbat to‘lganda 429. 15 daqiqada 5 urinish. Slot va vakolat multipart bufferidan oldin tekshiriladi. Noto‘g‘ri kengaytma, ortiqcha multipart maydoni va ko‘p fayl rad etiladi. Fayl nomi yo‘l sifatida ishlatilmaydi. Karantin tasodifiy ishga tegishli, xususiy RAM bufferida; disk/public URLga yozilmaydi, parserdan keyin buffer tozalanadi.

Yauzl 3.4.0, saxes 6.0.0, yazl 3.3.1 aniq versiya/lockfile bilan. ZIP haqiqiy hajm/CRC/header/yo‘l tekshiruvi: 50 MiB jami, 512 entry. Kerakli OOXML qismlarining ruxsat ro‘yxati; noma’lum qismlar, formula, DTD/entity, makros/OLE/ActiveX/external link, yashirin ma’lumot rad etiladi. Parser worker 5 soniya, 128 MiB eski avlod JS heap limiti, 24 XML chuqurligi, 200 000 element, 5 000 qator va 2 000 belgilik katak chegarasiga ega. ZIP bufferlari alohida 5/50 MiB limitlarda; bu OSning jami RSS hajmi aynan 128 MiB degan kafolat emas.

Faqat Malumotlar import qilinadi; Yoriqnoma/Namuna ham xavfli XML/formula bo‘yicha tekshiriladi. Preview qatorlari AES-256-GCM, alohida HKDF konteksti va ish IDsi bilan himoyalanadi. Fayl SHA-256, shablon versiyasi va normallashtirilgan qatorlar serverda bog‘langan; preview ayni aktyor, maktab va yaratuvchi sessiyaga tegishli. Muddat 30 daqiqa, muddati o‘tgan ishlar daqiqalik tozalash bilan o‘chiriladi; tasdiq/bekor qilishda shaxsiy preview darhol olib tashlanadi. LocalStorage, oddiy log, audit yoki public katalogga to‘liq fayl/qatorlar yozilmaydi.

Bitta qator xato bo‘lsa ham hech bir profil saqlanmaydi. Confirm fanlar va dublikatlarni joriy bazaga qarshi qayta tekshiradi. Parallel/takror confirm ayni natijani qaytaradi, yangi ish sifatida qayta upload dublikat raqamni rad etadi. Har import profili o‘zgartirib bo‘lmaydigan ichki import IDsi orqali audit ishiga bog‘langan; auditda son/holat bor, barcha shaxsiy qatorlar yo‘q.

## Antivirusga bog‘liq bo‘lmagan ma’lumot ajratish

2026-10-09: foydalanuvchi ClamAV uzilishi/eskirgan bazasi sabab import to‘xtashini bartaraf etishni so‘radi. O‘qituvchi importidan scanner adapteri va antivirus xizmati bog‘liqligi olib tashlandi. Hech qanday SKIP_SCAN yoki tekshiruvsiz qabul qilish rejimi qo‘shilmadi. Qat’iy ZIP/XML worker barcha yuklashlarda majburiy. Asl fayl private RAMda bo‘lib, tekshiruvdan keyin tozalanadi; faqat tekshirilgan matn qiymatlari shifrlangan previewga o‘tadi.

ZIP konteynerning yakuniy yozuvi va markaziy katalog chegarasi ham tekshiriladi; trailing payload, ZIP64/multi-disk va qo‘llab-quvvatlanmagan qismlar rad etiladi. Noma’lum paket qismi ochilishidan oldin rad etiladi. Makros, formula, tashqi relationship, DTD/entity, arxiv yo‘li va hajm/vaqt limitlari saqlanadi.

Bu antivirus imzo tekshiruvi emas: zararsiz matn bilan yozilgan ixtiyoriy so‘zlarga malware klassifikatsiyasi berilmaydi. Original XLSXni saqlash yoki qayta tarqatish qo‘shilsa, fayl threat modeli qayta ko‘rib chiqilishi kerak. Worker OS konteyner sandboxi emas; parserdagi yangi zaifliklar va platforma xavflari uchun dependency yangilanishlari, server ruxsatlari va monitoring zarur. Mutlaq xavfsizlik yoki uzluksiz ishlash kafolatlanmaydi.

## Tekshiruv dalili va cheklov

Barcha import API tranzaksiya testlari haqiqiy XLSX worker bilan, alohida lokal maktabcrm_test bazasida bajariladi; antivirus mocki yoki xizmati kerak emas. Faqat parallel limit testida real parserning boshlanishi vaqtincha ushlab turiladi, keyin real tekshiruv bajariladi. Auth/CSRF, barcha noto‘g‘ri rollar, preview sessiyasi/muddati, encrypted qiymatlar, o‘zgargan fan IDsi, dublikat/parallel confirm va audit rollback tekshiriladi. Zararli makros/tashqi havola/DTD paketlari bevosita HTTP orqali yuboriladi; saqlashga o‘tmaydi. Yuklangan buffer muvaffaqiyat va xatoda nol bilan tozalanishi tekshiriladi.

5 000 o‘qituvchi va 5 000 fan bog‘lanishi chegarasi saqlanadi. Audit faqat son/holatni oladi; to‘liq fayl yoki ro‘yxat yozilmaydi. Shablon barcha kataklarni matn qiladi; boshlang‘ich nollar va +998 telefon saqlanadi. Mustaqil spreadsheet reader bilan qayta saqlangan fayl ham sinov uchun ishlatiladi. Haqiqiy foydalanuvchi fayli o‘rniga sun’iy ma’lumotlar olinadi.

Bu lokal ishlab chiqish moduli. Microsoft Excelning haqiqiy Windows ilovasi, production HTTPS/proxy limitlari, kalit aylantirish va backup/tiklash shu tekshiruv bilan tasdiqlanmaydi. Amaldagi oqim: [Excel import yo‘riqnomasi](EXCEL-IMPORT-FOYDALANISH.md).

2026-10-09 yakuniy dalil: 6 fayldagi 67 test o‘tdi (eski ClamAV adapterining 4 testi olib tashlanib, haqiqiy HTTP orqali zararli paket/buffer tozalashning 2 testi qo‘shildi). API/web build, TypeScript va npm audit: 0 ma’lum zaiflik. Haqiqiy brauzer oqimida ClamAV ishlamagan holda serverdan olingan shablon openpyxl 3.1.5 bilan to‘ldirilib, qayta saqlandi; 28 sun’iy profil preview/pagination/confirm orqali kiritildi, sahifa qayta ochilganda natija tiklandi. Jami sonlar, boshlang‘ich nolli ichki raqam/fan kodi, telefon va formula faylining rad etilishi tekshirildi. 1440/390/320 px ko‘rinishlarda sahifa tashqarisiga gorizontal chiqish, JavaScript xatosi, tashqi so‘rov yoki localStorage yozuvi yo‘q. Microsoft Excel/Windows orqali foydalanuvchining haqiqiy fayli ushbu sinovda ishlatilmagan.

### Microsoft Excel saqlash metama’lumotlari bilan moslik

Keyingi import xatosining ikki sababi aniqlandi: Excelning odatiy saqlash metama’lumotlari oldingi parserda rad etilgan; yuborilgan faylda esa ro‘yxat Malumotlar o‘rniga Namuna varag‘iga yozilgan. Workbook yo‘li/reviziya yozuvi va styles/theme standartlari faqat aniq tuzilma, namespace, GUID va atributlar ro‘yxati bilan qabul qilinib, import qiymatlari olinmasdan oldin olib tashlanadi. Formula, makros, tashqi relationship, noma’lum yoki yashirilgan obyekt, hajm va worker limitlari saqlanadi. Malumotlar bo‘sh bo‘lsa, xabar shu varaqning 2-satrini to‘ldirishni aniq tushuntiradi; Namuna avtomatik import qilinmaydi. Yangi shablon Malumotlar varag‘ida ochiladi.

Qo‘shimcha 5 test bilan jami **7 fayldagi 72 test o‘tdi**. Sun’iy Office metama’lumotli XLSX haqiqiy worker va HTTP upload/confirm orqali saqlandi; bo‘sh Malumotlar biznes yozuvi yoki import ishi yaratmaydi. Noma’lum GUID/namespace, qo‘shimcha atribut/bola, muqobil XML shoxi, yashirilgan formula/OLE va worksheetga ko‘chirilgan metama’lumotlar rad etildi. API build va API/web TypeScript tekshiruvi o‘tdi; yangi paket yoki DB migratsiyasi yo‘q.

Foydalanuvchi yuborgan XLSX faqat o‘qish diagnostikasida tekshirildi: asl Malumotlar varag‘i 0 qator; Namuna qatorlari vaqtincha xotirada Malumotlarga qo‘yilganda parser 23 qatorni o‘qidi. Asl fayl o‘zgartirilmadi; shaxsiy qiymatlar log, Git/test fixture yoki bazaga yozilmadi. Bu foydalanuvchining lokal fanlari/dublikatlari tekshirildi yoki 23 profil bazaga import qilindi degani emas. Yangi shablonning faol varag‘i mustaqil openpyxl reader bilan tekshirildi. Ushbu moslik tuzatishi uchun yangi Windows Excel sessiyasi yoki production deploy sinovi bajarilmadi.
