# Dars almashtirish

`/dashboard/schedule/substitutions` — bir kunlik ish oynasi, yo‘qliklar va oylik hisobot. Raqamlar bazadagi yozuvlardan hisoblanadi. Asosiy haftalik jadval tahrirlanmaydi.

## Ish jarayoni

1. Direktor yoki faol O‘IBDO‘ xodimi yo‘qlikni sana oralig‘i va dars raqamlari bilan yozadi. Oxirgi sana ham kiradi. O‘qituvchi faqat o‘z yo‘qligini tasdiqlashga yuborishi mumkin.
2. Server nashr qilingan `ScheduleLesson`lardan ta’sirlangan darslarni chiqaradi. Har ichki yoki daraja guruhi alohida yozuv hisoblanadi.
3. O‘qituvchi, darsni bekor qilish, boshqa fan yoki boshqa sanaga ko‘chirish tanlanadi. Avtomatik tanlash faqat qoralama taklif qiladi va shu safardagi takliflar bandligini ham hisoblaydi.
4. Tasdiqlashda yo‘qlik, manba, haqiqiy vaqt, xona, malaka (boshqa fan uchun), sig‘im va hozirgi huquqlar qayta tekshiriladi. Maktab qulfi ikki parallel tasdiqning bir o‘qituvchini ikki darsga qo‘yishiga yo‘l qo‘ymaydi.
5. Tasdiqlangan sana/vaqt tugagach server ishchisi holatni `COMPLETED`ga o‘tkazadi. Bu vaqt tugaganini anglatadi; jurnalning to‘ldirilishi alohida `JournalCompletion` orqali qayd etiladi.

Nomzodlar avval shu fan malakasi, keyin sinf bilan tanishligi, keyin oydagi zamena soniga ko‘ra saralanadi. Haqiqiy daqiqalar bo‘yicha bandlik, yo‘qlik va dam kuni qat’iy to‘siq. Kuniga 2 zamena va jami 6 darsdan oshish sariq ogohlantirish; avtomatik tanlash oshirmaydi, qo‘lda tayinlash alohida tasdiq talab qiladi. Boshqa fan tanlansa, o‘qituvchi aynan shu fan uchun malakali bo‘lishi shart. Oddiy zamena boshqa fan o‘qituvchisi tomonidan ham aniq qaror bilan o‘tilishi mumkin.

Ko‘chirish bir haftalik manbaning bir sanada takrorlanishiga yo‘l qo‘ymaydi; u kunda haftalik yozuv yoki shu manbadan boshqa ko‘chirish bo‘lsa, boshqa kun tanlanadi. Asl manba ko‘chirilgan darsning kelgusi sanasigacha himoyalanadi. Ko‘chirish joriy chorakdagi, barcha tegishli sinflarda vaqtlar mos keladigan qo‘ng‘iroq katagiga bajariladi. Sinf/guruhning o‘qituvchi yoki o‘quvchi tarkibi o‘zgartirilmaydi. Daraja guruhida sinflarning dars raqamlari farq qilsa ham, boshlanish va tugash daqiqalari bo‘yicha moslik tekshiriladi; olib tashlangan qo‘ng‘iroq tartibi tanlanmaydi.

## Tarix va jurnal

`TeacherAbsence` hamda `LessonSubstitution` qattiq o‘chirilmaydi. Kod bazada maktab bo‘yicha ajratiladi (`zam0001`) va qayta ishlatilmaydi. Yozuv versiyasi, noyob faol manba/sana, cheklangan holat o‘tishlari, maktabga tegishli tashqi kalitlar va majburiy audit mavjud.

`LessonSubstitution` — asosiy jadval ustidagi sanali o‘zgarish. Shaxsiy jadval, jurnal va hisobotlar shu o‘zgarishni hisobga oladi. Zamena o‘qituvchisiga faqat o‘sha dars sanasi uchun jurnal huquqi beriladi. Boshqa darslar va butun kurs natijalari bu orqali ochilmaydi. Asl o‘qituvchi almashtirilgan darsga kira olmaydi. 20:00 cheklovi va qayta ochish talablari saqlanadi. Boshqa fan o‘tilsa, baholar yangi fan bilan saqlanadi.

Jurnali allaqachon ochilgan darsni zamena orqali o‘zgartirish/bekor qilish rad etiladi. Shu bilan mavzu, davomat, baho, imtihon va to‘ldirish tarixi jim o‘zgarmaydi. Zarur tuzatish direktorning mavjud jurnal jarayoni orqali tekshiriladi.

Yo‘qlik qisqartirilganda, bekor qilinganda yoki zamena olgan o‘qituvchi ham yo‘qlikka chiqqanda tegishli kelgusi tayinlashlar bekor qilinadi. O‘tgan/boshlangan darslar avtomatik qayta yozilmaydi. Zamena biriktirilgan jadval manbasini qisqartirish yoki qayta nashr bilan yashirish bloklanadi: avval zamena hal qilinadi.

## Xabarlar va hujjat

Tasdiqlash/bekor qilish va xabarlar qutisi bitta tranzaksiyada saqlanadi. Zamena o‘qituvchisi va sinf rahbarlari xabardor qilinadi; bekor qilish, boshqa fan yoki ko‘chirishda ota-onalarga xabar ixtiyoriy. Qabul qiluvchining amaldagi kabineti/vasiyligi qayta tekshiriladi. Tibbiy sabab, izoh va hujjat xabarga kirmaydi.

SMS mavjud Eskiz provayderi va direktor belgilagan oylik segment limiti bilan ishlaydi. Provayder/limit bo‘lmasa kabinet xabari qoladi; yuborilmagan SMS yuborildi deb ko‘rsatilmaydi. Ishchi yuborishdan oldin tasdiqlovchining joriy vakolati va securityVersion, qabul qiluvchi va telefonini qayta tekshiradi. `SENDING`/`UNKNOWN` avtomatik qayta yuborilmaydi. Telegram uchun alohida ulanish kiritilmadi: talabdagi “SMS yoki Telegram”ning SMS kanali ishlatiladi.

Hujjat — ixtiyoriy PNG/JPEG/WebP rasmi, 1 MiBgacha. Haqiqiy raster formati, o‘lchami va bitta sahifaligi izolyatsiyalangan workerda tekshiriladi, PNGga qayta kodlanadi, metama’lumotlar chiqariladi. Hujjat shifrlanib bazada saqlanadi. Ommaviy URL yo‘q; faqat direktor/O‘IBDO‘ oladi. PDF va bajariladigan fayl qabul qilinmaydi. Bir vaqtda ko‘pi bilan ikkita hujjat qayta ishlanadi.

## Hisobot va vakolat

Buxgalter faqat o‘qituvchilar bo‘yicha olgan/bergan darslar va tugagan dars soatlari/daqiqalarini ko‘radi va eksport qiladi. Yo‘qlik sabablari, hujjatlar, darslar tarixi yoki sinf o‘quvchilari ochilmaydi. Pul summasi taxmin qilinmaydi: tarif/ish haqi moduli bo‘lmagani uchun hisobot haq to‘lash uchun asos bo‘lib xizmat qiladi, moliyaviy tranzaksiya yaratmaydi. Kasallik/ta’til uchun avtomatik KPI jarimasi belgilanmagan.

17:00 dan keyin ertangi kunning tasdiqlanmagan darslari ish oynasi va bosh sahifada eslatiladi. Server ishchisi ilova jarayoni ichida ishga tushadi; testlarda avtomatik ishchi o‘chiq.

## Yangilash va tekshirish

Migratsiya: `202610290002_substitutions`. Avval bazaning odatiy zaxira nusxasi olinadi; loyihadagi `npm run db:migrate` va `npm run db:generate` ishlatiladi, keyin API/web qayta ishga tushiriladi. Migratsiya mavjud asosiy jadval yoki jurnal yozuvlarini o‘zgartirmaydi.

API yo‘li: `/api/substitutions`. DTOlar ortiqcha maydonlarni rad etadi. Barcha yozishlarda mavjud sessiya, CSRF va Origin himoyasi ishlaydi. Huquqlar controller guardida va tranzaksiyada qayta tekshiriladi.

Sinovlar `tests/director.test.ts`dagi `substitutions: dated decisions...` to‘plamida: ruxsatlar, CSRF, takroriy/parallel so‘rovlar, nomzod bandligi, guruh chegaralari, sanali ko‘chirish, jurnal huquqi va 20:00, audit xatosida rollback, ota-ona qamrovi va hujjat maxfiyligi.

## CI sanasini barqarorlashtirish — 2026-11-02

PR #93 da 9-bosqichning 4 ta zamena testi dushanba kuni dars boshlanganidan keyin yiqildi. `scheduleFixture()` kelajakdagi dars uchun bugungi dushanbani qaytargan: 08:30 dan keyin mavjud himoyalar almashtiruvchi o‘qituvchining boshlangan darsini bekor qilishga yo‘l qo‘ymaydi va tugagan dars kelajak resursi sifatida bloklanmaydi. Muammo test shartida qayta hosil qilindi (4 failed / 89 passed), server qoidalari o‘zgartirilmadi.

Umumiy fixture endi sukutda qat’iy kelajakdagi dushanbani oladi (1–7 kun oldinda). Bugungi darsni tekshiradigan holatlar avvalgidek `forceStart` bilan sanani aniq beradi. Assertion, timeout, audit triggeri yoki vakolat himoyasi olib tashlanmadi; testlar o‘chirilmadi. Dars vaqti o‘tgan mahalliy UTC muhitida ayni bosqich qayta bajarilib, 93 ta test o‘tdi.

Yakuniy tekshiruv: to‘liq `npm test` 13 ketma-ket bosqichda 974 ta testning barchasini bajardi, yakuniy qamrovda chetda qolgan test yo‘q. Prisma generate, API build, ikkala workspace typecheck, `git diff --check` va npm audit (0 zaiflik) o‘tdi. Faqat test sanasi/hujjat o‘zgargani uchun web build va brauzer sinovi takrorlanmadi. GitHub job logini API orqali olish `Forbidden` bilan bloklandi; mahalliy xato aynan 4 failed / 89 passed bilan qayta hosil qilindi. Pushdan keyingi masofaviy CI natijasi alohida tekshirilishi kerak; main’ga merge bajarilmadi.
