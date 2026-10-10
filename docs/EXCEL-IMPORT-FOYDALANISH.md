# O‘qituvchi va o‘quvchilarni Excel orqali import qilish

Importni direktor **Xodimlar** yoki **O‘quvchilar** sahifasida bajaradi. ClamAV, antivirus bazasi, Docker scanner yoki pullik tashqi xizmat talab qilinmaydi. Server XLSXni qat’iy tekshiradi, faqat matn qiymatlarini oladi va direktor tasdig‘idan keyin saqlaydi.

## Mavjud ilovani yangilash

Yangi o‘zgarish main’ga birlashtirilgach, ishlayotgan CMD’da Ctrl+C. Mavjud loyiha papkasida:

```cmd
cd /d D:\maktabCRM
git pull --ff-only
npm ci
npm run db:generate
npm run db:migrate
npm run dev
```

O‘quvchi moduli yangi migratsiyani talab qiladi. `.env`, bazani yoki direktorni qayta yaratmang. Mavjud checkoutda lockfile o‘zgarmagan bo‘lsa `npm ci`ni takrorlash shart emas; toza checkoutda kerak.

Amaldagi `npm run dev` Prisma clientni avval avtomatik generatsiya qiladi. Eski versiyada `npm ci`dan keyin client topilmasa, yuqoridagi `npm run db:generate`ni alohida bajaring.

Faqat 2026-10-10 dagi Excel eksporti/bezagi yangilanishi uchun yangi paket yoki migratsiya yo‘q. Oldingi migratsiyalar qo‘llangan bo‘lsa, Ctrl+C → `git switch main` → `git pull --ff-only` → `npm run dev` yetarli.

## Excel ko‘rinishi va eksport

Ilovadan olingan amaldagi o‘qituvchi v1 va o‘quvchi v3 namunalarida sarlavha ko‘k, yozuv oq/qalin, ustun kengliklari ma’lumotga mos. Birinchi qator qotirilgan; tayyor ma’lumot qatorlarida yupqa chegaralar va navbatma-navbat och fon bor. Bo‘sh **Malumotlar** varag‘iga ma’lumotni A2 dan kiriting. Ustunlarning standart formati matn bo‘lib qoladi: sanalar, telefonlar va boshlang‘ich nollar avtomatik formula yoki raqamga aylantirilmaydi. Boshqa fayldan ko‘chirayotganda **qiymatlar sifatida** joylang va matn formatini saqlang.

O‘quvchilar sahifasidagi **Qidirish** yonida Excel va yuklab olish belgili tugma bor. U filtr va sahifadan qat’i nazar maktabning barcha kartalarini amaldagi vasiylari bilan yuklaydi. [Eksport yo‘riqnomasi](OQUVCHILAR-EKSPORT.md). Eksportdagi 21 ta o‘qish uchun qulay ustun importdagi 16 ustunli v3 shabloniga mos emas; import uchun **Excel namunasini olish** tugmasidan foydalaning.

## O‘qituvchi faylini tayyorlash

1. **Xodimlar → Excel namunasini olish** orqali `oqituvchilar-v1.xlsx`ni oling.
2. Faqat **Malumotlar** varag‘ini to‘ldiring. Yoriqnoma va Namuna varaqlarini o‘chirmang; Namuna import qilinmaydi.
3. Yetti ustun nomini o‘zgartirmang. Qo‘shimcha/yashirin ustun, qator yoki varaq qo‘shmang.
4. Kataklar **Text / Текст** formatida bo‘lsin. Ichki raqam va fan kodi matn sifatida yoziladi: `00002` va `00` boshlang‘ich nollarini saqlaydi. Telefon `+998901234567`, sana `2026-09-01` matni bo‘lishi mumkin. Bir nechta fan kodi `00;01` kabi nuqtali vergul bilan yoziladi.
5. Fan kodlari CRMdagi faol fanlarga mos bo‘lsin. Xodim raqami faylda yoki bazada takrorlanmasin. Sana haqiqiy YYYY-MM-DD bo‘lsin.
6. Oddiy `.xlsx` sifatida saqlang. `.xls`, `.xlsm`, CSV, formula, makros, tashqi havola, chizma va qo‘shimcha obyektlar qabul qilinmaydi.

Yangi shablon ochilganda **Malumotlar** varag‘i tanlanadi. Ro‘yxatingizni adashib **Namuna**ga yozgan bo‘lsangiz, sarlavhasiz ma’lumot qatorlarini nusxalab, **Malumotlar → A2**ga qiymatlar sifatida joylang. Birinchi satrdagi ustun nomlarini saqlang. Malumotlar bo‘sh bo‘lsa, tizim aynan shu sababni va Namuna import qilinmasligini ko‘rsatadi; undan qatorlarni avtomatik olib saqlamaydi. Excel qo‘shadigan tanish xizmat metama’lumotlari endi tekshiruvni to‘sib qo‘ymaydi; xavfli yoki noma’lum kengaytmalar rad etiladi.

Excelda filtrni o‘chirgan bo‘lsangiz ham, dastur filtr diapazonining ichki xizmat nomini saqlab qolishi mumkin. 2026-10-10 moslik tuzatishi bu aniq lokal yozuvni tekshirib olib tashlaydi; kataklarni qayta to‘ldirish shart emas. Faol filtr va yashirilgan satrlar qabul qilinmaydi: **Данные → Фильтр**ni o‘chirib, barcha satr/ustunlarni oching. Tuzatishdan oldingi versiyada xato qolsa, yangi shablonning Malumotlar varag‘iga ma’lumotlarni **qiymatlar sifatida** ko‘chirish ichki xizmat yozuvini olib o‘tmaydi.

## O‘quvchi va bitta ota-ona/vasiy faylini tayyorlash

1. **O‘quvchilar** sahifasida o‘quv yilini va **Import rejimi**ni tanlang. **Excel namunasini olish** orqali yangi `oquvchilar-v3.xlsx`ni oling. Eski v1/v2 fayldagi dastlabki sakkiz ustunni yangi shablonning **Malumotlar** varag‘iga qiymatlar sifatida ko‘chirishingiz mumkin; vasiy ustunlarini ham to‘ldiring. Eski v1/v2 shablon bu oqimda qabul qilinmaydi. Yangi kartalar uchun A ustunidagi raqamlarni bo‘shating; mavjud kartaga vasiy qo‘shishda ularni saqlang.
2. Ustunlar tartibini o‘zgartirmang:

| O‘quvchi ustunlari — A–H | Vasiy ustunlari — I–P |
|---|---|
| `oquvchi_raqami` | `vasiy_familiya` |
| `familiya` | `vasiy_ism` |
| `ism` | `vasiy_ota_ismi` |
| `ota_ismi` | `vasiy_qarindoshligi` |
| `tugilgan_sana` | `vasiy_telefon` |
| `jins` | `vasiy_qoshimcha_telefon` |
| `sinf_kodi` | `vasiy_email` |
| `qabul_sana` | `vasiy_telegram` |

3. Barcha kataklar matn bo‘lsin. Yangi kartalarda `oquvchi_raqami` bo‘sh bo‘lsin; mavjud kartalarga vasiy qo‘shishda kartaning raqami yoziladi va faylda takrorlanmasin. Familiya/ism majburiy, otasining ismi ixtiyoriy. Sanalar YYYY-MM-DD; jins `OGIL`, `QIZ` yoki bo‘sh.
4. Vasiy familiyasi, ismi, qarindoshligi (`OTA`, `ONA`, `VASIY`) va asosiy telefoni majburiy. Telefon `+` va 8–15 raqamdan iborat xalqaro formatda yoziladi, bo‘sh joysiz. Vasiy otasining ismi, qo‘shimcha telefon, email va Telegram ixtiyoriy: ma’lumot bo‘lmasa katakni **bo‘sh** qoldiring; «Kiritilmagan» yoki «Ulanmagan» deb yozmang. Telegram faqat `@username`; URL, bot tokeni yoki chat IDsi kiritilmaydi. Manzil saqlanishi botga ulanish va xabar olish roziligini bermaydi.
5. **Yangi o‘quvchilar va vasiylari** rejimida `oquvchi_raqami` ustunini bo‘sh qoldiring. Tasdiqlab saqlashda baza `MAKTAB1`, `MAKTAB2` tartibida doimiy raqam beradi. Hisoblagich barcha mavjud, shu jumladan bitirgan va chiqarilgan kartalarning eng katta MAKTAB raqamidan davom etadi. Raqam tahrirlanmaydi, yilda qayta boshlanmaydi va boshqa o‘quvchiga berilmaydi. Sinfga qabul uchun `sinf_kodi`, `qabul_sana` va tug‘ilgan sanani to‘ldiring. Sinf tanlangan yilning faol sinfi, qabul sanasi esa shu yil chegaralarida va kelajakda bo‘lmagan sana bo‘lsin. Faqat kartani ochish uchun sinf kodi va qabul sanasini ikkalasini bo‘sh qoldiring. O‘quvchi va vasiy bir tranzaksiyada saqlanadi.
6. **Mavjud o‘quvchilarga vasiy qo‘shish** rejimini avval import qilingan o‘quvchilar uchun tanlang. O‘quvchi raqami o‘zgarmasin; F.I.Sh., tug‘ilgan sana va jins kartaga mos bo‘lsin. Sinf kodi/qabul sanasi bu rejimda o‘qilmaydi va tarixga tegilmaydi. Yangi o‘quvchi kartasi yaratilmaydi. Karta vasiysiz bo‘lsa bitta vasiy qo‘shiladi; aynan shu vasiy mavjud bo‘lsa **o‘zgarishsiz** hisoblanadi. Boshqa yoki farqli vasiy mavjud bo‘lsa xato beriladi: import uni avtomatik almashtirmaydi. Tahrirni o‘quvchi kartasida bajaring.
7. Namuna import qilinmaydi. Formulalar, makroslar, yashirin qatorlar, ortiqcha ustunlar yoki qo‘shimcha obyektlar qo‘shmang. Login, parol, akkaunt yoki huquqlar bu faylga kirmaydi. Importdan oldin filtrni o‘chirib, barcha satrlarni oching.

Tekshirilgan ishda uning o‘quv yili va rejimi ko‘rsatiladi. Keyingi tanlovlar eski ishning yilini/rejimini o‘zgartirmaydi. Import oldindan ko‘rishida o‘quvchi maydonlari va vasiy kiritilgani ko‘rinadi; vasiy kontaktlari qaytarilmaydi. Saqlangach **Karta → Ota-ona / vasiy**da kontaktlar ko‘rinadi. Bir fayldagi bir xil telefonlar avtomatik shaxs/bog‘lanishga birlashtirilmaydi; mavjud vasiyni qayta ishlatish kartadan direktorning aniq tanlovi bilan amalga oshadi.

## Tekshirish va saqlash

1. Faylni tanlang → **Tekshirish**.
2. Server ZIP/XML, ruxsatli qismlar, kataklar, sanalar, sinf/fanlar, sig‘im va dublikatlarni tekshiradi. Fayl nomi yoki brauzer cheklovi himoya o‘rniga olinmaydi.
3. Tuzilma xatosida yangi namuna asosida to‘ldiring; qator xatosida ko‘rsatilgan satr/ustunni tuzating. Birorta xato qolsa saqlash yopiq.
4. Previewni ko‘rib → **Tasdiqlab saqlash**. Preview 30 daqiqa va uni yaratgan direktor sessiyasiga tegishli.
5. Yakuniy qabul sonini ko‘ring. Aloqa uzilsa sahifani ochib shu import natijasini tekshiring; faylni ko‘r-ko‘rona takror yubormang.

Limitlar: 5 MiB yuklash, 50 MiB ochilgan arxiv, 5 000 qator, 5 soniyalik cheklangan worker; 15 daqiqada 5 tekshirish. Makros/formula/tashqi resurs bajarilmaydi. Original fayl saqlanmaydi yoki qayta yuklab berilmaydi; tekshiruvdan so‘ng xotira bufferi tozalanadi. Faqat tekshirilgan qatorlar vaqtincha shifrlangan previewda bo‘ladi. Akkaunt, login, parol yoki huquq import qilinmaydi.

Import xavfsizligi [EXCEL-IMPORT.md](EXCEL-IMPORT.md) va [XAVFSIZLIK.md](XAVFSIZLIK.md) bo‘yicha sinovdan o‘tkaziladi. Bu malware imzo skaneri emas; dependency yangilanishlari, server himoyasi va monitoring zarur.

Bir xil yangi kartalar importini qayta tasdiqlash ayni natijani qaytaradi. Tasdiqlangan bir xil qatorlar to‘plamini yangi import ishi sifatida qayta yuborish rad etiladi; bu qayd oldindan ko‘rishning 30 daqiqalik muddati tugagach ham saqlanadi. Tekshirish yoki bekor qilish hali o‘quvchi raqamini ajratmaydi.


## Guruhlarga taqsimlash — v2

**Guruhlar** bo‘limida o‘quv yili va sxemani tanlang; guruhlarni avval yarating. Shu sxemaning Excel namunasini oling: `guruhlar-v2.xlsx`, `Malumotlar` varag‘i, `oquvchi_raqami`, `familiya`, `ism`, `otasining_ismi`, `guruh_kodi` ustunlari. Barcha qiymatlar matn. F.I.Sh. kartadagi yozuvga mos bo‘lsin; otasining ismi kartada bo‘sh bo‘lsa shu katak ham bo‘sh qoladi. Sanalar yozilmaydi: guruhdagi davr olinadi. Guruh boshlanishi kelajakda bo‘lmasin, o‘quvchining sinf/reja/o‘qituvchi davri guruh davrini qamrasin. Eski v1 namunasini ishlatmang. Raqam/kod mavjud bo‘lishi shart; bu oqim yangi o‘quvchi/guruh yaratmaydi va ichki raqamni o‘zgartirmaydi.

Faylni tekshiring, barcha xatolarni tuzating, keyin taqsimlashni tasdiqlang. Bitta xato bo‘lsa ham hech bir qator saqlanmaydi. Bir xil a’zolik qayta import qilinsa dublikat yaratilmaydi. Boshqa guruhga ko‘chirish uchun jadvaldagi alohida **Ko‘chirish** amali va sabab ishlatiladi. 5 MiB/5 000 qator, 30 daqiqalik preview, matn/ZIP/XML va vakolat himoyalari amal qiladi. [To‘liq yo‘riqnoma va cheklovlar](GURUHLAR-TEKSHIRUV.md).

### Guruhlar uchun eksportdan import tayyorlash

Sinf va daraja guruhlaridagi taqsimlash sarlavhasining Excel/yuklash ikoni sxemadagi barcha manba sinflar o‘quvchilarini oladi. Jadvaldagi **Yakunlash**dan keyingi ikon esa ayni jadval va qidiruv bo‘yicha barcha sahifalarni oladi. Har ikkisi `guruhlar-v2.xlsx` bilan bir xil besh ustun va markerda; `Malumotlar` varag‘idagi F.I.Sh./raqam tayyor. Biriktirilmagan qatorlar `guruh_kodi`ni tegishli mavjud guruh kodi bilan to‘ldiring; sanalarni qo‘shmang. Boshqa guruhga ko‘chirish Excel orqali yashirin bajarilmaydi. Eksport 5000 qatorgacha, vasiy ma’lumoti yoki tug‘ilgan sanani chiqarmaydi. 8 qatorli ko‘rinish yoki sahifalash eksportni qisqartirmaydi.
