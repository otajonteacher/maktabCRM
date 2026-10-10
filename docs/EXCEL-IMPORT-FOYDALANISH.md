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

## O‘qituvchi faylini tayyorlash

1. **Xodimlar → Excel namunasini olish** orqali `oqituvchilar-v1.xlsx`ni oling.
2. Faqat **Malumotlar** varag‘ini to‘ldiring. Yoriqnoma va Namuna varaqlarini o‘chirmang; Namuna import qilinmaydi.
3. Yetti ustun nomini o‘zgartirmang. Qo‘shimcha/yashirin ustun, qator yoki varaq qo‘shmang.
4. Kataklar **Text / Текст** formatida bo‘lsin. Ichki raqam va fan kodi matn sifatida yoziladi: `00002` va `00` boshlang‘ich nollarini saqlaydi. Telefon `+998901234567`, sana `2026-09-01` matni bo‘lishi mumkin. Bir nechta fan kodi `00;01` kabi nuqtali vergul bilan yoziladi.
5. Fan kodlari CRMdagi faol fanlarga mos bo‘lsin. Xodim raqami faylda yoki bazada takrorlanmasin. Sana haqiqiy YYYY-MM-DD bo‘lsin.
6. Oddiy `.xlsx` sifatida saqlang. `.xls`, `.xlsm`, CSV, formula, makros, tashqi havola, chizma va qo‘shimcha obyektlar qabul qilinmaydi.

Yangi shablon ochilganda **Malumotlar** varag‘i tanlanadi. Ro‘yxatingizni adashib **Namuna**ga yozgan bo‘lsangiz, sarlavhasiz ma’lumot qatorlarini nusxalab, **Malumotlar → A2**ga qiymatlar sifatida joylang. Birinchi satrdagi ustun nomlarini saqlang. Malumotlar bo‘sh bo‘lsa, tizim aynan shu sababni va Namuna import qilinmasligini ko‘rsatadi; undan qatorlarni avtomatik olib saqlamaydi. Excel qo‘shadigan tanish xizmat metama’lumotlari endi tekshiruvni to‘sib qo‘ymaydi; xavfli yoki noma’lum kengaytmalar rad etiladi.

Excelda filtrni o‘chirgan bo‘lsangiz ham, dastur filtr diapazonining ichki xizmat nomini saqlab qolishi mumkin. 2026-10-10 moslik tuzatishi bu aniq lokal yozuvni tekshirib olib tashlaydi; kataklarni qayta to‘ldirish shart emas. Faol filtr va yashirilgan satrlar qabul qilinmaydi: **Данные → Фильтр**ni o‘chirib, barcha satr/ustunlarni oching. Tuzatishdan oldingi versiyada xato qolsa, yangi shablonning Malumotlar varag‘iga ma’lumotlarni **qiymatlar sifatida** ko‘chirish ichki xizmat yozuvini olib o‘tmaydi.

## O‘quvchi faylini tayyorlash

1. **O‘quvchilar** sahifasida o‘quv yilini tanlang; sinflar shu yilga tegishli bo‘lsin. **Excel namunasini olish** orqali `oquvchilar-v1.xlsx`ni oling.
2. **Malumotlar** varag‘idagi sakkiz ustun tartibini saqlang: `oquvchi_raqami`, `familiya`, `ism`, `ota_ismi`, `tugilgan_sana`, `jins`, `sinf_kodi`, `qabul_sana`.
3. Barcha kataklar matn bo‘lsin. Raqam maktabda va faylda yagona, familiya/ism majburiy, otasining ismi ixtiyoriy. Sana YYYY-MM-DD; jins `OGIL`, `QIZ` yoki bo‘sh.
4. Sinfga hozir qabul qilmoqchi bo‘lsangiz `sinf_kodi`, `qabul_sana` va tug‘ilgan sanani to‘ldiring. Sinf kodi tanlangan yilning faol sinfi kodi bilan aynan mos bo‘lsin; sinf sig‘imi yetishi kerak. Qabul sanasi kelajakda bo‘lmasligi va yil chegaralariga mos bo‘lishi talab qilinadi.
5. Faqat kartani ochmoqchi bo‘lsangiz `sinf_kodi` va `qabul_sana`ni ikkalasini bo‘sh qoldiring. Karta **Qabulga tayyor** holatda saqlanadi, keyin kartadan sinfga biriktirasiz.
6. Namuna import qilinmaydi; formulalar, makroslar yoki qo‘shimcha obyektlar qo‘shmang. Vasiy, telefon, parol yoki login uchun ustun qo‘shmang: vasiy kartasi va direktor tasdig‘i alohida bajariladi.

Tekshirilgan ishda uning o‘quv yili ko‘rsatiladi. Yuqoridagi yil tanlovini keyin almashtirish eski preview yilini o‘zgartirmaydi; boshqa yil uchun qayta tekshiring. [Sinf tarixi va vasiy qoidalari](OQUVCHILAR-TEKSHIRUV.md).

## Tekshirish va saqlash

1. Faylni tanlang → **Tekshirish**.
2. Server ZIP/XML, ruxsatli qismlar, kataklar, sanalar, sinf/fanlar, sig‘im va dublikatlarni tekshiradi. Fayl nomi yoki brauzer cheklovi himoya o‘rniga olinmaydi.
3. Tuzilma xatosida yangi namuna asosida to‘ldiring; qator xatosida ko‘rsatilgan satr/ustunni tuzating. Birorta xato qolsa saqlash yopiq.
4. Previewni ko‘rib → **Tasdiqlab saqlash**. Preview 30 daqiqa va uni yaratgan direktor sessiyasiga tegishli.
5. Yakuniy qabul sonini ko‘ring. Aloqa uzilsa sahifani ochib shu import natijasini tekshiring; faylni ko‘r-ko‘rona takror yubormang.

Limitlar: 5 MiB yuklash, 50 MiB ochilgan arxiv, 5 000 qator, 5 soniyalik cheklangan worker; 15 daqiqada 5 tekshirish. Makros/formula/tashqi resurs bajarilmaydi. Original fayl saqlanmaydi yoki qayta yuklab berilmaydi; tekshiruvdan so‘ng xotira bufferi tozalanadi. Faqat tekshirilgan qatorlar vaqtincha shifrlangan previewda bo‘ladi. Akkaunt, login, parol yoki huquq import qilinmaydi.

Import xavfsizligi [EXCEL-IMPORT.md](EXCEL-IMPORT.md) va [XAVFSIZLIK.md](XAVFSIZLIK.md) bo‘yicha sinovdan o‘tkaziladi. Bu malware imzo skaneri emas; dependency yangilanishlari, server himoyasi va monitoring zarur.
