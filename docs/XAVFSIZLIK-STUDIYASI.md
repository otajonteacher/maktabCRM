# Xavfsizlik va Huquqlar studiyasi

Studiyaga direktor menyusidagi **Xavfsizlik va Huquqlar** orqali kiriladi. Ma’lumotlar ekran namunasidagi sonlardan olinmaydi: hisoblar, biriktirishlar, faol sessiyalar, HR holatlari va audit bazadan hisoblanadi.

## Sahifalar

- `/dashboard/users`: barcha hisoblar, xodimlar, ota-onalar, o‘quvchilar, bloklangan hisoblar va takliflar; profilning umumiy ma’lumoti, amaldagi huquqlari, kirish tarixi, qurilmalari va jurnali.
- `/dashboard/users/staff`: kadrlar va kirish hisoblari, takliflar, faol hisoblar, ta’til, ishdan ketganlar va yetim hisoblar. Mas’uliyat topshirish ro‘yxati amaldagi sinf, guruh, dars yuklamasi va kassa biriktirishlaridan tekshiriladi. Hisob yopilganda bloklanadi, o‘chirilmaydi.
- `/dashboard/users/permissions`: rollar, modul matritsasi, maxfiy maydonlar, vaqtinchalik tayinlashlar, tasdiq so‘rovlari va chorak tekshiruvi. Yangi rol avtomatik huquq olmaydi. Mavjud domen tekshiruvlari va sinf/guruh/farzand qamrovi saqlanadi.
- `/dashboard/users/sessions`: sessiyalar, eslab qolingan qurilmalar, kirish tarixi, shubhali faollik va siyosat. Shaharni aniqlash servisi ulanmagan bo‘lsa, shahar “Aniqlanmagan” deb ko‘rsatiladi.
- `/dashboard/audit`: barcha yozuvlar, kirish/xavfsizlik, ma’lumot o‘zgarishi, maxfiy ko‘rish, eksport, huquq o‘zgarishi va tizim hodisalari. Auditor xavfsizlik hodisalarini ko‘radi. Texnik administrator xavfsizlik va ruxsatli operatsion amallar tarixini qisqa ko‘rinishda oladi.

## Kirish va hisob hayot sikli

Telefon yoki login va parol ishlatiladi. SMS orqali kirish yopiq; eski so‘rash va tekshirish endpointlari ham 410 qaytaradi. Direktor, zavuch, buxgalter, kassir, texnik administrator va auditor uchun autentifikator majburiy. O‘qituvchi uchun alohida siyosat mavjud. Majburiy rollar qurilmani eslab qolish orqali autentifikatorni chetlab o‘tmaydi.

Standart sessiya: 90 daqiqa faoliyatsizlik, moliya uchun 15 daqiqa, 20 soat mutlaq muddat, ko‘pi bilan 2 sessiya. Siyosat faqat ushbu chegaralarni qisqartirishi mumkin. Fon yangilanishlari sessiyani faol tutmaydi. Ta’tilda faqat o‘z profiliga kirish yoki hisobni cheklash tanlanadi.

Ota-ona/o‘quvchi uchun xavfsizlik studiyasidagi taklif oqimida 24 soatlik, bir martalik, hisob versiyasiga bog‘langan shaxsiy havola beriladi. Token faqat xesh ko‘rinishida saqlanadi; URL fragmenti taklif sahifasida xotiraga olinib, manzil satridan tozalanadi. Foydalanuvchi o‘z parolini o‘rnatadi. Mavjud parol, autentifikator siri va tiklash kodlari ma’murga ko‘rsatilmaydi. Eski umumiy vaqtinchalik parol tarqatish yo‘llari yopiq. 2026-11-21 dagi foydalanuvchi tasdig‘i bo‘yicha xodimlar uchun direktor boshqaradigan [avtomatik login/parol va PDF kartalar](XODIM-LOGIN-PAROL-KARTALARI.md) alohida tor oqim sifatida ishlaydi.

2026-11-14 dagi foydalanuvchi talabiga ko‘ra, **Xodimlar → xodim → Kirish → Parolni tiklash** avvalgi `xxxx-xxxx` vaqtinchalik parol oqimidan foydalanadi. Faqat direktor joriy paroli, hali ishlatilmagan TOTP kodi va sabab bilan faol xodimning hisobini tiklaydi. Hisob versiyasi tekshiriladi, eski parol va sessiyalar bekor qilinadi; xodimning autentifikatori saqlanadi. Yangi vaqtinchalik parol faqat muvaffaqiyatli tiklash javobida va sahifa xotirasida ko‘rsatiladi; profil, ro‘yxat yoki jurnaldan qayta olinmaydi. Tabdan chiqish, qayta yuklash, yashirish yoki 10 daqiqa tugashi uni ekrandan olib tashlaydi.

Karta va SMS uchun shu yagona tiklash natijasi 10 daqiqaga shifrlanib saqlanadi, egasi va hisob versiyalariga bog‘lanadi. Alohida direktor endpointlari faqat shu turdagi natijani qabul qiladi; umumiy eski paket endpointlari ochilmaydi. Karta eksport qoidalariga bo‘ysunadi. SMS faqat sozlangan provayder, xodimning bazadagi amaldagi telefoni va budjet bilan ishlaydi; takroriy so‘rov qayta SMS yubormaydi. Xodim kirgach yangi shaxsiy parol o‘rnatishi shart. Zarur autentifikator kodi parol almashtirish formasida ham so‘raladi. 2026-11-21 dan yangi xodim hisoblari yuqoridagi avtomatik login/parol oqimidan foydalanadi; ota-ona/o‘quvchi taklifi o‘zgarmaydi.

Ota-onaning qarindoshligi, asosiy aloqa yoki shartnoma egasi belgisi kabinet huquqi emas. Farzand bog‘lanishini tahrirlashda maktab farzand shu vasiy bilan yashashini va kabinetga kirishiga ruxsatni alohida tasdiqlaydi, sabab yozadi. Avvalgi bog‘lanish tarixda qoladi va mavjud sessiyalar bekor qilinadi. Migratsiya mavjud kontaktlardan vasiylik/kabinet vakolatini taxmin qilmaydi. Tasdiqlanmagan eski bog‘lanishlar qayta ko‘rib chiqiladi.

## Texnik administrator

Direktor texnik administratorni tayinlaydi. Administrator ruxsat berilgan kundalik amallarni mustaqil bajaradi. Hisob yaratish, parolni tiklash, bloklash va sessiyalarni tugatish administratorning o‘z autentifikatori bilan tasdiqlanadi va auditga yoziladi. Direktor, o‘rinbosar, buxgalter, kassir va boshqa maxsus vakolati bor hisoblar himoyalangan.

Jurnal va zamena ko‘rish uchun ochiq. Dars jadvali va imtihon qoralamasini tayyorlash mumkin. Nashr, chorakni yopish, KPI yakuniy qarori va vasiyga bola kabinetini ochish direktor vakolatida. Direktor tasdiqlagan farzand bog‘lanishi bo‘lsa, administrator ota-ona hisobini boshqara oladi. Moliya API darajasida yopiq va aralash sahifalarning javoblari moliyaviy maydonlarni qaytarmaydi. Ushbu rol uchun `202611270001_technical_administrator` migratsiyasi talab qilinadi.

## Tasdiq va maxfiylik

Xavfli amallar qisqa muddatli qayta tasdiqni talab qiladi. Tasdiq foydalanuvchi, sessiya, hisob versiyasi va so‘rov mazmuniga bog‘langan. Urinishlar cheklangan; TOTP qayta ishlatilmaydi. Importdagi ketma-ket kichik paketlar aynan bitta tekshirilgan importga bog‘langan tasdiqdan foydalanadi. Moliya ma’lumotlarini o‘qish uchun qayta tasdiq 30 daqiqa amal qiladi.

Moliya/eksport huquqi oshishi, 500 qatordan ortiq yoki hajmi oldindan aniqlanmagan eksport va audit eksportida direktor hamda ikkinchi tasdiqlovchi — zavuch ishtirok etadi. So‘rovchi o‘z so‘rovini tasdiqlamaydi. Tasdiqlangan eksport bir marta olinadi; audit eksporti so‘rov yaratilgan ketma-ketlik chegarasiga bog‘lanadi. Tasdiqlashning o‘zi jurnalga yangi yozuv qo‘shib, eksport tarkibini buzmaydi.

Ota-ona telefoni odatda niqobli. Faqat amaldagi zavuch sabab va qayta tasdiq bilan 10 daqiqaga niqobsiz ko‘rishi mumkin. Xom telefon auditga yozilmaydi. Eksportlar sabab, amaldagi ruxsat va fayl suv belgisi bilan beriladi. Direktor hamda O‘IBDO‘/MMIBDO‘ uchun kunlik eksport soni cheklanmagan; boshqa rollarda 5 ta kunlik limit saqlanadi. Xabar SMSlarida baho va qarz summasi o‘rniga kabinetga kirish taklifi yuboriladi.

## XLSX importi

Hisob importi kadr yozuvini yaratmaydi. Direktor rasmiy shablondagi **Xodim kodi, F.I.O., Telefon, Lavozim** ustunlarini yuklaydi. Fayldan rol, parol, huquq yoki vasiylik kirishi berilmaydi. Telefon, ism va lavozim mavjud kadr yozuviga mos kelishi kerak. 2 MiB va 200 qator chegarasi, mavjud qat’iy ZIP/OOXML parseri, cheklangan worker, formula/makros/tashqi bog‘lanish taqiqi qo‘llanadi. Asl XLSX saqlanmaydi.

Tekshirilgan reja shifrlanib, egasi va hisob versiyasiga bog‘lanadi; 30 daqiqada tugaydi. Tasdiqlashda kadr ma’lumoti qayta tekshiriladi. Kichik paketlar tranzaksiyada va versiya nazorati bilan saqlanadi; qayta so‘rov dublikat hisob bermaydi. Xodim hisoblari importi natijasi faqat uni bajargan direktorning o‘sha sessiyasiga bog‘langan login/parol kartalari PDFidir.

## Audit, monitoring va chiqarish

Yangi metadata eski audit xesh mazmunini o‘zgartirmaydi. Audit yozuvlari, metadata va kunlik nazorat nuqtalari tahrirlanmaydi/o‘chirilmaydi. Metadata kamida 10 yillik saqlash chegarasini qayd etadi; ilovada auditni o‘chirish yo‘li yo‘q. Kunlik worker zanjir va HMAClarni tekshirib, imzolangan nazorat nuqtasini saqlaydi. Tekshiruv bajarilmaguncha UI muvaffaqiyat belgisi ko‘rsatmaydi. Zaxira nusxa holati haqidagi taxminiy ko‘rsatkich yo‘q.

Muvaffaqiyatsiz kirishlar va ko‘p maxfiy karta ochilishi haqiqiy auditdan aniqlanadi. 90 kunlik huquq ishlatilishi kuzatuvi yetarli bo‘lmasa, huquq “ishlatilmagan” deb belgilanmaydi. Xavfsizlik rejimi boshqa sessiyalarni tugatadi, moliya va eksportni yopadi; yoqish/o‘chirish direktor tasdig‘i va audit talab qiladi.

`202611090001_security_studio` migratsiyasi yangi jadvallar, maktab qamrovi, FK/RLS, atomar audit talablari, sessiya siyosati va ota-ona kabinet tasdig‘ini kiritadi. Production bazasiga avtomatik qo‘llanmaydi. Chiqarishdan oldin sinov natijalari, migratsiya va qayta tiklash rejasi, kalitlar va zaxira nusxalari alohida tekshiriladi. Cheklanmagan infratuzilma administratori oldida mutlaq o‘zgarmaslik va’da qilinmaydi.

## Tekshiruvlarni ishga tushirish

`npm run build` va `npm run typecheck` API hamda web qismini tekshiradi. `npm test` barcha funksional/xavfsizlik sinovlari va to‘rtta alohida hajm sinovini ketma-ket bajaradi; yakunda har bir topilgan test aynan bir marta muvaffaqiyatli o‘tganini tekshiradi. `TEST_DATABASE_URL` va `TEST_MIGRATION_DATABASE_URL` bir xil ajratilgan mahalliy `maktabcrm_test` bazasiga, mos ravishda cheklangan ilova va migratsiya rollariga tegishli bo‘lishi kerak. Sinovlar sxemani qayta yaratadi; maktab bazasi manzili bilan ishga tushirilmaydi.

`tests/security-studio.test.ts` haqiqiy HTTP, parol/TOTP, sessiya, CSRF va cheklangan DB rollari bilan yangi xavfsizlik oqimlarini tekshiradi. Eski domen sinovlaridagi yaqinda tasdiqlangan sessiya yordamchisi production himoyalarini o‘zgartirmaydi. Brauzer tekshiruvlari faqat alohida sun’iy namuna bazasida bajariladi.

### Sessiyani yopishdagi vaqtinchalik rejalar — 2026-11-10

`202611100001_session_preview_cleanup` migratsiyasi eski sessiyaga bog‘langan `LevelGroupPreview` uchun `ON DELETE CASCADE` o‘rnatadi. Sessiyalar limiti, chiqish yoki hisobni bloklash vaqtinchalik reja tufayli xatoga tushmaydi. Faqat sessiyaga tegishli vaqtinchalik reja olib tashlanadi; yaratilgan guruhlar va o‘zgarmas audit yozuvlari saqlanadi. Autentifikator tekshiruvi, kodni qayta ishlatish taqiqi va ikki sessiya chegarasi o‘zgarmaydi.
