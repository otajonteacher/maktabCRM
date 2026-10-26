# Sinf guruhlari

`Sinflar va Guruhlar → Sinf guruhlari` sahifasi sinflar va fanlar jadvalini ko‘rsatadi. Faqat `Fanlarni sozlash` orqali **guruhlarga bo‘linadi** deb belgilangan faol fanlar chiqadi. Bu tanlov `Fan rejasi` sahifasidan ham ochiladi.

## Yaratish

1. O‘quv yilini va `Guruhlarga bo‘lish`ni tanlang.
2. Bir yoki bir nechta fan va sinfni belgilang. Shu fan/davrda rejasi bor sinflar tanlanmaydi.
3. 2–4 ta guruh, butun yil yoki sozlamadagi chorakni tanlang.
4. Alifbo bo‘yicha teng, tasodifiy teng yoki keyin qo‘lda taqsimlashni tanlang.
5. Natijani tekshirib, tasdiqlang. Sxema, fan rejasi, guruhlar va a’zoliklar bir tranzaksiyada yaratiladi.

Guruhlar sig‘imi **sinf sig‘imidan** teng taqsimlanadi: 22 o‘quvchili, 24 o‘rinli sinf uchun 12 + 12. Qoldiq birinchi guruhlarga bittadan qo‘shiladi. O‘quvchilar soni bo‘yicha taqsimot alohida hisoblanadi: 11 + 11. Faol va sinovdagi o‘quvchilar hisoblanadi. Kod fan kodi va sinfdan avtomatik yaratiladi, qo‘lda yuborilmaydi. O‘qituvchini keyin ustundan tanlash mumkin.

## O‘zgartirish

- Katakni bosib, guruhlar va **barcha** o‘quvchilarni oching. Yangi o‘quvchilar `Biriktirilmagan`da chiqadi.
- O‘quvchini sudrang yoki `⇄` menyusidan guruh tanlang. Sana va natijani tasdiqlang. To‘lgan guruhga ko‘chirish serverda ham rad etiladi.
- `Teng taqsimlash` faqat biriktirilmaganlarni to‘ldiradi.
- `Guruh qo‘shish` mavjud guruhlarni saqlab, sig‘imlarni qayta hisoblaydi. Kam o‘zgarish, to‘liq qayta taqsimlash yoki bo‘sh guruh variantlari bor. Bo‘sh guruhda mavjud o‘quvchilar uchun joy saqlanadi; joy yetmasa amal rad etiladi.
- Qayta taqsimlash alifbo, tasodifiy yoki shu fan bo‘yicha o‘rtacha ball bilan ishlaydi. Baho usuli guruhlardagi son va ball yig‘indilarini muvozanatlaydi; baholarning o‘zi o‘zgarmaydi. Qo‘lda joylashtirilganlarni saqlash mumkin.
- O‘qituvchi faqat shu fanga biriktirilgan, davrda ishlaydigan faol o‘qituvchilardan tanlanadi. Bir sxemadagi guruhlar uchun bir vaqtda bitta o‘qituvchi takrorlanmaydi.
- Sig‘im yig‘indisi sinf sig‘imidan oshmaydi. Sinf sig‘imini keyin kamaytirish ham guruhlar budjetini buzolmaydi. Avvalgi davr sig‘imlari tarixda qoladi.
- Ketgan o‘quvchining amaldagi a’zoligi avtomatik yakunlanadi. Baholar va davomat saqlanadi. Eski dars yozuvlariga ta’sir qiladigan orqaga sanalangan ko‘chirish rad etiladi.
- O‘quvchisiz guruhni sabab bilan o‘chirish mumkin; yozuv jismonan o‘chirilmaydi, tarix saqlanadi.

## Tarix va himoya

A’zolik tarixi qidiruv, guruh/amal/sana filtrlari, sahifalash va Excel eksportiga ega. Tarix serverdagi aktyor va auditdan shakllanadi; ilova akkaunti tarixni yozish, tahrirlash yoki o‘chirish vakolatiga ega emas. Eski a’zoliklar `Avvalgi yozuv` nomi bilan saqlanadi.

Barcha yangi yo‘llar direktor sessiyasini tekshiradi. O‘zgartirishlar, oldindan tekshirish, tarix qidiruvi va eksport uchun aniq Origin hamda imzolangan CSRF kerak. Qidiruv matni URLga yozilmaydi, javob va fayllar `no-store` bilan beriladi. Eksport serverda cheklanadi va ochiq papkaga saqlanmaydi.

Oldindan tekshirilgan tasdiq shifrlangan, ayni foydalanuvchi va sessiyaga bog‘langan hamda 10 daqiqa amal qiladi. Saqlashda manbalar yana tekshiriladi. Ro‘yxat yoki guruh o‘zgargan bo‘lsa natijani yangidan tekshirish kerak. Takroriy tasdiq yangi yozuv yaratmaydi. Audit xatosida butun amal qaytadi.

Migratsiya mavjud sxema, guruh, a’zolik yoki jurnal identifikatorlarini almashtirmaydi. Eski ichki sxemalar birinchi tahrirda yangi sig‘im tartibiga o‘tadi; yopilgan/o‘chirilgan manbalar qayta yozilmaydi. Daraja guruhlarining mavjud jarayoni saqlanadi.

## Yangilash

PR birlashtirilgach, odatiy tartibda:

```bash
git switch main
git pull --ff-only origin main
npm run db:migrate
npm run dev
```

Paketlar o‘zgarmagan; ushbu o‘zgarish uchun `npm ci` talab qilinmaydi.

## Ko‘rinish va eski rejalar

- `Fanlarni sozlash` tepadagi asosiy amallar yonida turadi. Bu fanning guruhlarga bo‘linish sozlamasini o‘zgartiradi. Amaldagi guruhlar borida ularning sozlamasi o‘chirilmaydi; oynada guruhlar soni va sababi ko‘rinadi. Guruhsiz bo‘sh sxema yoki yakunlangan reja buni bloklamaydi.
- `Ko‘rinadigan fanlar` faqat jadvaldagi ustunlarni tanlaydi. Barcha guruhlar, o‘quvchilar va tarix saqlanadi. Tanlov brauzer xotirasida, faqat ochiq sahifa davomida turadi; serverga o‘zgartirish yuborilmaydi va mahalliy doimiy saqlashga yozilmaydi.
- Fanlar ko‘payganda jadval o‘z ichida gorizontal suriladi. Sinf ustuni chapda, fan nomlari tepada qotib turadi. Yuqoridagi strelkalar va klaviatura orqali ham surish mumkin.
- Band katak reja turini aniq ko‘rsatadi. Bosilganda davr, o‘qituvchi (bor bo‘lsa) va ayni sinf/fan/yilga filtrlangan Fan rejasiga havola ochiladi. Butun sinf va daraja rejasi ichki guruh sifatida ochilmaydi.
- Yakunlangan yoki o‘chirilgan eski sxemaning tugagan davri bugungi katakni band qilmaydi. Shu yil/chorakda oldingi davr bo‘lsa, qayta bo‘lish bugundan qolgan davrga yaratiladi. Tuzatilgan boshlanish sanasi oldindan ko‘rsatiladi va tasdiqlashda qayta hisoblanadi. Eski reja va yozuvlar qayta yozilmaydi; amaldagi yoki kelgusi band davr ustiga yangi reja tuzilmaydi.
