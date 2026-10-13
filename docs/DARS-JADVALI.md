# Dars jadvali — 22 band bo‘yicha implementatsiya

Dars jadvali direktorning `/dashboard/schedule` sahifasida. Hozir bitta maktab
bazasi ishlaydi; kelajakdagi filiallar alohida baza/nusxa bo‘ladi.
Davomat va baholash jurnali keyingi bosqich: ular uchun hozir soxta havola yo‘q.

## Foydalanish

1. O‘quv yili, fan, xona, sinf, o‘qituvchi va fan rejasi/guruhni tayyorlang.
2. **Vaqt tartibi → Yangi vaqt tartibi**: smena, 5/6 kun, boshlanish va tugash
   sanalari. Tez tayyorlashda darslar soni, birinchi dars, davomiylik va tanaffus
   belgilanadi; kun tablarida alohida vaqt va qatorlarni o‘zgartirish mumkin.
   Masalan 9 ta vaqt, shanbada oxirgi uchta vaqtni olib tashlab 6 ta qoldirish.
   Boshlanish, tugash va darsdan keyingi tanaffusni qo‘lda o‘zgartiring: faqat
   shu kundagi keyingi darslar o‘z davomiyligi/tanaffusini saqlab suriladi.
   Shu kun vaqtlarini boshqa kunlarga nusxalash alohida tugma bilan bajariladi.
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
