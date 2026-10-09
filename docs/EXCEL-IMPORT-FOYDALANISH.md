# O‘qituvchilarni Excel orqali import qilish

Importni direktor **Xodimlar** sahifasida bajaradi. ClamAV, antivirus bazasi, Docker scanner yoki pullik tashqi xizmat talab qilinmaydi. Server XLSXni qat’iy tekshiradi, faqat matn qiymatlarini oladi va direktor tasdig‘idan keyin saqlaydi.

## Mavjud ilovani yangilash

Yangi o‘zgarish main’ga birlashtirilgach, ishlayotgan CMD’da Ctrl+C. Mavjud loyiha papkasida:

```cmd
cd /d D:\maktabCRM
git pull --ff-only
npm ci
npm run db:generate
npm run dev
```

Bu tuzatishda yangi migratsiya yo‘q. Oldingi xodimlar migratsiyalari hali qo‘llanmagan bo‘lsa, devdan oldin `npm run db:migrate` ham bajaring. `.env`, bazani yoki direktorni qayta yaratmang.

Amaldagi `npm run dev` Prisma clientni avval avtomatik generatsiya qiladi. Eski versiyada `npm ci`dan keyin client topilmasa, yuqoridagi `npm run db:generate`ni alohida bajaring.

## Faylni tayyorlash

1. **Xodimlar → Excel namunasini olish** orqali `oqituvchilar-v1.xlsx`ni oling.
2. Faqat **Malumotlar** varag‘ini to‘ldiring. Yoriqnoma va Namuna varaqlarini o‘chirmang; Namuna import qilinmaydi.
3. Yetti ustun nomini o‘zgartirmang. Qo‘shimcha/yashirin ustun, qator yoki varaq qo‘shmang.
4. Kataklar **Text / Текст** formatida bo‘lsin. Ichki raqam va fan kodi matn sifatida yoziladi: `00002` va `00` boshlang‘ich nollarini saqlaydi. Telefon `+998901234567`, sana `2026-09-01` matni bo‘lishi mumkin. Bir nechta fan kodi `00;01` kabi nuqtali vergul bilan yoziladi.
5. Fan kodlari CRMdagi faol fanlarga mos bo‘lsin. Xodim raqami faylda yoki bazada takrorlanmasin. Sana haqiqiy YYYY-MM-DD bo‘lsin.
6. Oddiy `.xlsx` sifatida saqlang. `.xls`, `.xlsm`, CSV, formula, makros, tashqi havola, chizma va qo‘shimcha obyektlar qabul qilinmaydi.

Yangi shablon ochilganda **Malumotlar** varag‘i tanlanadi. Ro‘yxatingizni adashib **Namuna**ga yozgan bo‘lsangiz, sarlavhasiz ma’lumot qatorlarini nusxalab, **Malumotlar → A2**ga qiymatlar sifatida joylang. Birinchi satrdagi ustun nomlarini saqlang. Malumotlar bo‘sh bo‘lsa, tizim aynan shu sababni va Namuna import qilinmasligini ko‘rsatadi; undan qatorlarni avtomatik olib saqlamaydi. Excel qo‘shadigan tanish xizmat metama’lumotlari endi tekshiruvni to‘sib qo‘ymaydi; xavfli yoki noma’lum kengaytmalar rad etiladi.

## Tekshirish va saqlash

1. Faylni tanlang → **Tekshirish**.
2. Server ZIP/XML, ruxsatli qismlar, kataklar, sanalar, fanlar va dublikatlarni tekshiradi. Fayl nomi yoki brauzer cheklovi himoya o‘rniga olinmaydi.
3. Tuzilma xatosida yangi namuna asosida to‘ldiring; qator xatosida ko‘rsatilgan satr/ustunni tuzating. Birorta xato qolsa saqlash yopiq.
4. Previewni ko‘rib → **Tasdiqlab saqlash**. Preview 30 daqiqa va uni yaratgan direktor sessiyasiga tegishli.
5. Yakuniy qabul sonini ko‘ring. Aloqa uzilsa sahifani ochib shu import natijasini tekshiring; faylni ko‘r-ko‘rona takror yubormang.

Limitlar: 5 MiB yuklash, 50 MiB ochilgan arxiv, 5 000 qator, 5 soniyalik cheklangan worker; 15 daqiqada 5 tekshirish. Makros/formula/tashqi resurs bajarilmaydi. Original fayl saqlanmaydi yoki qayta yuklab berilmaydi; tekshiruvdan so‘ng xotira bufferi tozalanadi. Faqat tekshirilgan qatorlar vaqtincha shifrlangan previewda bo‘ladi. Akkaunt, login, parol yoki huquq import qilinmaydi.

Import xavfsizligi [EXCEL-IMPORT.md](EXCEL-IMPORT.md) va [XAVFSIZLIK.md](XAVFSIZLIK.md) bo‘yicha sinovdan o‘tkaziladi. Bu malware imzo skaneri emas; dependency yangilanishlari, server himoyasi va monitoring zarur.
