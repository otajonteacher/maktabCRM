# Ota-onalar va vasiylar

`O‘quvchilar → Ota-onalar` bo‘limida ro‘yxat, profil, yangi yozuv,
farzand bog‘lanishi, kabinet, xabar, birlashtirish va XLSX eksport bor.
Ko‘rinish foydalanuvchi bergan uchta namuna asosida tayyorlangan.
Ro‘yxatda 25 yozuv ko‘rsatiladi; qidiruv serverga POST bilan yuboriladi.
Shaxsiy qidiruv matni URL yoki brauzer saqlash joyiga yozilmaydi.

## Rollar

| Rol | Qamrov |
| --- | --- |
| Direktor / maktab administratori | To‘liq ro‘yxat, profil, boshqarish, kabinet, xabar, birlashtirish, eksport |
| Buxgalter | Ota-ona identifikatori, ismi va moliya xulosasi; aloqa, farzandlar, baholar, kabinet va xabarnomalar berilmaydi |
| Amaldagi sinf rahbari | Faqat faol yildagi o‘z sinfi ota-onalarining ismi va telefoni; profil va boshqarish berilmaydi |
| Boshqa o‘qituvchi, yordamchi, o‘quvchi, ota-ona | Xodimlar ota-onalar bazasiga ruxsat yo‘q |

Filtrlar, hisoblagich, qidiruv va eksport ham shu qoidalarga bo‘ysunadi.
Buxgalterga yashirilgan telefon, kabinet yoki farzand ma’lumotini filtr orqali
bilvosita aniqlashga ham ruxsat berilmaydi. Menyuni yashirish serverdagi
ruxsat tekshiruvining o‘rnini bosmaydi.

## Yozuv va farzandlar

- `par0001` kabi kodni himoyalangan maktab hisoblagichi beradi. Kod
  tahrirlanmaydi, o‘chirilgan yoki birlashtirilgan kod qayta ishlatilmaydi.
- Yangi kontakt yaratishda normalizatsiyalangan asosiy telefon takrorlanmaydi.
  O‘quvchi yaratishning ikkala shakli va ikkala import oqimi mavjud telefonni
  qayta ishlatadi; shu telefonli kishining ismi, akkaunti yoki vakolatini
  fayldagi ma’lumot bilan almashtirmaydi.
- Avvalgi bazadagi bir xil telefonli yozuvlar migratsiyada o‘chirilmaydi yoki
  avtomatik birlashtirilmaydi. Ularni direktor tekshirib, sabab va aniq
  tasdiq bilan birlashtiradi. Noaniq telefon bilan import oldindan tekshiruvda
  rad etiladi; kabinet ochish va kirish ham noaniqlik bartaraf etilguncha yopiq.
- Qarindoshlik, shartnoma egasi va xabar olish ruxsati har bir farzand bilan
  bog‘lanishda saqlanadi. Moliyaviy ko‘rish huquqi alohida qoladi.
- Bog‘lanish tahririda oldingi yozuv yopilib, yangi yozuv yaratiladi.
  Eski qarindoshlik yoki vakolat tarixi joyida o‘zgartirilmaydi.
- Faol va sinovdagi farzandlar ota-onaning faol holatini belgilaydi.
  Ketish/bitirishda amaldagi bog‘lanishlar avtomatik yopiladi. Ota-onada
  boshqa faol farzand qolmasa, kabinetga kirish to‘xtaydi va sessiyalar
  hamda kirish kodlari bekor qilinadi. Qo‘lda qo‘yilgan blok saqlanadi.
- Farzand, kabinet yoki moliya tarixi bor yozuv o‘chirilmaydi. Foydalanilmagan
  yozuv ro‘yxatdan olib tashlanadi; identifikatori va audit izi saqlanadi.
- Birlashtirish amaldagi bog‘lanishlarni saqlanadigan yozuvga ko‘chiradi,
  manba kabinetining kirishini bekor qiladi va ikkala yozuvni auditlaydi.
  Eski a’zolik va moliyaviy hujjatlardagi identifikatorlar qayta yozilmaydi.

## SMS-kod bilan kirish

Kirish oynasida **Ota-ona kabineti · SMS-kod bilan kirish** tanlanadi.
Ota-onalar parol bilan kirmaydi; direktor/buxgalter va boshqa mavjud
xodimlarning autentifikator himoyasi saqlanadi.

SMS yuborish uchun mavjud Eskiz sozlamalari va shu oy uchun yetarli
SMS segment limiti kerak (`Axborotnoma → Xabarlar`). Provayder tokeni
faqat serverning maxfiy konfiguratsiyasida turadi. Sozlanmagan xizmat
uchun interfeys yuborishni muvaffaqiyatli deb ko‘rsatmaydi.

- Kod kriptografik tasodifiy generator bilan yaratiladi, 5 daqiqa amal qiladi,
  faqat bir marta ishlatiladi va 5 noto‘g‘ri urinishdan keyin bekor bo‘ladi.
- Baza faqat kodning kalitli xeshini saqlaydi. Kod HTTP javobi, audit yoki
  oddiy logga tushmaydi. IP va telefon bo‘yicha qo‘shimcha cheklovlar bor.
- Har telefon uchun qayta yuborish oralig‘i kamida 60 soniya. SMS xarajati
  amaldagi oylik limitdan atomar band qilinadi va auditga yoziladi.
- Ochiq kod so‘rash javobi telefon/kabinet mavjudligini oshkor qilmaydi.
- Tekshirish paytida telefon, maktab, akkaunt, blok, faol farzandlar va kod
  qayta tekshiriladi. Parallel tekshirish bitta koddan ikki sessiya ochmaydi.
- Telefon o‘zgarsa yoki kabinet bloklansa, mavjud sessiyalar va kodlar
  bekor qilinadi. Har bir maxfiy so‘rovda ota-onaning amaldagi qamrovi
  qayta tekshiriladi; eski cookie yetarli emas.

Telegram manzilini saqlash botga ulanish yoki haqiqiy Telegram yetkazib
berishni anglatmaydi. Telegram integratsiyasi bu o‘zgarishda qo‘shilmagan.

## Xabarlar va moliya

Xabar yuborishda mavjud qabul qiluvchi oldindan tekshiruvi, tasdiqlash,
SMS navbati, limit va audit ishlatiladi. Farzand bo‘yicha tasdiqlangan xabar
ruxsati hamda ota-onaning e’lon sozlamasi hisobga olinadi. Import ushbu
ruxsatlarni yoki kabinetni o‘z-o‘zidan ochmaydi. Ruxsatni direktor farzand
bog‘lanishini tahrirlash oynasida beradi.

Davomat, baho, to‘lov va reklama bo‘yicha tanlovlar saqlanadi. Bu bo‘lim
ushbu hodisalardan yangi avtomatik SMS kampaniyalari yaratmaydi; hozirgi
yuborish amali tasdiqlangan qo‘lda xabarlar va kabinetning kirish kodlaridir.

Moliya summalari mavjud Decimal hisob daftaridan olinadi; yangi to‘lov
hisob-kitoblari yaratilmaydi. Davomat va o‘rtacha faol o‘quv yilining mavjud,
bekor qilinmagan jurnal yozuvlaridan hisoblanadi; ma’lumot yo‘qligi nol
baho yoki 100% davomat sifatida ko‘rsatilmaydi.

## Yangilash

1. PRni `main`ga merge qilib, mahalliy dasturni to‘xtating.
2. `git switch main` va `git pull origin main` bajaring.
3. `npm run db:migrate` orqali yangi migratsiyani qo‘llang.
4. `npm run dev` ni ishga tushiring; uning predev qadami Prisma mijozini yangilaydi.

Bu o‘zgarishda dependency o‘zgarmagan: `npm ci` takrorlash talab qilinmaydi.
Migratsiya haqiqiy maktab bazasida bu muhitdan bajarilmaydi; ishlash va
salbiy sinovlar alohida sun’iy test bazasida tekshiriladi.

Ota-ona a’zoligi haqiqiy vaqt oralig‘i bo‘yicha server aniqlagan UTC vaqt
bilan tekshiriladi. Ota-ona tranzaksiyalari UTCda ishlaydi; foydalanuvchi uchun
sana va vaqt `Asia/Tashkent` bo‘yicha chiqariladi. Baza/server vaqt mintaqasini
operator qo‘lda o‘zgartirishi talab qilinmaydi.
