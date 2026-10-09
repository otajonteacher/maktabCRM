# Xodim va o‘qituvchi kartalari — birinchi bosqich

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
- Kartani tiklash hisob kirishini avtomatik tiklamaydi. Akkauntlar alohida nazoratli modulda boshqariladi.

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

Yuklash 5 MiB, bitta API jarayonida foydalanuvchiga bitta faol tekshirish, jami ko‘pi bilan ikkita; navbat to‘lganda 429. 15 daqiqada 5 urinish. Slot, vakolat va skaner tayyorligi multipart bufferidan oldin tekshiriladi. Noto‘g‘ri kengaytma, ortiqcha multipart maydoni va ko‘p fayl rad etiladi. Fayl nomi yo‘l sifatida ishlatilmaydi. Karantin tasodifiy ishga tegishli, xususiy RAM bufferida; disk/public URLga yozilmaydi, skan/parserdan keyin buffer tozalanadi.

Yauzl 3.4.0, saxes 6.0.0, yazl 3.3.1 aniq versiya/lockfile bilan. ZIP haqiqiy hajm/CRC/header/yo‘l tekshiruvi: 50 MiB jami, 512 entry. Kerakli OOXML qismlarining ruxsat ro‘yxati; noma’lum qismlar, formula, DTD/entity, makros/OLE/ActiveX/external link, yashirin ma’lumot rad etiladi. Parser worker 5 soniya, 128 MiB eski avlod JS heap limiti, 24 XML chuqurligi, 200 000 element, 5 000 qator va 2 000 belgilik katak chegarasiga ega. ZIP bufferlari alohida 5/50 MiB limitlarda; bu OSning jami RSS hajmi aynan 128 MiB degan kafolat emas.

Faqat Malumotlar import qilinadi; Yoriqnoma/Namuna ham xavfli XML/formula bo‘yicha tekshiriladi. Preview qatorlari AES-256-GCM, alohida HKDF konteksti va ish IDsi bilan himoyalanadi. Fayl SHA-256, shablon versiyasi va normallashtirilgan qatorlar serverda bog‘langan; preview ayni aktyor, maktab va yaratuvchi sessiyaga tegishli. Muddat 30 daqiqa, muddati o‘tgan ishlar daqiqalik tozalash bilan o‘chiriladi; tasdiq/bekor qilishda shaxsiy preview darhol olib tashlanadi. LocalStorage, oddiy log, audit yoki public katalogga to‘liq fayl/qatorlar yozilmaydi.

Bitta qator xato bo‘lsa ham hech bir profil saqlanmaydi. Confirm fanlar va dublikatlarni joriy bazaga qarshi qayta tekshiradi. Parallel/takror confirm ayni natijani qaytaradi, yangi ish sifatida qayta upload dublikat raqamni rad etadi. Har import profili o‘zgartirib bo‘lmaydigan ichki import IDsi orqali audit ishiga bog‘langan; auditda son/holat bor, barcha shaxsiy qatorlar yo‘q.

## Tekshiruv dalili va cheklov

Avtomatik testlar alohida lokal maktabcrm_test bazasida: barcha rollar, autentifikatsiya/CSRF, ortiqcha maydon, versiya/dublikat, fan tarixi, akkauntni arxivlashda bekor qilish, audit rollback, maxfiy DTO va import egaligi/expiry/idempotentlik. XLSX parseri haqiqiy workerda zararli/buzilgan tuzilmalar va 5 000 qator chegarasi bilan sinaladi. API import tranzaksiya testlarida skaner adapteri sun’iy; bu jonli skaner bilan yakuniy import isboti emas. Lokal protokol testlari clean/FOUND/unknown/stale/unavailable javoblarini ajratadi.

Jonli ClamAV oddiy matnni clean, EICAR sinovini FOUND qaytardi. Ammo uning bazasi 2026-09-27 sanali bo‘lib, 2026-10-09 da 7 kunlik yangilik talabidan o‘tmadi. API importni 503 bilan xavfsiz rad etdi. `database.clamav.net` yangilanishi joriy muhitda 403 bilan rad etildi; tarmoq uchun qoralama saqlandi, lekin nashr etilmagan. Shuning uchun **yangilangan haqiqiy skaner bilan yakuniy import hozircha tasdiqlanmagan**. [Lokal ClamAV yo‘riqnomasi](LOKAL-CLAMAV.md) bo‘yicha bazani yangilagach, namuna/preview/confirm oqimini qayta sinash kerak. Himoyani o‘chirish talab qilinmaydi.

Bu lokal ishlab chiqish moduli. Haqiqiy Windows/Docker Desktop, production HTTPS/proxy limitlari, kalit aylantirish, backup/tiklash va tashqi audit checkpointlari bu tekshiruv bilan tasdiqlanmaydi.


Yakuniy natija: API/web build va TypeScript, 7 fayldagi 69 ta test, dependency audit (0 ma’lum zaiflik), migratsiyani takror qo‘llash, HMAC zanjiri va Git/browser sirlar tekshiruvi. Brauzerda real lokal API bilan qo‘shish/tahrirlash/fan tanlash/arxivlash/tiklash, real dashboard sonlari va 5 audit qatori, shablon olish, PDFni frontendda rad etish, eskirgan ClamAV tufayli 503, HTMLga o‘xshash matnni bajarmaslik, 1440/390/320 px ko‘rinishlar tekshirildi. JavaScript xatosi, tashqi so‘rov va localStorage yozuvi yo‘q.

5 000 o‘qituvchi va 5 000 fan bog‘lanishi test bazasida atomar saqlandi; import auditida faqat son/holat qoldi. Bir xil kod bilan boshqa fan yaratilishi eski previewni yaroqsiz qiladi: normallashtirilgan maydon/fan IDlari hash bilan bog‘langan. Antivirussiz/yaroqsiz/eski baza, FOUND, noma’lum javob va 15 soniyalik haqiqiy socket timeout testlari saqlashga o‘tmagan.

Shablon matn formatidagi ustun/kataklarni beradi. Mustaqil openpyxl 3.1.5 reader bilan ochish va qayta saqlash sinovida apostrof, boshlang‘ich nol va +998 telefon saqlandi; qayta saqlangan OOXML parserda qabul qilindi. Bu Microsoft Excelning haqiqiy Windows ilovasi bilan bajarilgan tekshiruv emas.
