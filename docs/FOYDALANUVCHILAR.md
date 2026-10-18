# Foydalanuvchilar, huquqlar va sessiyalar

Bu bo‘lim faqat direktor uchun. Yon menyuda uchta ichki sahifa bor: **Foydalanuvchilar**, **Huquqlar**, **Sessiyalar**. Bir foydalanuvchida bitta rol saqlanadi.

## Akkaunt ochish

1. Tegishli profilni oldin yarating: o‘qituvchi va yordamchi uchun Xodimlar, o‘quvchi va vasiy uchun O‘quvchilar bo‘limi.
2. Foydalanuvchilar → Foydalanuvchi qo‘shish orqali rolni tanlang. Ro‘yxatda akkauntga ulanmagan tegishli profillar chiqadi. Yordamchi uchun faol oddiy xodim profili, o‘qituvchi uchun faol o‘qituvchi profili kerak. Buxgalter uchun ko‘rinadigan ism kiritiladi.
3. Login, kamida 14 belgili boshlang‘ich parol va yaratish sababini kiriting. Login kichik harfga o‘tkaziladi. Bir login yoki bir profil uchun ikkinchi akkaunt ochilmaydi.
4. Boshlang‘ich parolni foydalanuvchiga ishonchli kanal orqali yetkazing. O‘qituvchi login-parol bilan kiradi va boshlang‘ich parolni almashtiradi; boshqa rollarda oldin MFA ham talab qilinadi. Shu tugamaguncha ish bo‘limlari yopiq. Parol ko‘zcha bilan ko‘rsatiladi/yashiriladi.

O‘qituvchilarni tanlab avtomatik login va 14 belgili tasodifiy parol yaratish, PDF hamda yordamchining alohida vakolati: [Xodimlarning kirish kartalari](XODIM-KIRISH-KARTALARI.md). Shaxsiy parollar qayta o‘qib bo‘lmaydigan xesh sifatida saqlanadi; tarqatish nusxasi faqat yaratilgan oynada beriladi.

Yordamchiga zarur huquqlar alohida beriladi. Ota-ona akkaunti farzandga avtomatik kirish bermaydi: tasdiqlangan amaldagi vasiy bog‘lanishi kerak. Moliya uchun shu bog‘lanishning moliyaviy kirish belgisi ham talab qilinadi. O‘quvchi akkaunti faqat o‘z profiliga ulanadi.

Direktor yaratish mavjud `director:create` boshqaruv buyrug‘ida qoladi. Interfeys boshqa direktor yaratmaydi va mavjud akkaunt rolini almashtirmaydi. Noto‘g‘ri rolni tuzatish alohida tekshiriladigan boshqaruv amali; profil va tarixni o‘chirib qayta yaratish tavsiya etilmaydi.

## Huquqlarni tushunish

Foydalanuvchini tanlasangiz, amaldagi vakolatlar jadvali ochiladi. “—” shu bo‘limda bunday amal yo‘qligini, “Yo‘q” esa vakolat yo‘qligini bildiradi.

| Amal | Mazmuni |
|---|---|
| Ko‘rish | Ruxsatli ma’lumotlarni ochish |
| O‘zgartirish | Tegishli bo‘lim ruxsat bergan amallarni bajarish |
| Eksport | Ruxsatli ma’lumotlarni Excel/PDFga chiqarish |
| Tasdiqlash | Tegishli yakuniy boshqaruv qarorini berish |

Bu jadval ixtiyoriy rol yaratish tizimi emas. Direktor, o‘qituvchi, buxgalter, ota-ona va o‘quvchining mavjud chegaralari saqlanadi. O‘qituvchi faqat biriktirilgan dars/sinf/guruh bilan ishlaydi; jurnalning Toshkent vaqti bo‘yicha 20:00 chegarasi amal qiladi. Ota-ona va o‘quvchi umumiy boshqaruv hisobotlariga kira olmaydi.

Yordamchi uchun ikki mustaqil qism sozlanadi:

- **Elektron jurnal va akademik hisobotlar:** ko‘rish, ruxsat doirasida tuzatish, akademik eksport, vaqtli ruxsat va chorakni boshqarish.
- **Moliya va moliyaviy hisobotlar:** ko‘rish, amallarni kiritish, moliyaviy eksport.

Masalan, faqat hisobot o‘qiydigan yordamchiga “Jurnalni ko‘rish”ni yoqing, tuzatish va eksportni o‘chirilgan qoldiring. Moliya ko‘rinmasligi kerak bo‘lsa, uning barcha belgilarini o‘chirilgan qoldiring. Ko‘rish o‘chirilsa, unga bog‘liq huquqlar ham o‘chadi.

Chegirma, hisob summasini kamaytirish va pul qaytarishning yakuniy tasdig‘i faqat direktorda. Bu vakolat yordamchiga berilmaydi. Huquq kamaytirilsa, eski sessiyalar, tugallanmagan loginlar va vaqtli jurnal ruxsatlari darhol bekor qilinadi; foydalanuvchi qayta kiradi. Sabab auditda saqlanadi.

Mavjud yordamchining akademik eksporti migratsiyada oldingi ko‘rish huquqiga mos saqlanadi. Yangi yordamchida eksport boshlang‘ich holatda o‘chiq.

## Bloklash, parol va autentifikator

- **Bloklash:** kirishni to‘xtatadi, profil va tarixni saqlaydi. Eski sessiyalar bekor qilinadi. Tiklash uchun tegishli xodim/vasiy profili ham faol bo‘lishi kerak.
- **Parol:** direktor o‘z joriy paroli va yangi, ishlatilmagan autentifikator kodi bilan yangi boshlang‘ich parol belgilaydi. Foydalanuvchi yana parolini almashtiradi; uning mavjud autentifikatori saqlanadi.
- **Autentifikator:** shaxsni tekshirgandan keyin, direktor paroli va yangi kodi bilan bajariladi. Eski autentifikator, zaxira kodlari va sessiyalar bekor qilinadi; foydalanuvchi keyingi kirishda yangisini ulaydi.
- **Mening parolim:** o‘qituvchi joriy paroli bilan, boshqa rollar joriy paroli va yangi autentifikator kodi bilan parolini almashtiradi. Barcha eski sessiyalar yakunlanadi. O‘qituvchining birinchi majburiy almashtirishida faqat yangi parol va takrori kiritiladi; joriy parol qayta so‘ralmaydi. Bu amal boshlang‘ich parol bilan ochilgan cheklangan sessiyada bajariladi; boshqa rollar oldin MFA ham tasdiqlaydi.

Direktorni shu interfeysdan bloklash, parolini yoki autentifikatorini tiklash mumkin emas. O‘zining parolini “Mening parolim” orqali almashtiradi. Direktor kirishni yo‘qotsa, ishonchli tizim administratori orqali alohida tiklash tartibi kerak; bu o‘zgarish yangi ochiq tiklash yo‘lini qo‘shmaydi.

## Sessiyalar

Faqat muddati tugamagan, oxirgi 30 daqiqada faol va joriy huquq versiyasiga mos kirishlar ko‘rsatiladi. Vaqtlar Toshkent vaqti bilan chiqadi. IP yoki qurilma tarixi hozir yig‘ilmaydi.

“Yakunlash” faqat tanlangan sessiyani, “Barcha kirishlarini yakunlash” shu foydalanuvchining hamma sessiyalarini bekor qiladi. O‘zingizning joriy sessiyangizni yakunlasangiz, qayta kirish talab qilinadi. Sabab va amal auditga yoziladi.

## Yangilash

PR main’ga birlashtirilgach, ishlayotgan dastur terminalida `Ctrl+C`. Mavjud loyiha papkasidagi CMDda:

```cmd
git checkout main
git pull --ff-only origin main
npm run db:generate
npm run db:migrate
npm run dev
```

Bu yangilanish `202610180001_user_administration` va `202610180002_auth_utc` migratsiyalarini talab qiladi; avval bajarilgan migratsiyalar qayta bajarilmaydi. Muhim bazaning odatdagi zaxirasini oldin oling. Baza yoki `.env`ni qayta yaratish kerak emas; paket/lockfile o‘zgarmagan. Migratsiya xato bersa, dastur ishga tushishidan oldin xatoni hal qiling.

`auth_utc` sessiya va login urinishlari vaqtini PostgreSQL vaqt zonasidan mustaqil saqlaydi. `UCR-SAVE-P2010-P0001-ADMIN_CHECK` kodi bilan takrorlangan akkaunt yaratish xatosini bartaraf etadi. Eskidan saqlangan vaqtlar noaniq bo‘lishi mumkinligi sababli barcha mavjud sessiyalar va tugallanmagan login urinishlari bekor qilinadi. Yangilashdan keyin mavjud parol va autentifikator bilan qayta kiring. Akkauntlar, profillar, autentifikator sozlamalari, zaxira kodlari va oldingi audit yozuvlari o‘zgartirilmaydi.
