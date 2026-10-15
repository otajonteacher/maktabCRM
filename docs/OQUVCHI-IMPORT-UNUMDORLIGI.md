# O‘quvchi importi: 5 000 qatorni atomar saqlash

2026-10-14. O‘zgarish faqat mavjud importning sekin qismlariga qaratilgan;
interfeys, fayl ustunlari va CREATE/CONTACTS shartnomasi saqlangan.

## Aniqlangan sabab

Izolyatsiyalangan lokal TEST bazasida `EXPLAIN ANALYZE` bilan 5 000 yangi
profilni oddiy INSERT qilish o‘lchandi: raqam triggeri 5 000 marta chaqirilib,
**8 360 ms** sarfladi; Student INSERTning jami vaqti **13 520 ms** bo‘ldi.
Bu SQL diagnostikasi vasiylar va qabulni o‘z ichiga olmaydi; transaction
bilan o‘lchangan API tasdiqlash vaqti bilan bir xil ko‘rsatkich emas.
Avvalgi API tasdiqlashda Prisma P2028/10 soniyalik chegara kuzatilgan.

Katta 16 ustunli XLSXda XML daraxtining barcha qatorlari birga saqlanishi
workerda xotira va GC xarajatini oshirgan. Boshlang‘ich katta hajm sinovida
fayl tekshiruvi ham `IMPORT_STRUCTURE` bilan rad etildi. Sababi foydalanuvchiga
ichki parser tafsiloti sifatida chiqarilmaydi.

## Tuzatish

`202610140017_student_batch_numbers` yangi migratsiya. Avval qo‘llangan
migratsiyalar o‘zgartirilmagan; mavjud raqam/hisoblagichlar qayta yozilmaydi.

`import_student_batch` 1–5 000 profil uchun bitta raqam oralig‘ini ajratadi.
Hisoblagich bir marta `nextValue + n` qilinadi. Raqamlar fayl tartibida,
PostgreSQL NUMERIC arifmetikasi bilan beriladi; JavaScript Numberga
aylantirilmaydi. Oraliq va profillar tashqi tasdiqlash tranzaksiyasida qoladi;
vasiylar, qabul, import yakuni va audit xato bersa hammasi qaytariladi.

Qo‘lda qo‘shish va import bitta mavjud hisoblagichdan foydalanadi. Ketgan,
bitirgan yoki tahrirlangan o‘quvchining raqami o‘zgarmaydi va qayta ishlatilmaydi.
Tarixiy raqamni ishonchli migrator tiklasa, hisoblagich kerak bo‘lsagina yuqoriga
siljiydi. Tranzaksiya qaytarilganda hali berilmagan oraliq ham qaytariladi.

Sinf kodlari va CONTACTSdagi raqamlar bazaga takrorsiz yuboriladi. CREATEda
mavjud kartalar/vasiylar keraksiz so‘ralmaydi; kiritilgan raqam hali ham xato.
Katta matritsaning sanalari bitta tekshiruv sanasiga mos tekshiriladi.
Vasiy/link INSERTlari ham parametrli, bounded JSONdan qilinadi; barcha
runtime column privilege va triggerlar ishlaydi. CREATEda 5 000 qatorlik,
CONTACTSda 1 000 qatorlik paket ishlatiladi. Kontaktlardan userId/permission
olinmaydi; asosiy kontakt, moliyaviy kirish va notification serverda belgilangan.

Bo‘sh Excel katagi uslubi/type/refi saqlangan self-closing inlineStr bilan
yoziladi; keraksiz bo‘sh `is/t` tugunlari yaratilmaydi. Qiymatlar, ko‘rinish,
chegara, matn formati va freeze pane o‘zgarmagan. Oddiy Office-saved kengaytirilgan
bo‘sh katak ham qabul qilinadi; formula qiymat sifatida olinmaydi.

Worksheetning to‘liq XML tokenlari tekshiriladi. Bevosita `sheetData/row`
yakunlangach, avvalgi qator/katak tekshiruvlari bilan matn qiymatlari olinadi;
shu qatorning XML obyektlari saqlab turilmaydi. Worksheet oxiridagi himoya,
yashirin ustun yoki xavfli mazmun tekshiruvi tashlab ketilmaydi. Ruxsatli,
ammo workbookdan havola qilinmagan worksheet ham skanerlanadi.

Ko‘pi bilan ikki bo‘sh parser worker oldindan tayyorlanadi. Ular hali fayl,
foydalanuvchi yoki qatorlarni saqlamaydi. Har bir worker faqat bitta faylni
tekshiradi va natija, xato yoki timeoutdan keyin to‘liq yopiladi; o‘rniga
yangi bo‘sh worker yaratiladi. 5 soniyalik chegara `parseInWorker` chaqirilgan
paytdan hisoblanadi, readiness xabari uni qaytadan boshlamaydi. Uchinchi
parallel parser rad etiladi; tekshirilmagan fallback yo‘q. Bu tayyorlash
Node/OOXML modullarining startup xarajatini fayl kelishidan oldinga o‘tkazadi,
faylni tekshirish budjetini oshirmaydi.

## Himoya chegaralari

- 10 soniyalik transaction, 5 soniyalik worker, 128 MB worker,
  5 MiB fayl/50 MiB ochilgan arxiv va 5 000 qator chegaralari saqlangan.
- API direktor, sessiya, CSRF, maktab, ownership, expiry, ciphertext,
  manbalar, DTO va normalized hashni tasdiqlashda qayta tekshiradi.
- Definer funksiya ham actor/session/school locklarini bir xil tartibda
  oladi; faol direktor/sessiya, securityVersion, o‘quv yili, READY CREATE,
  v3 template, jami qator soni va ayni ishning creation receiptini tekshiradi.
- SQL payload 8 MiBgacha, 1–5 000 ta object; faqat server yaratgan ID,
  ism/familiya/otasining ismi, tug‘ilgan sana, jins va READY/ACTIVE holati.
  `studentNo`, `userId`, rol, maktab/sessiya yoki boshqa ortiqcha maydon rad etiladi.
- Function faqat maktab, import, actor va session parametrlariga bog‘langan;
  SQL parametrli. Payload SQL sifatida bajarilmaydi; dynamic SQL yo‘q.
- `search_path=pg_catalog`, to‘liq `public` nomlari, PUBLIC uchun EXECUTE yo‘q.
  EXECUTE faqat runtimega berilgan. Hisoblagichga runtime SELECT/UPDATE/DELETE
  huquqi qo‘shilmagan. Student.studentNo INSERT/UPDATE huquqi berilmagan.
- Raqamning INSERT rolini alohida SECURITY INVOKER trigger tekshiradi;
  u definer allocator triggeridan avval bajariladi. Ishonchli batch INSERT
  migratorning samarali roli bilan bajariladi. Oddiy runtime o‘zi tanlagan
  raqamni yoza olmaydi; hatto izolyatsiyalangan TESTdagi tasodifiy column grant
  simulyatsiyasida ham rad etiladi. Kimlikning UPDATE immutable guardi saqlangan.
- Profil, foreign key, sinf sig‘imi, overlap, vasiy va permission guardlari
  har bir yozuv uchun saqlangan; triggerlar o‘chirilmagan. Xabar/auditga
  payload yoki kontakt qiymatlari qo‘shilmagan. Audit counts-only bo‘lib qolgan.

## Tekshiruv

Lokal DEV migratsiyasidan oldin/keyin biznes yozuvlari, hisoblagich,
receipt, preview va auditlar to‘liq maydonlarning hash/soni bilan solishtirildi:
o‘zgarmagan. Bu production deploy yoki boshqa maktab bazasi sinovdan
o‘tkazildi degani emas. Sinovlar sun’iy ma’lumot va alohida TEST bazasida.

Boshlang‘ich maqsadli tekshiruv: 5 000 o‘quvchi + 5 000 vasiy + 200 qabul
hamda 6 yangi bounded-function xavfsizlik/rollback/arifmetika testi — **7/7**.
Yakuniy maqsadli qayta tekshiruvda ham **7/7** o‘tdi. Parser, Office
mosligi va Excel bezagi sinovlari — **23/23**. Ikki parallel schema/qiymat
izolyatsiyasi, uchinchi parserning rad etilishi, xatoli workerning almashtirilishi,
16 ustunli 5 000 qator va worksheet oxiridagi xavfli XML sinovlari ham shu
natijaga kiradi. Rutinlarning egaligi, `search_path`, runtime EXECUTE va
raqam/hisoblagichga berilmagan column/table huquqlari katalogdan tekshirildi.

Yakuniy `npm test`ning functional/security bosqichida **306/306** test
o‘tdi (12 fayl); to‘rtta hajm sinovi mavjud runner orqali keyingi alohida
jarayonlarga ajratildi. 5 000 o‘qituvchi hajm sinovi o‘tdi. 5 000 yangi
o‘quvchi + 5 000 vasiy + 200 qabul hajm sinovi ham o‘tdi: tasdiqlash
HTTP so‘rovi **3 260 ms**, shu testning tayyorlash/upload/tasdiqlash bilan
jami vaqti **8 541 ms**. Bu lokal sun’iy fixture natijasi; istalgan server
uchun kafolat yoki production maktab ma’lumotlari bilan o‘lchov emas.

**2026-10-14 dagi umumiy `npm test` muvaffaqiyatli emas edi:** keyingi 5 000 qatorli
guruhga taqsimlash sinovi confirmda 500 berdi. Alohida qayta tekshiruv
ham muvaffaqiyatsiz; faqat lokal TEST diagnostikasi P2028 va 11 421 ms
tranzaksiya vaqtini qayd etdi. Shu sabab runner 720 darsli hajm bosqichiga
o‘tmadi. 720 darsli chorak nusxalash alohida maqsadli tekshiruvda o‘tdi.
Bu boshqa oqim — mavjud o‘quvchilarni guruhlarga taqsimlash; ushbu vazifada
uning kodi yoki limiti o‘zgartirilmadi. Uni alohida optimallashtirish zarur.
To‘liq suite yashil yoki productionga tayyor deb ko‘rsatilmaydi.

`npm run build` (API/web) va `npm run typecheck`: **o‘tdi**. Yangi
brauzer sinovi bajarilmadi; interfeys kodi o‘zgartirilmadi.

`npm audit --audit-level=high`: **0 zaiflik**. Paketlar va lockfile
o‘zgartirilmagan. Test/SQL profiling uchun ishlatilgan lokal helperlar,
qatorlar va maxfiy konfiguratsiya Gitga kiritilmaydi.

## Qo‘llash

Review/merge va zaxira bo‘yicha mavjud deploy tartibidan so‘ng
`npm run db:migrate` orqali 017 migratsiyasini qo‘llang; API kodini
migratsiyasiz ishga tushirmang. So‘ng mavjud build/start yoki lokal
`npm run dev` tartibidan foydalaning. Mavjud import shabloni va ustunlarni
yangilash talab qilinmaydi. Bu branch productionga deploy qilinmagan.

2026-10-15 davomiy tekshiruv: umumiy suite ichida o‘quvchi importida yana
vaqt muammosi kuzatildi. 019 migratsiya hisoblagichning qator boshiga
takroriy so‘rovlarini kamaytiradi; invoker input guardi, NUMERIC diapazoni,
immutability, ACL va atomarlik saqlangan. Raqamlar bo‘yicha 15 test va
5 000 yangi o‘quvchi hajm sinovi qayta o‘tdi. Natijalar hamda guruh
biriktirish tuzatishi [yangi qaydda](GURUH-IMPORT-UNUMDORLIGI.md).

2026-10-15 yakuniy qayta tekshiruv: **313/313** test, barcha to‘rtta hajm
bosqichi ham o‘tdi; bajarilmay qolgan test yo‘q. O‘quvchi confirmi 3 129 ms,
guruh confirmi 3 744 ms. Oldingi qolgan vaqt muammosi shu bosqichda tuzatildi.
