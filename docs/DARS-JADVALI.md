# Dars jadvali — batafsil va tarixiy vositalar

> Amaldagi interfeys va qoralamaga import: [Dars jadvali workspace](DARS-JADVALI-WORKSPACE.md). Quyidagi hujjat eski batafsil API/import vositalarining texnik ma’lumotnomasidir; alohida tartiblar sahifasi menyudan olib tashlangan.


Yangi asosiy sahifa, qoralama/nashr, avtomatik tuzish va ikki smena vaqtlari:
[Asosiy dars jadvali qo‘llanmasi](DARS-JADVALI-WORKSPACE.md).
Quyidagi hujjat `/dashboard/schedule/legacy` orqali ochiladigan saqlangan
batafsil vositalarni tushuntiradi. Nashr etilgan darslar amaldagi jurnal bilan bog‘langan.

## Foydalanish

1. O‘quv yili, fan, xona, sinf, o‘qituvchi va fan rejasi/guruhni tayyorlang.
2. **Vaqt tartibi → Yangi vaqt tartibi**: smena, 5/6 kun, boshlanish va tugash
   sanalari. Tez tayyorlashda darslar soni, birinchi dars, davomiylik va tanaffus
   belgilanadi; kun tablarida alohida vaqt va qatorlarni o‘zgartirish mumkin.
   Masalan 9 ta vaqt, shanbada oxirgi uchta vaqtni olib tashlab 6 ta qoldirish.
   Boshlanish, tugash va darsdan keyingi tanaffusni qo‘lda o‘zgartiring: faqat
   shu kundagi keyingi darslar o‘z davomiyligi/tanaffusini saqlab suriladi.
   “Barcha o‘qish kunlari uchun bir xil vaqtlar” belgisi yoqilganda vaqt, tanaffus va qatorlar barcha kunlarda birga o‘zgaradi. Farqli kunlarni almashtirish tasdiqlanadi; belgi o‘chirilganda mavjud vaqtlar qoladi va kunlar mustaqil tahrirlanadi.
   **Umumiy smena tartibi** belgisini olib, tegishli sinflarni tanlash mumkin:
   bir tartibda 4-darsdan, boshqasida 5-darsdan keyin 30/40 daqiqa tanaffus.
3. **Dars qo‘shish** yoki bo‘sh katak: kun/vaqt, davr, butun sinf rejasi yoki
   guruh, xona. O‘qituvchi serverdagi biriktiruvdan olinadi. Katakdan ochilganda
   shu kun/vaqt va tanlangan haftaning sanasi oldindan olinadi.
4. Sinf/o‘qituvchi/xona bo‘yicha tanlov, smena, o‘quv yili va hafta sanasi.
   Barcha kataklarni to‘ldirish majburiy emas. Kompyuterda hafta, telefonda kun.
5. Dars kartasi → tafsilot, tarix, yangi davrdan tahrirlash yoki yakunlash.
   Sabab majburiy. Yakunlash tanlangan sanadan boshlab barcha kelgusi haftalik
   takrorlarni tugatadi; bu bitta mashg‘ulotni bir kunga bekor qilish emas.
6. Vaqt tartibini **Yangi davrdan tahrirlash** kelgusi qoidalarni aynan shu kun
   va dars raqamidagi yangi vaqtlarga ko‘chiradi. Ishlatilgan vaqt olib tashlansa,
   yangi davr qisqarsa yoki to‘qnashuv chiqsa, o‘zgarish to‘liq qaytadi. Avval
   tegishli kelgusi darslarni tahrirlang/yakunlang. Oldingi haftalar saqlanadi.
7. Alohida sinf tartibini yaratish tanlangan sinflarning mavjud darslarini ham
   tegishli dars raqamidagi yangi vaqtlarga ko‘chiradi. Tartib davri tugaganda
   ilgari umumiy tartibda davom etishi kerak bo‘lgan darslar o‘sha tartibga
   qaytadi. Har bo‘lakning `seriesId`si va oldingi tarix saqlanadi. To‘qnashuv,
   manba davri yoki audit xatosida barcha ko‘chirish va biriktiruvlar qaytadi.
   Daraja guruhining barcha manba sinflarida haqiqiy boshlanish/tugash vaqti
   mos bo‘lsin. Dars raqami sinflar orasida farq qilishi mumkin; dars bitta yozuv.

## Model va vaqtlar

- `BellSchedule`: o‘quv yili, smena, 5/6 kun va amal qilish davri. Bir yil/smena
  uchun umumiy tartiblar ustma-ust tushmaydi. `BellScheduleClass` orqali ayrim
  sinflarga shu smenada alohida tartib biriktiriladi. Bir sinfning alohida
  tartiblari bir davrda kesishmaydi; ular umumiy tartibdan ustun turadi.
- `BellSlot`: kun, tartib raqami, yarim tundan boshlab butun daqiqa bilan start/end.
  Har kunning davomiyligi va tanaffusi farq qilishi mumkin. Vaqtlar ustma-ust emas.
- `ScheduleLesson`: slot + butun sinf rejasi **yoki** guruh + server aniqlagan
  o‘qituvchi + xona + haftalik takrorlash davri + tarixni bog‘laydigan `seriesId`.
- Sana intervallari bazada `[boshlanish, tugash)`; interfeysdagi tugash kuni ham
  kiradi. Asia/Tashkent bo‘yicha bugungi sana; kechagi tarix qayta yozilmaydi.
- Dars haqiqatan tegishli hafta kunida uchraydimi, shuni ham tekshiradi.
  Yonma-yon vaqtlar to‘qnashmaydi; haqiqiy kesishadigan daqiqalar to‘qnashadi.
- Daraja guruhi darsi bitta yozuv. Faol manba sinflarining har biri uni ko‘radi.
  Guruhning manba sinflari tanlangan smenaga mos bo‘lishi talab qilinadi.
- Hajm himoyasi: kuniga 30 vaqtgacha, jadval qoidalari 5000 tagacha, tanlovlar
  1000 tagacha, vaqt davrlari 100 tagacha. Bu 6/9 ta darsga qat’iy bog‘lash emas;
  haddan tashqari so‘rovlarni cheklash. Chegara oshsa ma’lumot yashirin kesilmaydi.

## Xavfsizlik va bog‘liq o‘zgarishlar

Barcha `/api/schedule` yo‘llari Director guard ostida. ID, rol, schoolId yoki
teacherId brauzerdan ishonchli deb qabul qilinmaydi. DTO ortiqcha maydonlarni
rad etadi; SQL parametrli. Ro‘yxat, tanlov, tafsilot va tarix maktabga bog‘langan;
telefon/email, tug‘ilgan sana, hisob yoki tokenlar calendar DTOlariga kirmaydi.

Yozuvlar `AcademicService.write` ichida: joriy actor/session/school qayta
tekshiriladi va bloklanadi. Raqobatdagi yozuvlar seriallanadi; eskirgan version
rad etiladi. PostgreSQL FK, CHECK, exclusion va triggerlar to‘g‘ridan-to‘g‘ri
runtime yozuvlarida ham bog‘lanish, tarix va to‘qnashuv cheklovlarini tekshiradi.
Runtime o‘chirish/truncate yoki eski slot vaqtlarini almashtirishga huquq olmaydi.

To‘qnashuv:
- o‘qituvchi;
- xona;
- butun sinf yoki aynan shu guruh;
- ClassEnrollment/GroupMember davrlaridan olingan haqiqiy umumiy o‘quvchi.

Keyinchalik a’zolik yoki sinf o‘zgarsa, o‘sha yangi o‘quvchi qamrovi bilan ham
tekshiriladi. Manba reja/guruh/o‘qituvchi, malaka, xona, sinf yoki yil o‘zgarishi
kelgusi darsni yaroqsiz qilsa, avval jadvalni sana bilan yakunlash talab qilinadi.
O‘tgan darslarning manbalari arxivlanishi tarixni o‘chirmaydi.

Audit va amal bitta tranzaksiyada. SCHEDULE_TIMES_CREATED/CHANGED,
SCHEDULE_LESSON_CREATED/CHANGED/ENDED hodisalari server aktyori, vaqt, sabab va
tegishli oldingi/yangi ID/davr/vaqtlarni saqlaydi. Kontaktlar auditga kirmaydi.

## Kelishuvga moslik

| Bandlar | Natija |
| --- | --- |
| 1, 14 | Menyu, fan rejasidan butun sinf yoki guruh va biriktirilgan o‘qituvchi |
| 2–6 | 5/6 kun, har kunga mustaqil vaqtlar, moslashuvchan darslar va smenalar |
| 7, 17 | Sanali yangi davr, eski qoidalar va tarix, sababli tahrir/yakunlash |
| 8–10 | Haftalik/jurnal kataklari, kunlik mobil ko‘rinish, uchta kesim va filtrlar |
| 11–13, 18 | Ixcham kartalar, rejim belgisi, parallel guruhlar, ikki qo‘shish yo‘li |
| 15–16 | Haqiqiy vaqt, resurs va o‘quvchi kesishuvi; alohida guruhlar parallel |
| 19–20 | Server vakolati, scoped DTO, DB trigger, atomar audit |
| 21 | Tekshiruv dalillari ish yakunida quyida qayd etiladi |
| 22 | Keyingi davomat/jurnal uchun dars IDsi, seriesId va manba bog‘lanishlari |

## Yangilash

Yangi qo‘shimcha migratsiyalar: `202610120010_schedule`,
`202610120011_schedule_source_events`, `202610120012_group_batch_capacity`,
`202610130013_class_bell_profiles`. Mavjud o‘quvchilar,
raqamlar, kontaktlar va sinf/guruh tarixini qayta yaratmaydi. Merge’dan keyin:

```cmd
git switch main
git pull --ff-only origin main
npm run db:migrate
npm run dev
```

Baza reset yoki haqiqiy maktab ma’lumotlarini testga ko‘chirish talab qilinmaydi.


## Katta importlarning tezligi

A’zolikning har bir satri hanuz maktab/obyekt, davr, o‘qituvchi va tarix
tekshiruvlaridan o‘tadi. Sig‘im esa tayyor INSERT bayonoti uchun bir marta,
haqiqiy vaqt intervallari va faqat yangi a’zolik tegadigan sanalarda hisoblanadi.
Maktab bloklari, overlapping a’zolik cheklovi va atomar rollback saqlanadi.
Faqat versiya yoki ko‘rinish nomi o‘zgarganda jadval qayta tekshirilmaydi;
haqiqiy manba maydonlari va yakuniy a’zolik bayonoti baribir tekshiriladi.

Excel parseri o‘sha ruxsatli ZIP/XML tuzilishini tekshiradi. Katta worksheet va
sharedStrings qismlarida namespace nazorati element kelgan zahoti bajariladi;
boshqa qismlarda ruxsatli inert Office metadata tekshirib ajratilgach qolgan
elementlar asl namespace tekshiruvidan o‘tadi. Bo‘sh AST atribut/qator
konteynerlari qayta ishlatiladi, ortiqcha massivlar olib tashlandi. Formula,
makros, external relationship, DTD, depth/node/size limitlari o‘zgarmagan.
Workerning 5 soniya/xotira budjeti va yozuv tranzaksiyasining 10 soniya budjeti
oshirilmadi. Faqat 5000 o‘quvchilik testning umumiy tayyorlash/parser/confirm
vaqti 60 soniyaga moslandi; uning haqiqiy API yozuvi hanuz 10 soniya bilan cheklangan.

O‘quvchi importini tasdiqlashda faqat o‘zgarmas fayl maydonlarining DTO
tekshiruvi baza tranzaksiyasidan oldin tayyorlanadi. Bir paytda ko‘pi bilan
ikkita ish tayyorlanadi; natija aynan shu shifrlangan envelopega bog‘lanadi va
so‘rovlar tugaganda xotiradan olinadi. Tranzaksiya ichida joriy vakolat/sessiya,
ish egasi/TTL, envelope, sinflar, sig‘im, o‘quvchi/vasiy versiyalari hamda
kontent xeshi yangidan tekshiriladi. Bekor qilingan yoki o‘zgargan ishning
tayyor tekshiruvi saqlashga asos bo‘lolmaydi; xatoda amal va audit qaytadi.

Server bugungi sananing o‘zini keshlamaydi. Faqat Intl formatteri qayta
ishlatiladi; har chaqiruv yangi vaqtni Asia/Tashkentda formatlaydi. Yarim tun
chegarasi alohida test qilinadi.

## Yakuniy tekshiruv — 2026-10-12

- `npm test`: **239/239**, 11 fayl; test tashlab ketilmadi. Migratsiyalar faqat
  himoyalangan alohida lokal test bazasida noldan tekshirildi. 5000 o‘quvchi va
  5000 guruh a’zoligini import qilish, Office saqlagan XLSX va zararli fayllarni
  rad etish bo‘yicha mavjud sinovlar ham o‘tdi.
- Keyin qo‘shilgan ikkita import tayyorlash chegarasi testi alohida ishga
  tushirildi: **2/2**. Tayyorlashdan so‘ng direktor huquqi bekor qilinsa yoki
  envelope almashsa, saqlash rad etildi; vaqtinchalik tekshiruv keshi tozalandi.
  Ushbu maqsadli ishga tushirishda qolgan 200 direktor testi qayta bajarilmadi.
- Jadvalga oid 17 integratsion sinov: vakolat/CSRF/Origin, boshqa maktab IDsi,
  ortiqcha maydonlar, 6 kun/9 vaqt, yonma-yon va smenalararo haqiqiy vaqt,
  o‘qituvchi/xona/o‘quvchi, parallel daraja guruhlari, keyingi a’zolik
  to‘qnashuvi, sanali tarix, eskirgan versiya, parallel saqlash, manba himoyasi,
  ishlatilgan slot yo‘qolishi va majburiy auditdagi rollback.
- `npm run typecheck` va `npm run build`: API va Next.js muvaffaqiyatli.
- Chromium orqali haqiqiy lokal API va yakuniy Next.js build: vaqt yaratish,
  shanbani 6 ta vaqtga qisqartirish, dars qo‘shish, to‘qnashuv xabari, tafsilot/
  tarix/xona tahriri, uch kesim, daraja darsini ikkala sinfda ko‘rish, yangi
  vaqt davri. 1440/900/390/320 px da sahifa gorizontal chiqib ketmadi; mobil
  kun tanlash va qotirilgan navbar tekshirildi. JS xatosi, boshqa hostga so‘rov,
  local/sessionStorage yoki schedule DTOsida shaxsiy kontakt maydonlari yo‘q.
  Faqat sun’iy sinov ma’lumotlari ishlatildi.
- Lokal dev bazaga 010/011/012 migratsiyalar qo‘llandi. Student/Guardian/
  ClassEnrollment/TeachingGroup/GroupMember/AuditEvent yozuvlarining oldingi va
  keyingi sonlari hamda mazmun xeshlari bir xil; mavjud ma’lumot reset qilinmadi.
- Paketlar o‘zgarmadi; `npm audit` natijasida 0 ma’lum zaiflik.
- Git diff tekshiruvi toza. Commitga tayyor fayllar va brauzer JS/CSS/map
  artefaktlarida lokal maxfiy konfiguratsiya qiymatlari topilmadi.

Pilot/production deploy, uning TLS, zaxira tiklash va infratuzilma nazoratlari
ushbu lokal tekshiruv bilan bajarilgan deb hisoblanmaydi. Davomat va elektron
jurnal keyingi bosqichda haqiqiy vakolat/manba modeli bilan ulanadi.

## Sxemani qayta yaratish — 2026-10-13

Sxema o‘chirilganda fan rejasi va biriktiruvlarning tarixi saqlanadi. Yangi
sxema taklifidagi boshlanish sanasi tanlangan sinflar/fan bo‘yicha yakunlangan
haqiqiy rejalar tugagan sanadan oldin bo‘lmaydi. Nol davomiylikdagi bekor qilingan
reja yaratishga to‘sqinlik qilmaydi. Haqiqiy tarix yoki amaldagi reja bilan
kesishadigan davr server va PostgreSQL exclusion cheklovida hanuz rad etiladi.
Yangi sxema/kod alohida; o‘chirilgan sxema va uning bolalari qayta faollashtirilmaydi.

## Sinf vaqt tartibining himoyasi

`classIds` qat’iy UUID massiv; takror, boshqa maktab/yil/smena yoki nofaol sinf
rad etiladi. `allClasses` mijozdan qabul qilinmaydi; server sinf tanlovidan
aniqlaydi. Scope bo‘yicha FKlar va triggerlar, maktab bloklari, o‘zgarmas
biriktiruvlar, manba davri va haqiqiy vaqt nazorati raw runtime yozuvlarida ham
amal qiladi. Eski BellSchedule yozuvlari migratsiyada umumiy tartib bo‘lib qoladi;
eski dars yoki a’zolikni reset qilish talab qilinmaydi.
Tanaffus bazada takroriy qiymat sifatida saqlanmaydi: keyingi dars boshlanishi
va hozirgi dars tugashi orasidagi farqdan olinadi. Brauzer hisoblagan vaqtlarning
barchasi server/DB tekshiruvidan o‘tadi. Ko‘chirilgan darslarning oldingi va
keyingi davrlari vaqt tartibi auditi bilan aynan bitta tranzaksiyada qayd etiladi.

## Qo‘shimcha tekshiruv — 2026-10-13

- `npm test`: **254/254**, 12 fayl; tashlab ketilgan test yo‘q. Sinf/daraja
  sxemasini yakunlab/o‘chirib qayta yaratish, kelgusi nol davrni bekor qilish va
  haqiqiy tarix/amaldagi davrni himoyalash sinovlari o‘tdi.
- Bir smenada 4-/5-darsdan keyingi turli tanaffuslar, scoped tanlovlar,
  noto‘g‘ri maktab/yil/smena va takror ID, raw runtime yozuvlari, parallel
  biriktiruvlar, mavjud darslarni yangi tartibga ko‘chirish, davr tugagach
  umumiy tartibga qaytish, xona to‘qnashuvi/audit xatosida rollback, turli dars
  raqamida aynan bir vaqtda o‘qiydigan daraja darsi tekshirildi.
- Tanaffus/start/end hisoblagichida turli davomiylik, boshqa kunni o‘zgartirmaslik,
  nol tanaffus, kesishish, teskari vaqt va kun chegarasi alohida tekshirildi.
- API/web `typecheck` va to‘liq build o‘tdi. Mobil CSS tuzatishidan keyin web
  build yana o‘tdi. Yangi paket o‘rnatilmadi.
- Haqiqiy Chromium + yakuniy build orqali: qo‘lda 4-darsdan keyin 30, boshqa
  sinfda 5-darsdan keyin 40 daqiqa; 6-dars start/endini qo‘lda kiritish;
  keyingi vaqtlarning surilishi va shu kunni boshqa kunlarga nusxalash;
  sinflarga alohida tartib va mavjud darslarning avtomatik ko‘chishi tekshirildi.
  Ishlatilgan ichki guruh a’zoliklarini yakunlash, guruh/sxemani olib tashlash
  va formadan qayta yaratish o‘tdi. 1440/390/320 px vaqt formasi hamda
  1440/900/390/320 px jadval tekshirildi; 320 px da vaqtlar alohida dars
  kartalarida ko‘rinadi. Sahifa/dialog gorizontal chiqib ketmadi.
- Haftaning o‘rtasida yangi tartib boshlansa, avvalgi kunlarda eski tartib
  ko‘rinishi saqlanadi. Boshqa hostga so‘rov, JS xatosi, local/sessionStorage
  yoki schedule javoblarida kontakt/tug‘ilgan sana/session qiymatlari topilmadi.
  Brauzer sinovlari faqat sun’iy ma’lumotlarda bajarildi.
- 013 migratsiyasi lokal dev bazada qo‘llandi. Mavjud o‘quvchi/vasiy, sinf
  a’zoligi, sxema/fan rejasi/guruh/o‘qituvchi tarixi, BellSlot/ScheduleLesson
  va audit sonlari/mazmun xeshlari bir xil qoldi. BellSchedule avvalgi
  maydonlari ham saqlandi; faqat `allClasses=true` yangi maydoni qo‘shildi.

## Choraklik reja

Dars jadvali **o‘quv yili → chorak → ko‘riladigan hafta** tartibida ishlaydi.
Choraklar `O‘quv tuzilmasi`da yaratiladi; sana qaytadan taxmin qilinmaydi.
Chorak uchun odatiy haftaning darslari bir marta saqlanadi. Haftani almashtirish
bazada yana nusxalar yaratmaydi. Chorakning bosh/oxirgi haftasida chegaradan
chiqqan kunlarda dars va qo‘shish katagi berilmaydi. Telefonda kun tanlanadi.

Yangi darsda `termId` majburiy; dars davri chorak, vaqt tartibi, fan rejasi/guruh
va o‘qituvchi biriktiruvi davrlarining ichida bo‘lsin. Bugundan oldingi tarix
qayta yozilmaydi. Chorak davomida o‘zgartirish yangi sanali yozuvga bo‘linadi;
oldingi qism va `seriesId` tarixi saqlanadi. Boshqa chorakka tahrirlash orqali
ko‘chirish mumkin emas — alohida yangi reja tuziladi. Yopilgan yoki tugagan
chorak ko‘riladi, unga dars qo‘shish/tahrirlash/yakunlash bloklanadi. Yopilgan
chorakdagi darsga ta’sir qiladigan vaqt tartibi o‘zgarishi ham rad etiladi.

`BellSchedule` chorakka bog‘lanmaydi: 5/6 kun, smenalar, 6/9 yoki boshqa dars
soni, sinflarga alohida katta tanaffuslar yil davomida qayta ishlatiladi.
Dam olish/ta’til sanalarini alohida kalendar orqali chiqarish hali kelishilmagan;
har hafta belgilangan o‘qish kunlari takrorlanadi.

### Oldingi chorakdan nusxalash

1. Maqsad chorakda **Oldingi chorakdan nusxalash**ni bosing.
2. Shu yilning oldingi choragini va **nusxa olinadigan sanani** tanlang.
   Standart sana — manba chorakning oxirgi kuni. O‘sha sanada amal qilgan
   odatiy haftaning barcha sinf/smena darslari olinadi. Chorak ichida reja
   almashgan bo‘lsa, kerakli variant amal qilgan sanani tanlang.
3. **Oldindan ko‘rish** darslar, sinf/guruh, o‘qituvchi, xona va yangi davrni
   ko‘rsatadi. Saqlashdagi aynan shu server/DB tekshiruvi bajarilib, vaqtinchalik
   yozuvlar to‘liq qaytariladi; dars yoki audit yozuvi qolmaydi.
4. Sabab kiriting va tasdiqlang. Oldindan ko‘rilgan qiymatlar, chorak, vaqt tartibi yoki mavjud
   jadval o‘zgarsa oldindan ko‘rish qayta talab qilinadi. Guruh/fan rejasi yoki
   o‘qituvchi biriktiruvi yangi davrni qamramasa, avval ularni tayyorlang.
   Bitta muammo bo‘lsa hech bir dars nusxalanmaydi; noto‘g‘ri qator yashirin
   tashlab ketilmaydi. Band o‘qituvchi/xona/sinf/o‘quvchi tekshiriladi.
5. Maqsad chorak boshlangan bo‘lsa nusxa bugundan, kelgusi chorak bo‘lsa
   uning boshidan oxirigacha ishlaydi. Alohida sinf vaqt tartibi almashgan
   chegaralarda zarur sanali qismlar yaratiladi; dars raqami maqsad tartibidan
   olinadi. Daraja guruhining sinflarida haqiqiy vaqt mosligi qayta tekshiriladi.
   Nusxa yangi `seriesId`ga ega; manba chorak tarixi o‘zgarmaydi.

Nusxalash va mavjud qoidalar jami 5000 tadan oshmaydi; 100 vaqt tartibi
chegarasi ham ishlaydi. Katta ro‘yxat avval 50 qatorni ko‘rsatadi, qolganini
tugma bilan ochish mumkin. Bir xil manba/davr/xona/vaqt tartibining tekshiruvi
faqat shu tranzaksiya va maktab bloki ichida qayta ishlatiladi; DB har bir
yozuv va to‘qnashuvni baribir tekshiradi. Oldingi chorak yopilgan
bo‘lsa ham manba sifatida o‘qiladi; maqsad yopilgan/tugagan bo‘la olmaydi.
Parallel/takroriy tasdiqlash dublikat yaratmaydi. Tasdiqlash va
`SCHEDULE_QUARTER_COPIED` audit yozuvi bitta tranzaksiyada saqlanadi.

### Eski jadval va migratsiya

014 migratsiyasi faqat yangi maydon, indeks, maktab bilan birga FK va guardlar
qo‘shadi. Oldingi choraksiz darslar `termId=NULL` bo‘lib qoladi: taxmin bilan
chorakka biriktirilmaydi, o‘chirilmaydi va qayta raqamlanmaydi. Ular chorak
tanlovidagi **Avvalgi jadval · choraksiz**da ko‘rinadi. Faol eski darslar
to‘qnashuv tekshiruvida qoladi; ularning kerakli kelgusi qismini sabab bilan
**Yakunlash**, so‘ng tegishli chorakda yangi dars tuzish mumkin. Eski vaqt
tartibining davomiy qismlari mavjud seriyani saqlaydi. Chorak nusxalash faqat
chorakka biriktirilgan rejalar orasida ishlaydi.

API va DB yangi darsning chorak/yil/maktab/davrini tekshiradi. Term sanalarini
mavjud dars tarixidan tashqariga qisqartirish ham rad etiladi. Eski ma’lumotlar
saqlanishi uchun `termId` bazada nullable, lekin yangi ommaviy API yozuvida
majburiy UUID. Runtime rol yangi choraksiz seriyani qo‘sha olmaydi; eski seriya
uchun vaqt tartibi davomiy qismlari alohida tekshiriladi.

Yangilash: `npm run db:generate`, `npm run db:migrate`, `npm run build` va
servislarni qayta ishga tushirish. Bazani reset qilish talab qilinmaydi.

## Chorak bo‘yicha qo‘shimcha tekshiruvlar

- API va web uchun yakuniy `npm run typecheck`, `npm run build` o‘tdi.
- Chorakning maktab/yil/davr chegarasi, majburiy UUID, yopilgan tarix,
  term sanalarini qisqartirish, raw runtime yozuvlaridagi guardlar,
  oldingi rejani haftalarda nusxasiz ko‘rsatish tekshirildi.
- Preview rollback, sababli tasdiqlash, eski/soxta fingerprint, parallel qayta
  tasdiqlash, o‘qituvchi to‘qnashuvi, manbaning tugashi, audit xatosida barcha
  yozuvlarning qaytishi, tanlangan oldingi variant va yangi vaqt tartibi o‘tdi.
- Daraja darsi turli sinf dars raqamida bitta yozuv bo‘lib ko‘rinishi,
  yangi chorakdagi sinf tarkibi, vaqt tartibi o‘rtadagi davrga almashganda
  eski/yangi/umumiy qismlar bir tarixda saqlanishi, legacy seriyasi davomiyligi
  va 720 darslik preview/tasdiqlash 10 soniyalik tranzaksiya chegarasida o‘tdi.
- Yangi endpointlarda kirilmagan holat, yordamchi/o‘qituvchi/buxgalter/ota-ona/
  o‘quvchi rollari, CSRF, ortiqcha maydon va boshqa maktab Term IDsi sinovdan
  o‘tdi. Ruxsatsiz javoblarda boshqa maktab nomi yoki SQL tafsiloti chiqmagan.
- Yakuniy build va haqiqiy Chromium: chorak tanlash, dars qo‘shish, hafta
  takrorlari, ko‘chirishni ko‘rib tasdiqlash, chegaralangan hafta navigatsiyasi,
  yopilgan chorakdagi tarix/tugmalar, 1440/900/390/320 px jadval va nusxalash
  oynasi tekshirildi. Hafta o‘rtasida boshlanadigan chorakda to‘g‘ri mobil kun
  tanlandi. 61 darslik ro‘yxatning 50 qatorli ko‘rinishi, qolganini ochish va
  tasdiqlash o‘tdi. Kontakt/session maydoni, boshqa hostga so‘rov,
  local/sessionStorage yoki JS xatosi topilmadi. Faqat sun’iy ma’lumot ishlatildi.
- 014 migratsiyasi lokal dev bazada qo‘llandi. Mavjud o‘quvchi/vasiy, a’zolik,
  guruh/fan rejasi/o‘qituvchi tarixi, darslar, choraklar va audit sonlari hamda
  oldingi maydonlar mazmun xeshlari saqlandi. RESET bajarilmadi.

- Yakuniy `npm test`: **268/268**, 12 fayl, tashlab ketilgan test yo‘q.
  Dastlabki to‘liq ishga tushirishlarda eski import/MFA sinovlari hamda chorak
  parametriga moslanmagan bitta so‘rov xato berdi. So‘rov yangi majburiy
  `termId`ga moslandi; import/MFA holatlari alohida qayta sinovdan o‘tdi.
  Ularning dastlabki xatolari sababi qat’iy aniqlanmadi; timeout yoki himoya
  cheklovlari oshirilmadi. Yakuniy to‘liq sinovda ular ham muvaffaqiyatli o‘tdi.
  So‘nggi to‘liq natija 2026-10-13 10:01:28 UTC da boshlangan ishga tegishli.


## Fan nomlari bilan sodda Excel import — v1

**Excel orqali yuklash** oynasida sinf, chorak va amal sanalari tanlanadi.
`dars-jadvali-v1.xlsx` namunasining **Malumotlar** varag‘ida kunlar ustunlarda,
dars raqamlari qatorlarda turadi. Faqat fan nomlarini yozing; bo‘sh kataklarda
hech qanday amal bajarilmaydi va mavjud darslar o‘chirilmaydi.
5 kunlik tartibda juma, 6 kunlikda shanbagacha ustunlar chiqadi.
Har kuni 30 tagacha vaqt va butun faylda 180 tagacha fan katagi bor.
Qisqaroq kunda mavjud bo‘lmagan dars raqamiga fan qo‘yish xato beradi.

Vaqtlar sinfning amaldagi asosiy/alohida profilidan, o‘qituvchi fan rejasi yoki
guruhdagi amaldagi biriktiruvdan olinadi. Butun sinf uchun asosiy xona mavjud
bo‘lsa ishlatiladi; umumiy xona import oynasida ham tanlanadi. Guruhlarda xonani
aniq tanlang. Bir xil sxemaning barcha guruhlari mavjud va to‘liq biriktirilgan
bo‘lsa parallel darslar tayyorlanadi. Oldindan ko‘rishda bitta guruhni tanlab,
uni boshqa katak/vaqtda joylashtirish mumkin. Noaniq nom yoki yetishmaydigan
biriktiruv taxmin bilan to‘ldirilmaydi. Fan nomida katta/kichik harf, tashqi
bo‘shliqlar va o‘zbek apostrofi ko‘rinishlari normallashtiriladi; taxminiy
qidiruv qo‘llanmaydi.

Guruh/xona tanlovini o‘zgartirgach **Qayta tekshirish**, so‘ng **Tasdiqlab
saqlash** bosiladi. Bitta xato bo‘lsa ham barcha darslar saqlanmaydi. Preview
DBdagi ayni to‘qnashuv triggerlarini savepoint ichida bajaradi va sinov
yozuvlarini to‘liq qaytaradi. Tasdiqlashda manbalar va jadval qayta tekshiriladi;
eskirgan preview qayta tekshirishni talab qiladi. Aynan bir xil davr, manba,
o‘qituvchi, xona va haqiqiy vaqtdagi mavjud dars qayta yaratilmaydi. Bu boshqa
sinf orqali ko‘rinadigan yagona daraja darsiga ham tegishli. Boshqa mavjud
jadval yashirincha almashtirilmaydi.

Vaqt profili chorak ichida almashsa, dars tegishli davrlarga bo‘linadi va bitta
seriya sifatida saqlanadi. Fan/o‘qituvchi biriktiruvi tanlangan davrni to‘liq
qamramasa, import sanalarini mos davrga qisqartirish yoki biriktiruvni tayyorlash
kerak. Ta’til kalendari yoki avtomatik xona taqsimlash bu oqimga kirmaydi.

**Mavjud jadvalni Excelga olish** tanlangan boshlanish sanasidagi odatiy hafta
uchun fan nomlarini shu import formatida chiqaradi. Guruh/xona tanlovlari faylga
yashirincha kodlanmaydi; qayta importda ularni tekshiring. Bir katakdagi turli
fanlarni bitta fan nomi bilan ifodalab bo‘lmasa, eksport aniq xato bilan
rad etiladi; fanlardan biri tushirib qoldirilmaydi.

## Navbat va izoh maydonlari

Ovqatlanish/tanaffus navbati alohida smena bo‘lishi shart emas. Bir smena ichida
“1-navbat vaqt tartibi” va “2-navbat vaqt tartibi” kabi nomlar bilan alohida
sinflar tanlanadi. Asosiy smena tartibi mavjud bo‘lsa, yangi oyna odatda sinflarga
alohida tartib yaratishni taklif qiladi. Bitta sinfga bir davrda ikkita alohida
tartib berilmaydi. Vaqtni/tanaffusni tahrirlash keyingi darslarni avtomatik
suradi; umumiy jadvalda haqiqiy vaqtlar saqlanadi. O‘qituvchi/xona/o‘quvchi
bandligi navbatlar va smenalar orasida ham tekshiriladi.

Sabab/izoh maydonlari keng, kamida bir necha qatorli, fokus belgisi va mobilga
mos ko‘rinishga ega. Validatsiya va zarur sabab talablari saqlangan.

## Importning himoya chegaralari

Faqat direktor uchun: template, eksport, upload, current/preview, review,
confirm va cancel. Maktab, actor va sessiya serverdan olinadi. Preview faqat
shu sessiyaga tegishli, AES-GCM bilan alohida kontekstda shifrlangan va 30
daqiqada eskiradi. Asl fayl saqlanmaydi; upload bufferi oxirida tozalanadi.
Scope, egasi, sessiya, hash va expiry ustunlarini runtime UPDATE qila olmaydi.
Sinf va chorakning maktab bo‘yicha qo‘shma FKlari mavjud.

Mavjud qat’iy OOXML worker saqlanadi: 5 MiB yuklash, 50 MiB ochilgan arxiv,
512 entry, 128 MiB worker va 5 soniya; jadval varag‘ida sarlavha + 30 qator.
Formula, makros, tashqi havola, yashirin element, noma’lum ustun/varaq va
bajariladigan obyekt rad etiladi. Shared upload slots/tezlik limiti qo‘llanadi.
Nomlar HTML/formula/SQL sifatida bajarilmaydi. Parametrli Prisma so‘rovlari va
faqat doimiy matndan tashkil topgan savepoint buyruqlari ishlatiladi.

Saqlash va import yakuni bitta 10 soniyali tranzaksiyada, actor/session/school
qulflari va audit bilan bajariladi. Parallel/takroriy tasdiq bir ishni ikki
marta yaratmaydi. Auditga fayl mazmuni yoki shaxsiy kontaktlar ko‘chirilmaydi.
Jadval/preview/eksport ochiq katalog yoki brauzer localStoragega yozilmaydi.
Sahifa yangilanganda shu sessiyaning eng so‘nggi muddati tugamagan import
holati qayta olinadi.


## Sodda importning tekshiruv natijasi

2026-10-13, ushbu o‘zgarish uchun tekshirilgan holat:

- API va web build, TypeScript tekshiruvi muvaffaqiyatli.
- `npm audit --audit-level=high`: exit 0, **0 ta ma’lum zaiflik**.
  Bu mutlaq xavfsizlik yoki hali noma’lum zaifliklar yo‘qligi kafolati emas.
- Jadval importining **19/19** integratsion/xavfsizlik testi o‘tdi: butun sinf,
  ichki/daraja guruhlari, qo‘shimcha xonalar, bir smenadagi turli navbatlar,
  5/6 kunlik jadval, vaqt profili almashishi, 180 katak, takroriy/parallel
  tasdiq, audit xatosida qaytarish, eskirgan preview, boshqa sessiya/maktab
  IDsi, noto‘g‘ri rol/CSRF, xavfli XLSX va runtime ustun huquqlari.
- Oxirgi maqsadli ishga tushirish: **21/21** — yuqoridagi 19 test, mavjud
  5 000 qatorli guruh taqsimlash va 720 darsli chorak nusxalash. Qolgan
  223 direktor testi ushbu tanlovda bajarilmadi.
- Ikki yangi kunlarni nusxalash/sinxronlash yordamchi testi asosiy bosqichda
  o‘tdi. Umumiy runnerning asosiy bosqichi: **285 o‘tdi / 4 hajm testi
  keyingi bosqichlarga ajratildi** (12 fayl). Alohida 5 000 o‘qituvchili
  hajm testi ham o‘tdi, keyingi eski o‘quvchi hajm sinovi muvaffaqiyatsiz
  bo‘ldi; runner xatoni yashirmay to‘xtadi.
- **Qolgan muammo:** 5 000 yangi o‘quvchi + 5 000 vasiy + 200 qabulni
  tasdiqlash ushbu muhitda ba’zan 10 soniyalik tranzaksiya chegarasidan
  oshadi (Prisma P2028; kuzatilgan 10 933 ms). Alohida qayta sinovda
  o‘tgan holati bor, lekin yakuniy to‘liq `npm test` o‘tgan deb
  ko‘rsatilmaydi. O‘quvchi importi kodi va vaqt/hajm himoyalari
  o‘zgartirilmagan; xatoda tranzaksiya qaytariladi. Bu import
  unumdorligi masalasi alohida bartaraf qilinishi kerak.
- Haqiqiy Chromium: 1/2-navbat, tanaffusni o‘zgartirish, kunlarni
  sinxronlash/almashtirishni tasdiqlash/uzish, XLSX namuna/import/preview
  tiklash/tasdiq/eksport, guruh xonasi tanlovi va keng sabab maydoni.
  **1440/900/390/320 px**: gorizontal chiqib ketish va JS xatosi yo‘q;
  tekshirilgan oqimda ortiqcha kontakt/auth maydoni, tashqi so‘rov yoki
  local/sessionStorage yozuvi yo‘q. Faqat sun’iy fixture ishlatilgan.
- 015 migratsiyasi lokal DEVga qo‘llanib, mavjud biznes/audit yozuvlari
  to‘liq maydonlar bo‘yicha oldingi/keyingi xesh va son bilan solishtirildi:
  o‘zgarmagan. Bu boshqa muhitdagi migratsiya yoki production deploy
  tekshirildi degani emas.

Test runner katta to‘rtta hajm sinovini ketma-ket, yangi jarayonlarda
ishga tushiradi; barcha testlar hisoblanadi, bitta xato yoki bajarilmagan
test muvaffaqiyatni bloklaydi. Assertionlar, test/worker/tranzaksiya
chegaralari oshirilmagan. TESTdagi TRUNCATE fixture bilan fon expiry
tozalashining raqobatini oldini olish uchun faqat test ilovasida fon
taymerlari to‘xtatiladi. So‘rov paytidagi expiry tekshiruvi va explicit
cleanup testlari saqlangan; ishlab turgan ilova taymerlari o‘zgarmagan.


## Ixcham vaqt kartalari va navbat tanlovi — 2026-10-14

Chekbokslar faqat jadval formasida 16 px: umumiy inputning 43 px minimal
balandligi va to‘liq kengligi endi ularga qo‘llanmaydi. Yozuv belgi yonida
turadi; boshqa bo‘limlarning input/chekboks uslubi o‘zgarmagan.

**Dars smenasi** sinfning haqiqiy o‘qish smenasi. **2-navbat** tanaffus yoki
ovqatlanish tartibi bo‘lib, 1-smena ichida ham yaratiladi. Vaqt kartasidagi
**Keyingi navbat** o‘sha dars smenasida yangi forma ochadi. Tanlangan davrda
boshqa alohida profilga biriktirilgan sinflar ajratiladi; qolgan sinflar
tanlash uchun chiqadi. Asosiy umumiy profil sinflarni band hisoblamaydi.
Qaysi sinflar boshqa profilga biriktirilgani va tanlov bo‘shligining sababi
ko‘rsatiladi. Sinflarning haqiqiy smenasi yashirincha almashtirilmaydi.

Kartalarda nom, holat, smena, sinf belgilari, davr va darslar soni ixcham
ko‘rinadi. Tahrirlash va **olib tashlash** ikonlarida nom/tooltip bor.

**Olib tashlash** sabab va versiyani talab qiladi; faqat direktor,
serverdagi sessiya/CSRF/maktab tekshiruvlari bilan bajariladi. Kelgusi
haqiqiy dars bog‘langan kartani olib tashlash bloklanadi. Boshqa profilga
yozilgan umumiy daraja darsi uchun kerakli asosiy qamrovni yo‘qotish ham
DB tomonidan rad etiladi. Bo‘sh kartaning kelgusi davri bugundan (kelgusi
karta bo‘lsa boshlanish sanasidan) yakunlanadi, shundan keyin yangi profil
shu sinflar/davr uchun ochilishi mumkin. Oldindan yopilgan kartaning
davri o‘zgartirilmaydi.

`BellScheduleRemoval` — faqat ro‘yxatdan olib tashlash belgisi. Vaqt
tartibi, slotlar, sinf bog‘lanishlari, oldingi darslar va audit yozuvlari
o‘chirilmaydi; oldingi haftalar va dars tafsilotlari ko‘riladi. Marker
faqat yopilgan/bekor qilingan profilga yoziladi. Runtime markerlarni
tahrirlay/o‘chira olmaydi. Davr yakuni, marker va audit bitta tranzaksiyada;
audit xatosi bo‘lsa hammasi qaytariladi. Takroriy/parallel tasdiq dublikat
audit yaratmaydi. 016 migratsiyasi yangi jadval/guard qo‘shadi, mavjud
biznes yozuvlarini yangilamaydi.

Ushbu bosqich tekshiruvlari:

- 8 yangi kartani olib tashlash integratsion/xavfsizlik testi muvaffaqiyatli:
  bo‘sh karta/qayta yaratish, sinf qamrovi, haqiqiy kelgusi dars, bekor
  qilingan karta, boshqa profildagi daraja darsining asosiy qamrovi,
  atomar audit/rollback, barcha boshqa rollar/CSRF/foreign ID, immutable
  runtime marker huquqlari va parallel takroriy tasdiq.
- 12 yordamchi/xavfsiz xato klassifikatsiyasi testi o‘tdi (shu jumladan
  3 yangi sinf tanlovi/davr/smena testi).
- Kengaytirilgan jadval/import tanlovi: 53 o‘tdi, mavjud parallel guruhning
  o‘qituvchisiz biriktiruvi testi 20 soniyalik limitga urildi. Yakuniy
  alohida tekshiruv: **9/9** — 8 yangi test va o‘sha muvaffaqiyatsiz
  import testi; vaqt/worker/transaction limitlari o‘zgarmagan.
- API/web build va yakuniy TypeScript tekshiruvi o‘tdi. Ushbu bosqichda
  to‘liq umumiy `npm test` qayta bajarilmadi; yuqoridagi 5 000 o‘quvchi
  hajm sinovi cheklovi ushbu o‘zgarish bilan bartaraf qilindi deyilmaydi.
- Haqiqiy Chromium: 16 px chekboks, 1-smenadagi qolgan sinflardan 2-navbat,
  haqiqiy 2-smenadagi sinf, sabab bilan faol/yopilgan kartani olib tashlash.
  1440/390/320 px: overflow, JS xatosi, tekshirilgan javoblarda shaxsiy
  maydon, tashqi so‘rov va local/sessionStorage yozuvi kuzatilmadi.
  Sun’iy ma’lumot ishlatilgan; haqiqiy maktab bazasi ko‘chirilmagan.
- 016 lokal DEV migratsiyasidan oldin/keyin mavjud o‘quvchi, vasiy,
  sinf/guruh, vaqt, dars va audit yozuvlari to‘liq maydonlar xeshi/soni
  bilan solishtirildi: o‘zgarmagan. Bu production deploy tasdig‘i emas.

2026-10-14 yangilanish: oldingi 5 000 yangi o‘quvchi importi
[unumdorlik tuzatishidan](OQUVCHI-IMPORT-UNUMDORLIGI.md) so‘ng hajm sinovidan
o‘tdi; 10 soniyalik tranzaksiya chegarasi saqlangan. 720 darsli chorak
nusxalashning maqsadli sinovi ham o‘tdi. Umumiy suite esa 5 000 mavjud
o‘quvchini guruhlarga taqsimlashning alohida vaqt muammosi sabab hali yashil emas.

2026-10-15 yakuni: [guruh/import unumdorligi tuzatishida](GURUH-IMPORT-UNUMDORLIGI.md)
5 000 guruh biriktirish muammosi va o‘quvchi counterining qolgan xarajati
kamaytirildi. Umumiy `npm test` **313/313**, jumladan 720 darsli chorak
nusxalash; o‘tkazilmagan test qolmadi. Oldingi sanalardagi xatolar yuqorida
tarixiy natijalar sifatida saqlangan.
