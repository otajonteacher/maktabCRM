# Foydalanuvchilar boshqaruvi: xavfsizlik va tekshiruvlar

## Qamrov

`/dashboard/users`, `/dashboard/users/permissions`, `/dashboard/users/sessions` va `/account/password` sahifalari. `UsersController` endpointlari faqat direktor uchun; o‘z parolini almashtirish autentifikatsiyadan o‘tgan foydalanuvchi uchun. Yangi ochiq ro‘yxatdan o‘tish yoki anonim parol tiklash endpointi yo‘q.

## Himoyalar

1. **Serverda vakolat.** Har bir katalog, qidiruv, hisoblagich, profil, sessiya va yozuv actorning maktabi bilan cheklanadi. Mijozdan maktab/actor/rol almashtirish qabul qilinmaydi. O‘qituvchi sinf/guruh va ota-ona farzand chegaralari saqlangan. Hozir bitta maktab/baza arxitekturasi ishlatiladi; bu umumiy bazada tayyor multitenant xizmat degani emas.
2. **Tranzaksiyada qayta tekshirish.** Mavjud User → Session → School qulflash tartibi, sessiya muddati, 30 daqiqalik faolsizlik, faol rol va `securityVersion` tekshiruvi saqlangan. Ikki foydalanuvchiga tegishli amal User IDlarini saralab qulflaydi. Eskirgan versiya 409 bilan rad etiladi. Bir profilga parallel akkaunt yaratish dublikatga olib kelmaydi.
3. **Eng kam vakolat.** Runtime rolda `User.passwordHash`, `role`, `securityVersion` uchun umumiy UPDATE huquqi yo‘q. Yangi amallar tor `SECURITY DEFINER` funksiyalariga, sobit `search_path`ga va aniq EXECUTE grantlariga tayangan. PUBLIC EXECUTE olib tashlangan. Boshqa direktor yaratish, o‘zini bloklash va direktor xavfsizligini administrator oynasidan tiklash yopiq.
4. **Audit bilan atomarlik.** Akkaunt yaratish, holat/xavfsizlik o‘zgarishi, huquq va sessiyani bekor qilish audit bilan bitta tranzaksiyada. `User` uchun deferred trigger runtime yozuviga shu tranzaksiyadagi mos auditni talab qiladi. `session_user` ishlatiladi: definer egasi nomidan bajarilgan yozuv ham audit tekshiruvidan o‘tadi. Credential/version/holat uchun shu talab kontekst GUC qiymatlariga bog‘liq emas. Mavjud xodim arxivlash auditi bilan moslik saqlangan.
5. **Parol va MFA.** Yangi boshqariladigan akkauntda kamida 14 belgili parol, Argon2id, birinchi kirishda MFA va majburiy parol almashinuvi. Ishdagi barcha rollarning mavjud MFA oqimi saqlangan. Parol/MFA reseti direktorning joriy paroli va yangi bir martalik TOTP bilan. Odatdagi o‘z parolini almashtirish ham fresh TOTP talab qiladi. Counter tranzaksiyada iste’mol qilinadi; qayta ishlatish rad etiladi. Noto‘g‘ri credential tasdig‘i sirlarni saqlamaydigan `USER_SECURITY_DENIED` auditiga yoziladi.
6. **Tiklash chegarasi.** Parol reseti mavjud autentifikatorni saqlaydi va yangi boshlang‘ich parolni almashtirishni talab qiladi. MFA reseti eski TOTP va recovery kodlarini bekor qiladi. Ikkalasi ham barcha eski sessiya/challenge va vaqtli jurnal ruxsatlarini bekor qiladi. O‘z parolini almashtirish barcha sessiya/challengelarni bekor qiladi, autentifikatorni saqlaydi.
7. **Huquqlar pasayishi.** Yagona API hamda eski jurnal/moliya permission endpointlari kamaygan huquqda sessiya va challenge’larni bekor qiladi, xavfsizlik versiyasini oshiradi, vaqtli jurnal ruxsatlarini tugatadi. Huquq qo‘shish rolning asosiy chegarasini o‘zgartirmaydi. Moliya yakuniy tasdig‘i faqat direktorda qoladi.
8. **Eksport alohida.** Yordamchining akademik `canExport` huquqi ko‘rishdan ajratilgan. Jurnal eksporti va akademik hisobot eksporti shu huquqni tekshiradi. Moliya `canExport` mustaqil qolgan. Oldingi akademik eksport imkoniyati migratsiyada `canRead`dan ko‘chiriladi; yangi grantlar sukut bo‘yicha eksport bermaydi.
9. **Maydonlar va xatolar.** Javoblar aniq select/proyeksiya bilan. Parol xeshi, shifrlangan TOTP, counter, recovery hash va sessiya tokeni boshqaruv ro‘yxati/auditga berilmaydi. MFA uchun faqat ulangan/ulanmagan belgisi. API yoki UI parolni qayta ko‘rsatmaydi. Credentiallar localStorage yoki umumiy loglarga yozilmaydi. Parametrli Prisma/SQL, DTO chegaralari, noma’lum maydonlarni rad etish, CSRF va safe error javoblari amal qiladi.
10. **Yuklama va maxfiylik.** Ro‘yxatlar 50 tadan; profil qidiruvi ham sahifalanadi. Sessiyalar SQLda joriy User versiyasi va muddat bilan birga saralanadi; barcha userlarni xotiraga yuklash yo‘q. Argon2 DB qulflaridan tashqarida, bitta processda jami 2, har actorga 1 parallel ish bilan cheklangan. Credential proof urinishlari DB rate-limit orqali 15 daqiqada 5 tagacha. Bu parallel hash limiti bir nechta server bo‘yicha umumiy navbat emas. Sessiyalar uchun yangi IP/device yig‘ish kiritilmagan.

## Sinov dalillari

`tests/users.test.ts`: 15 ta haqiqiy HTTP/PostgreSQL sinovi:

- anonim va barcha beshta boshqa rolning boshqaruvga kira olmasligi;
- beshta ruxsatli rolni tegishli profilga yaratish, login normalizatsiyasi va credentiallar qaytmasligi;
- haqiqiy login → MFA ulash → ish APIlarini bloklash → majburiy parol almashinuvi → eski sessiya/parolni rad etish → yangi parol bilan MFA login;
- direktor himoyasi, rol/ortiqcha maydon kiritish va parallel profil biriktirish;
- mustaqil jurnal/moliya huquqlari, moliyaviy tasdiqni kiritishga urinish, kamaytirishda sessiya/challenge revokatsiyasi;
- dependency va optimistic version tekshiruvlari, eski permission endpointlari;
- profil/tarixni saqlagan bloklash va tiklash;
- sessiya muddat/versiya qamrovi, bir va barcha sessiyani bekor qilish;
- direktor paroli va fresh TOTP bilan reset, TOTP replayni rad etish, recovery kodlarini yo‘qotish;
- oddiy o‘z parolini fresh MFA bilan almashtirish;
- CSRF, SQLga o‘xshash ID, filtr, sahifa va xato maxfiyligi;
- SQL privilege chegarasi va audit yo‘q bo‘lsa definer amali rollback;
- audit ataylab ishlamasa state/password/create va profil bog‘lanishi rollback;
- boshqa sun’iy maktabning akkaunt/profil/sessiya/permission IDlari va ro‘yxatlar chegarasi.

Har ikki test URL protokoli, localhost, test baza nomi, app/migrator roli va bir xil baza/port **ilova importidan oldin** tekshiriladi. Maktabning ish bazasiga migratsiya yoki yozuv bajarilmadi. Sun’iy ma’lumot ishlatildi.

Maqsadli `users/reports/journal/finance` to‘plamida **96/96** test o‘tdi. Umumiy `npm test` **441 ta alohida testni 11 ketma-ket bosqichda** bajardi; yakunda bajarilmagan test qolmadi. 5 000 o‘qituvchi/o‘quvchi/guruh va 720 dars nusxalash sinovlari ham o‘tdi; vaqt limitlari oshirilmadi. Dastlab uchta eski sinov sessiya revokatsiyasidan keyin 403 kutgan: endi eski sessiya uchun 401, yangidan kirgan foydalanuvchi uchun amaldagi ruxsatga mos 403/read tekshiriladi. Yana bitta eski `auth/me` maydonlar ro‘yxatiga faqat yangi `mustChangePassword` belgisi qo‘shildi.

`npm run typecheck`, API build va `npm run build -w @maktabcrm/web -- --webpack` o‘tdi. Standart Turbopack build bu ishda alohida tekshirilmadi. `npm audit --audit-level=high`: **0 zaiflik**. `git diff --check` o‘tdi. O‘zgargan/yangi 35 fayl yo‘li va credential/private-key naqshlari tekshirildi; `.env`, `.local` yoki credential naqshi topilmadi. Bu avtomatik naqsh tekshiruvi mutlaq secret detection kafolati emas.

Haqiqiy Chromiumda production web build, lokal API va sun’iy test bazasi bilan **1440 px va 390 px** ko‘rinishlar tekshirildi:

- olti rol va uchta ichki menyu, direktor uchun xavfli tugmalar yo‘qligi;
- profilga yangi o‘qituvchi yaratish va login normalizatsiyasi;
- akademik huquq berish, eksportni kamaytirgach mavjud sessiyaning yaroqsiz bo‘lishi;
- akkauntni bloklash/tiklash va tanlangan sessiyani yakunlash;
- login formasi → haqiqiy TOTP enrollment → boshlang‘ich parol oynasiga yo‘naltirish → yangi parol → logout;
- telefonning uchta sahifasi, modal, kichik checkboxlar, menyuni yopish va qotirilgan navbar.

Sahifada gorizontal toshish yoki JavaScript runtime xatosi aniqlanmadi. Huquqlar jadvali telefon ichida alohida gorizontal aylantiriladi. Ro‘yxatdagi eski sun’iy foydalanuvchilar uchun test sessiyalari ishlatilgan; yangi o‘qituvchining login/MFA/parol oqimi brauzerda to‘liq bajarilgan. Parol va MFA resetining credential/OTP/rollback tekshiruvlari HTTP/PostgreSQL testlarida bajarilgan; brauzerda ushbu ikki reset dialogini yuborish sinovi deb da’vo qilinmaydi. Screenshot va credential fayllari faqat Gitga kirmaydigan `.local`da qolgan.

## Chiqarish va qoladigan chegaralar

### Akkaunt yaratishda 500 xatosini aniqlash

Foydalanuvchining lokal muhitida `POST /api/users` uchun 500 va umumiy “Amal bajarilmadi” javobi qayd etilgan. Migratsiya bajarilgan; `create_managed_account` va `create_academic_account` mavjud va runtime uchun EXECUTE ruxsati true. Shu dalillar ichki SQL amali, audit, commit yoki hash xatosining aynan qaysi biri ekanini tasdiqlamaydi. Linuxdagi muvaffaqiyatli development/HTTP sinovi ham foydalanuvchining Windows muhitidagi sababni isbotlamaydi.

Shu sabab kutilmagan akkaunt yaratish xatosiga direktor uchun cheklangan diagnostika qo‘shildi. UI xato matnida va API javobidagi `diagnostic` maydonida, masalan, `UCR-SAVE-P2010-42501` kodi ko‘rinadi. Server logiga faqat `USER_CREATE_FAILED` va ayni kod yoziladi. Kiritilgan login, profil, sabab, parol/xesh, token, SQL, constraint, baza manzili, stack yoki xatoning asl matni nusxalanmaydi. Prisma va SQLSTATE qiymatlari faqat sobit ruxsatli ro‘yxatlardan olinadi; notanish qiymat nusxalanmaydi. P0001 holatida aynan mos kelgan sobit DB himoya matni USER_AUDIT kabi oldindan belgilangan kodga aylantiriladi; asl matn qaytarilmaydi. 400/401/403/409/429 kabi mavjud xatolarning ma’nosi va javobi saqlangan. Boshqa rollar diagnostika olish uchun akkaunt yaratish endpointiga kira olmaydi.

| Bosqich | Tekshiriladigan qism |
|---|---|
| SESSION | Dastlabki jonli sessiya va kirish tekshiruvi |
| HASH | Argon2id hisoblash |
| VALIDATE | Login/profil va tranzaksiya tekshiruvlari |
| CONTEXT | Tranzaksiya ichidagi zarur kontekst |
| SAVE | Akkaunt yaratish SQL funksiyasi |
| AUDIT | Majburiy audit yozuvi |
| READ | Yaratilgan akkauntning ruxsatli proyeksiyasi |
| COMMIT | Tranzaksiyani, shu jumladan deferred audit triggerini yakunlash |

Bu o‘zgarish umumiy 500 xabari sababni yashirishini tuzatadi; foydalanuvchining dastlabki 500 xatosi sababi yangi kod olinmaguncha aniqlangan deb hisoblanmaydi. Auth/CSRF, SQL grantlari, audit talabi, Argon2 parametrlari yoki tranzaksiya byudjeti yumshatilmagan. Muvaffaqiyatsiz yozuvlar oldingidek rollback qilinadi. Yangi migratsiya va paket kerak emas.

Maqsadli `tests/users.test.ts` va `tests/user-creation-errors.test.ts` to‘plami: **23/23** test. Yangi sinovlar haqiqiy SQL ruxsat xatosida mavjud/executable funksiya bo‘lsa ham SAVE kodini olishni, deferred audit ishlamasa COMMIT kodini va to‘liq rollbackni, hash xatosi sirlarni chiqarmasligi va keyingi urinish ishlashini tekshiradi. Maxfiy matn xato xabari/stack/metadata/code maydonlariga sun’iy kiritilganda ham javob/logga chiqmasligi tekshirildi. Bu sinovlar faqat ajratilgan lokal test bazasida bajarilgan. API build va API TypeScript tekshiruvi o‘tdi. Bu kichik diagnostika o‘zgarishi uchun butun regressiya to‘plami lokal qayta bajarilmadi; yuqoridagi 441 test avvalgi bo‘lim chiqarilishining natijasidir.

`202610180001_user_administration` yangi migratsiya kerak; `.env`, ma’lumotlar bazasi va direktor qayta yaratilmaydi. Dependency/lockfile o‘zgarmagan. Foydalanish va CMD buyruqlari: [FOYDALANUVCHILAR.md](FOYDALANUVCHILAR.md).

Production TLS, backup shifrlanishi/tiklash, monitoring, server administratorining vakolati va Windows muhitidagi ishga tushirish bu mahalliy tekshiruvlar bilan tasdiqlanmaydi. Ochiq direktor recovery oqimi, rol almashtirish, account deletion yoki ixtiyoriy yangi rollar qo‘shilmagan. Maxfiy credentiallarni tashqi xizmatga yuborish talab qilinmaydi. Mutlaq xavfsizlik kafolati berilmaydi.
