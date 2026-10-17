# Hisobotlar: xavfsizlik va tekshiruv dalillari

## Arxitektura va ma’lumot oqimi

- `ReportsController`: `GET /api/reports/catalog`, `GET /api/reports/data`, `POST /api/reports/export`.
- Mavjud autentifikatsiya, CSRF, sessiya va `no-store` himoyalariga ulanadi. Yangi ochiq endpoint yo‘q.
- `ReportsService` mavjud `JournalService.read` tranzaksiyasi orqali foydalanuvchi, sessiya, `securityVersion`, faol rol/maktab va amal muddatini yana tekshiradi. User → Session → School qulflash tartibi saqlangan. Mavjud ruxsat jadvallari qayta ishlatiladi; yangi rol yoki migratsiya yo‘q.
- Moliyaviy, akademik yoki guruh manba yozuvlarini tahrirlamaydi. Eksportning zarur audit yozuvi tranzaksiya ichida saqlanadi. Fayl faqat tranzaksiya muvaffaqiyatli tugagach HTTP javobiga beriladi.
- `reports` endi `FinanceManager`ga ulanmaydi. Moliya kundalik ish ekrani o‘z joyida qolgan. Direktor va boshqa rollar uchun hisobot navigatsiyasi alohida.

## Qo‘shilgan himoyalar

1. **Standart rad etish.** Ota-ona/o‘quvchi va ruxsatsiz yordamchi umumiy hisobot kabinetiga kirmaydi. Buxgalter faqat moliyaviy hisobot ko‘radi. O‘qituvchi o‘zining faol xodim profiliga ega bo‘lishi kerak.
2. **Obyekt qamrovi.** Katalogdagi sinf, guruh, fan va o‘qituvchi variantlari ham ruxsat bilan cheklanadi. Begona IDni to‘g‘ridan-to‘g‘ri yuborish katalog tekshiruvini va SQL qamrovini chetlab o‘tmaydi. Guruh o‘qituvchisi shu sinfdagi guruhga kirmagan boshqa o‘quvchilarni olmaydi.
3. **Maktab chegarasi.** Har bir manba so‘rovi actor aniqlagan `schoolId` bilan cheklanadi; JOINlar ham tegishli maktabni hisobga oladi. So‘rovdan `schoolId`/actor/rol qabul qilinmaydi. Kelajak filiallari uchun alohida baza qarori saqlangan, umumiy bazada tayyor multitenant xizmat deb da’vo qilinmaydi.
4. **Validatsiya va SQL.** UUID, qat’iy kalendar sanasi, bo‘lim, format va sahifa validatsiyasi; noma’lum maydonlar rad etiladi. Yil/chorak/variantlar o‘zaro mosligi tekshiriladi. Qiymatlar `Prisma.sql` parametrlaridir; `Prisma.raw` faqat koddagi ichki alias nomlari uchun ishlatiladi, HTTP qiymati emas.
5. **Maydonlar.** Hisobotlar shaxsiy izohlar, tug‘ilgan sana, telefon, login, parol/MFA, to‘lovchi hujjati yoki ichki moliyaviy so‘rov mazmunini bermaydi. O‘quvchi ismi va ichki raqam faqat ruxsatli batafsil jadvalga kiradi. Moliyaviy hisob Decimal/SQL numeric bilan, frontendda ham pul matni JS floatga o‘tkazilmasdan formatlanadi.
6. **Eksport.** POST + CSRF, qayta ruxsat tekshiruvi, moliya `canExport`, sobit fayl nomi, attachment, private/no-store va nosniff. Fayl diskka/static katalogga yozilmaydi va tashqi xizmatga yuborilmaydi. XLSX explicit text kataklaridan iborat; formula yoki hyperlink chiqarilmaydi. PDF faqat paketlangan litsenziyali font va glyph matnidan tuziladi.
7. **Chegaralar.** Sana 370 kungacha; katalog va hisoblash natijalari uchun qat’iy limitlar; jadvallarda 50 qator. Excel 5 000, PDF 1 000 qator, XML/PDF va umumiy fayl hajmi chegaralari. Limit oshganda yashirin kesib tashlash o‘rniga 413 va filtrni toraytirish xabari. Bitta API processida foydalanuvchiga bittadan, jami uchta parallel eksport. Bu taqsimlangan serverlararo limit deb ko‘rsatilmaydi. Mavjud tranzaksiya byudjeti saqlangan.
8. **Audit va xatolar.** `REPORT_EXPORTED`: actor, bo‘lim, format, davr, filtr IDlari va qatorlar soni. O‘quvchi ismlari, barcha natijalar yoki fayl mazmuni auditga nusxalanmaydi. Audit xatosi fayl berilishini to‘xtatadi. Oddiy xatoda SQL yoki stack chiqarilmaydi.
9. **Interfeys holati.** Natija query kaliti bilan bog‘langan; boshqa filtr natijasi yangi sarlavha ostida ishlatilmaydi. Katalog/natija so‘rovlari bekor qilinadi. Qo‘llanmagan filtrlar eksportni bloklaydi. Ko‘rsatkich, batafsil o‘tish va eksport ayni qo‘llangan filtrdan foydalanadi.

## Haqiqatan bajarilgan tekshiruvlar

`tests/reports.test.ts` — **18 ta haqiqiy HTTP/PostgreSQL sinovi**, soxta API emas:

- olti mustaqil direktor hisoboti;
- anonim, ota-ona, o‘quvchi va huquqsiz yordamchini rad etish;
- o‘qituvchining kataloglari, sinf/guruh a’zolari, hisoblagichlari va to‘g‘ridan-to‘g‘ri ID qamrovi;
- UNKNOWN davomatning maxrajga kirmasligi, bekor darslarni chiqarish, maxfiy izohlarni bermaslik;
- mavjud formula va minimal baho siyosati; bahosiz ro‘yxat, joriy/frozen/yillik farqi;
- noto‘g‘ri sana, SQLga o‘xshash ID, ortiqcha actor/school maydonlari va boshqa yil choragini rad etish;
- akademik/moliya yordamchi huquqlari mustaqilligi va eksport oldidan huquqni bekor qilish;
- 55 qatorlik filtrlangan eksportning ko‘rinib turgan 50 qator bilan cheklanmasligi; Unicode PDF, formula ko‘rinishidagi ismning explicit text bo‘lishi;
- CSRF, bekor qilingan sessiya, audit actor/count va ortiqcha ma’lumot yo‘qligi;
- ko‘p sinfli daraja guruhini bir marta sanash, to‘liq guruh bandligi va begona sinfdoshni bermaslik;
- aniq pul, boshlang‘ich qoldiqni tushum deb hisoblamaslik, to‘lov va keyingi bekor qilishdan oldingi kesim;
- haqiqiy ikkinchi sun’iy maktab IDlari bilan katalog/data/eksport chegarasi;
- audit inserti ataylab rad etilganda fayl qaytmasligi va xavfsiz 500 javobi;
- 5 003 o‘quvchilik sinov to‘plamida aniq son, 101-sahifadagi uch qator, 10 sekundlik so‘rov chegarasi va katta eksportni 413 bilan rad etish.

Barcha reset/migratsiya va sun’iy ikkinchi maktab tajribasi faqat **lokal `maktabcrm_test`**da. Yangi test fayli har ikkala URL protokoli, localhost hosti, test baza nomi, app/migrator roli va ikkala manzilning ayni baza/portini ilova importidan oldin tekshiradi. Asosiy maktab bazasiga ulanish yoki migratsiya bajarilmagan.

Umumiy `npm test`: **426 ta alohida test, 11 bosqich, yakunda skipped yo‘q**. Oldingi moliya, jurnal, import, 5 000 o‘qituvchi/o‘quvchi/guruh va 720 dars nusxalash tekshiruvlari ham o‘tgan. Vaqt byudjetlari oshirilmagan.

`npm run typecheck` o‘tgan. API build umumiy test ichida o‘tgan. Web production build `npm run build -w @maktabcrm/web -- --webpack` orqali o‘tgan. Sandbox ichidagi dastlabki build TypeScript child-process konfiguratsiyasida bloklangan; muhitning qo‘llab-quvvatlangan ruxsatli bajarish yo‘lida shu buyruq muvaffaqiyatli bo‘lgan. Bu ishda standart Turbopack build alohida tekshirilmadi.

Haqiqiy Chromium production interfeysida **1440 px va 390 px**: olti direktor sahifasi, filtrni qo‘llash, qo‘llanmagan filtrda eksportni bloklash, kartadan filtrlangan batafsil hisobotga o‘tish, haqiqiy CSRF bilan Excel/PDF yuklash, o‘qituvchi katalog/ro‘yxat/ID qamrovi, buxgalter va akademik yordamchi menyulari tekshirildi. Telefon sahifalarida gorizontal toshish yo‘q; menyu yopiladi, navbar qotib turadi. JavaScript runtime xatosi aniqlanmadi. Sun’iy test sessiyalari ishlatilgan; brauzerda qayta parol/TOTP login sinovi deb da’vo qilinmaydi. Autentifikatsiya regressiyasi umumiy testlarda tekshirilgan.

PDF `pdftotext` bilan mustaqil ochilib, o‘zbekcha sarlavha, 8A filtri, jadval matni va “Maktab hisoboti” footer tekshirildi. `npm audit --audit-level=high`: info/low/moderate/high/critical — **0**. Paket va lockfile o‘zgarmagan.

Yangi/o‘zgargan 18 fayl yo‘llari va credential/private-key naqshlari tekshirildi: maxfiy yo‘l yoki credential naqshi topilmadi. `.env`, `.local`, loglar va brauzer sessiyalari commitga kiritilmagan. Baza sxemasi, migratsiyalar va dependency/lockfile o‘zgarmagan.

## Chegaralar va chiqarish

- Jurnali umuman ochilmagan va jadvaldan olib tashlangan eski dars sanalari tiklanmaydi. Hozirgi guruh sig‘imidan oldingi sig‘im nusxasi hisoblanmaydi.
- Yillik hisob mavjud jurnal qoidalaridan foydalanadi; hali yopilmagan choraklar uchun yakuniy baho taxmin qilinmaydi.
- Moliyaviy hisobot buxgalteriya/fiskal hisobot, xarajatlar yoki foyda moduli emas. Oldingi sana bilan keyin kiritilgan ruxsatli yozuvlar ochiq davrning qayta hisoblangan natijasiga kiradi.
- Katta o‘zlashtirish to‘plamida fan/sinf/chorak filtri talab qilinishi mumkin. Hozir cheklanmagan fon eksporti yoki faylga ommaviy havola yo‘q.
- TLS, backup encryption, production monitoring va server administratoridan himoya bu lokal sinovlar bilan tasdiqlanmaydi. Mutlaq xavfsizlik kafolati berilmaydi; amaldagi production chiqarish talablari `XAVFSIZLIK.md`da qoladi.

Hisobotlar o‘zgarishi uchun yangi migratsiya yoki paket yo‘q. Agar Moliya yangilanishi hali lokal bazaga qo‘llanmagan bo‘lsa, avval uning `202610170001_finance` migratsiyasi kerak. Foydalanuvchi yo‘riqnomasi: [HISOBOTLAR.md](HISOBOTLAR.md).
