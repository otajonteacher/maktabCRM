# Foydalanuvchilar boshqaruvi: xavfsizlik va tekshiruvlar

## Qamrov

`/dashboard/users`, `/dashboard/users/permissions`, `/dashboard/users/sessions` va `/account/password` sahifalari. `UsersController` endpointlari faqat direktor uchun; o‘z parolini almashtirish autentifikatsiyadan o‘tgan foydalanuvchi uchun. Yangi ochiq ro‘yxatdan o‘tish yoki anonim parol tiklash endpointi yo‘q.

## Himoyalar

1. **Serverda vakolat.** Har bir katalog, qidiruv, hisoblagich, profil, sessiya va yozuv actorning maktabi bilan cheklanadi. Mijozdan maktab/actor/rol almashtirish qabul qilinmaydi. O‘qituvchi sinf/guruh va ota-ona farzand chegaralari saqlangan. Hozir bitta maktab/baza arxitekturasi ishlatiladi; bu umumiy bazada tayyor multitenant xizmat degani emas.
2. **Tranzaksiyada qayta tekshirish.** Mavjud User → Session → School qulflash tartibi, sessiya muddati, 30 daqiqalik faolsizlik, faol rol va `securityVersion` tekshiruvi saqlangan. Bir yoki bir nechta foydalanuvchiga tegishli amal User IDlarini saralab qulflaydi. Eskirgan versiya 409 bilan rad etiladi. Bir profilga parallel akkaunt yaratish dublikatga olib kelmaydi.
3. **Eng kam vakolat.** Runtime rolda `User.passwordHash`, `role`, `securityVersion` uchun umumiy UPDATE huquqi yo‘q. Yangi amallar tor `SECURITY DEFINER` funksiyalariga, sobit `search_path`ga va aniq EXECUTE grantlariga tayangan. PUBLIC EXECUTE olib tashlangan. Boshqa direktor yaratish, o‘zini bloklash va direktor xavfsizligini administrator oynasidan tiklash yopiq.
4. **Audit bilan atomarlik.** Akkaunt yaratish, holat/xavfsizlik o‘zgarishi, huquq va sessiyani bekor qilish audit bilan bitta tranzaksiyada. `User` uchun deferred trigger runtime yozuviga shu tranzaksiyadagi mos auditni talab qiladi. `session_user` ishlatiladi: definer egasi nomidan bajarilgan yozuv ham audit tekshiruvidan o‘tadi. Credential/version/holat uchun shu talab kontekst GUC qiymatlariga bog‘liq emas. Mavjud xodim arxivlash auditi bilan moslik saqlangan.
5. **Parol va MFA.** Yangi boshqariladigan akkauntda kamida 14 belgili parol, Argon2id va majburiy parol almashinuvi. O‘qituvchi login-parol bilan kiradi; boshqa rollarning amaldagi MFA oqimi saqlangan. Parol/MFA reseti direktorning joriy paroli va yangi bir martalik TOTP bilan. Odatdagi o‘z parolini almashtirish o‘qituvchida joriy parol, boshqa rollarda joriy parol va fresh TOTP talab qiladi. Counter tranzaksiyada iste’mol qilinadi; qayta ishlatish rad etiladi. Noto‘g‘ri credential tasdig‘i sirlarni saqlamaydigan `USER_SECURITY_DENIED` auditiga yoziladi.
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

### ADMIN_CHECK: PostgreSQL vaqt zonasiga bog‘liq sessiya xatosi

Keyinchalik foydalanuvchidan `UCR-SAVE-P2010-P0001-ADMIN_CHECK` kodi olindi. Xuddi shu xato ajratilgan lokal bazada `TimeZone=Asia/Tashkent` bilan mavjud akkaunt yaratish HTTP sinovida takrorlandi. Foydalanuvchining bazasidagi vaqt zonasi va serverlar soati bu dalilning o‘zi bilan tasdiqlanmaydi.

O‘rnatilgan Prisma PostgreSQL adapteri UTC sanani zonasiz matn sifatida yuboradi va `TIMESTAMPTZ` javobidagi offsetni almashtirib o‘qiydi. UTC bo‘lmagan ulanishda API o‘qigan sessiya vaqti bilan SQLning haqiqiy vaqtga tekshiruvi farq qiladi: haqiqiy yangi kirish APIga yaroqli, `users_admin_school`ga esa eskirgan ko‘rinishi mumkin. Himoya tekshiruvi olib tashlanmadi.

`202610180002_auth_utc` faqat qisqa muddatli autentifikatsiya holatini o‘zgartiradi:

- `Session.createdAt`, `lastSeenAt`, `expiresAt` va `Challenge.expiresAt` UTC ma’nosidagi `timestamp(3) without time zone`da saqlanadi; sessiya defaultlari ham aniq UTC.
- Mavjud sakkizta SQL funksiya/triggerdagi sessiya tekshiruvlari `clock_timestamp() AT TIME ZONE 'UTC'` bilan ayni turdagi vaqtni solishtiradi. Import ishining alohida muddati va boshqa biznes vaqtlari o‘zgarmagan.
- Rollar, faollik, maktab, `securityVersion`, parolni majburiy almashtirish, bloklash, qulflash, audit va SQL grantlari saqlangan. `CREATE OR REPLACE` mavjud funksiya ACLlarini saqlaydi; yangi keng vakolat berilmagan.
- Migratsiya noaniq eski vaqtni taxmin qilib uzaytirish o‘rniga barcha eski sessiya va tugallanmagan challengelarni bekor qiladi. Parol, MFA, recovery kodlari, profil va biznes/audit yozuvlarini qayta yozmaydi. API to‘xtatilgan holda migratsiya bajarilib, keyin qayta login qilinadi.
- Sessiya ro‘yxati JSONiga chiqarishda UTC ma’nosi aniq timezone qiymatiga aylantiriladi. Brauzer zonasiz sanani o‘z mahalliy vaqti deb talqin qilmaydi.

Global baza/ulanish vaqt zonasini o‘zgartirish eski biznes/audit sanalarining dekodlanishiga va audit HMAC tekshiruviga ta’sir qilishi mumkin. Shu sabab global vaqt zonasi va mavjud biznes/audit timestamp ustunlari o‘zgartirilmagan. Bu ish barcha biznes sanalarini yangi formatga ko‘chirish yoki serverlar orasidagi soat farqini bartaraf etish degani emas. Jurnalning `Asia/Tashkent` bo‘yicha 20:00 qoidasi saqlanadi.

`tests/auth-timezone.test.ts` to‘rtta sinovni qo‘shadi: mavjud migratsiyalar ustiga yangisini qo‘llab user/MFA/recovery/profil/audit qiymatlari aynan saqlanishi, so‘ng UTC, Asia/Tashkent va America/New_York ulanishlarida haqiqiy login → MFA → akkaunt yaratish → bloklash → o‘z parolini almashtirish. Login challenge 5 daqiqa, sessiya 12 soat va oxirgi faollik vaqti tekshiriladi; muddati tugagan yoki 30 daqiqadan ortiq faol bo‘lmagan sessiya API va to‘g‘ridan-to‘g‘ri SQLda rad etilishi tekshiriladi. Sessiya ro‘yxatidagi vaqtlar saqlangan qiymat bilan millisekundigacha solishtiriladi. Birlamchi maqsadli to‘plam **27/27** testdan o‘tdi; testlar faqat alohida lokal test bazasida sun’iy ma’lumotlar bilan bajarildi.

Ushbu tuzatish bilan `npm run typecheck` (API va web), API build va umumiy `npm test` o‘tdi: **453 ta alohida test, 11 bosqich, yakunda bajarilmagan test yo‘q**. 5 000 qatorli uchta import/taqsimlash va 720 dars nusxalash sinovlari ham o‘tdi; vaqt limitlari oshirilmadi. Sakkizta funksiya tanasi avvalgi amaldagi ta’rifi bilan dasturiy solishtirildi: faqat sessiya soati ifodalari o‘zgargan. `git diff --check` o‘tdi. Frontend dizayni o‘zgarmagani uchun brauzer ko‘rinishi qayta sinovdan o‘tkazilmadi; yuqoridagi brauzer sinovlari oldingi bo‘lim natijasidir.

`202610180001_user_administration` va `202610180002_auth_utc` migratsiyalari kerak; `.env`, ma’lumotlar bazasi va direktor qayta yaratilmaydi. Dependency/lockfile o‘zgarmagan. Foydalanish va CMD buyruqlari: [FOYDALANUVCHILAR.md](FOYDALANUVCHILAR.md).

Production TLS, backup shifrlanishi/tiklash, monitoring, server administratorining vakolati va Windows muhitidagi ishga tushirish bu mahalliy tekshiruvlar bilan tasdiqlanmaydi. Ochiq direktor recovery oqimi, rol almashtirish, account deletion yoki ixtiyoriy yangi rollar qo‘shilmagan. Maxfiy credentiallarni tashqi xizmatga yuborish talab qilinmaydi. Mutlaq xavfsizlik kafolati berilmaydi.

## O‘qituvchilar va kirish kartalari — keyingi kelishuv

Foydalanuvchi tasdiqlagan o‘zgarish: o‘qituvchi login-parol bilan kiradi, boshqa rollarning MFA talabi saqlanadi. Direktor tanlangan o‘qituvchilarga akkaunt va tasodifiy vaqtinchalik parol yaratadi. Shaxsiy parollarni ko‘rsatish o‘rniga faqat birinchi berishdagi nusxa va parolsiz login kartalari ishlatiladi. Yo‘riqnoma: [XODIM-KIRISH-KARTALARI.md](XODIM-KIRISH-KARTALARI.md).

- **Teacher login.** Istisno klient yuborgan rolga emas, DBdagi `TEACHER`ga bog‘liq. Argon2 tekshiruvidan keyin User qulfi ostida hash, active, role, securityVersion va faol biriktirilgan o‘qituvchi profili qayta tekshiriladi. Sessiya va LOGIN auditi atomar. Eski teacher challenge orqali setup/MFA ham rad etiladi. Boshlang‘ich parol bilan cheklangan sessiya olinadi; mavjud server PasswordSetup himoyasi ish APIlarini bloklaydi. Joriy parolni tasdiqlash, min 14 belgi, boshqa parol tanlash va o‘zgarganda barcha sessiyalarni bekor qilish saqlangan. Eski jurnal orqali yangi teacher yaratish ham majburiy almashtirishga o‘tkazilgan.
- **Bulk.** Faqat direktor, 1–25 ta noyob UUID, sabab va sobit TEACHER roli. Haqiqiy profillar maktab/faollik/akkauntsizlik bo‘yicha hashdan oldin va yozish tranzaksiyasida tekshiriladi. Parol Node crypto `randomInt` bilan, to‘rtta belgi sinfi qatnashgan 14 belgili mustaqil qiymat; Argon2id 64 MiB/timeCost 3. Hashlar DB qulflaridan tashqarida ketma-ket hisoblanadi. Mavjud har actorga bitta/jami ikkita hash ish limiti saqlangan; bu processlar orasida umumiy navbat degani emas.
- **Login va atomarlik.** Ism normalizatsiyasi va kirill transliteratsiyasi faqat login uchun. DBdan birinchi bo‘sh suffix tanlanadi; cheklangan generate_series, umumiy advisory lock va mavjud noyob login cheklovi bilan himoyalangan. Profil bog‘lash uchun tor `create_managed_account` va har user uchun majburiy USER_CREATED auditi ishlatiladi. Qaysidir user, audit yoki PDF yaratish xato bersa butun to‘plam rollback. 10 soniyalik tranzaksiya byudjeti oshirilmagan. Qayta yuborish yoki mavjud profilning parolini avtomatik yangilash yo‘q.
- **Yordamchi vakolati.** `StaffAccessPermission` faqat ko‘rish va parolsiz eksportni beradi, sukut bo‘yicha ruxsat yo‘q. Runtimega jadval uchun umumiy yozish/o‘chirish huquqi berilmagan. `set_staff_access` definer funksiyasi haqiqiy direktor/sessiya/maktab va ASSISTANT targetni tekshiradi; PUBLIC EXECUTE yo‘q, search_path sobit. Deferred trigger shu tranzaksiyadagi direktor auditini talab qiladi. Kamaytirilgan ruxsat sessiya/challenge revokatsiyasi bilan birga saqlanadi. Jurnal/moliya huquqlari va yakuniy moliyaviy tasdiq o‘zgarmagan. Faqat shu yangi vakolati bor yordamchi ham MFA bilan kirib o‘z kabinetini ochadi.
- **Karta proyeksiyasi.** Login, ism, rol va holat beriladi. Direktor akkaunti umumiy xodim kartalariga kiritilmaydi. Hash, TOTP, recovery kodlari, token yoki eski parol list/eksport javobiga qo‘shilmaydi. List, roster, reset, permission va eksportlar maktab bilan cheklangan, sahifada 50 tadan. API huquqi serverda tekshiriladi; menyuni yashirish ruxsat nazoratini almashtirmaydi.
- **Bittalab yaratish.** Oynadagi dastlabki 14 belgili qiymat brauzer WebCrypto getRandomValues va rejection sampling bilan yaratiladi, qayta yaratish mumkin. Mavjud qo‘lda tahrirlash va API oqimi qolgan. Faqat includeCard=true bilan yangi staff akkaunt yaratilayotganda uning boshlang‘ich nusxasi/PDF qaytadi; default API javobi oldingidek credential qaytarmaydi. Parent/student uchun karta flagi rad etiladi. PDF xatosida user/profil/audit ham rollback; mavjud akkauntning shaxsiy parolini olish yo‘li qo‘shilmagan.
- **Bir martalik tarqatish nusxasi.** Yaratish/reset javobida faqat yangi vaqtinchalik parol va tayyor PDF vakolatli direktorga qaytadi. Uni tiklab olinadigan shaklda bazaga/diskka yozish yoki qayta GET qilish yo‘li yo‘q. UI faqat xotirada tutadi, localStorage/sessionStorage ishlatmaydi; yopish/pagehide/10 daqiqalik taymerda nusxani tozalaydi. Brauzer/OS xotirasining kriptografik zeroizationi yoki foydalanuvchi yuklagan faylni masofadan o‘chirish da’vo qilinmaydi. Eksport oldidan server akkaunt versiyasi/mustChangePasswordni qayta tekshiradi va faqat count auditini yozadi. PDF yuklab olinganidan keyin tarixiy nusxani avtomatik yangilash mumkin emas; password reset/change eski parolni yaroqsiz qiladi.
- **Reset va PDF.** Yangi vaqtinchalik parol faqat direktorning joriy paroli va fresh bir martalik TOTP bilan beriladi. MFA sozlamalari/profil saqlanadi, eski sessiyalar tugatiladi. Yordamchi faqat alohida canExport berilganda parolsiz PDF oladi; vaqtinchalik nusxa olish, user yaratish yoki reset qila olmaydi. PDF serverda bundled DejaVu fonti va hex matn encoding bilan yaratiladi; upload, tashqi URLni chaqirish, JavaScript/attachment yo‘q. Hajm, maydon va karta soni cheklangan. Ommaviy static fayl yo‘q, API hamda web javoblari no-store. Audit va oddiy logga parol/PDF nusxasi yozilmaydi.
- **Ko‘zcha.** Login, bittalab yaratish va o‘z parolini almashtirishda standart holat yashirin. Ko‘zcha type=button: formani yubormaydi, parolni o‘zgartirmaydi; klaviatura va aria-pressed/aria-controls bilan ishlaydi. Form reset yashirin holatni tiklaydi. Yaratish xatosida input type=text bo‘lsa ham parol tozalanadi.

`tests/staff-access.test.ts`: **13 ta** HTTP/PostgreSQL/crypto sinovi — 25 qatorlik chegara, parallel/replay, to‘liq audit rollback, eski sessiya/parolni rad etish, MFA saqlanadigan rollar, noto‘g‘ri credential/faol bo‘lmagan profil, hashdan keyingi state race, login auditi rollback, alohida view/export, revoked session, SQL privilege/deferred audit va boshqa sun’iy maktab IDlari. Boshqa maktab sinovi faqat test bazasidagi singleton cheklovini vaqtincha yechadi va tiklaydi; production umumiy bazali multitenant xizmatga o‘tkazilmagan.

Yakuniy kod bilan `npm run typecheck`, API build va webpack web build o‘tdi. Umumiy `npm test`: **466 ta alohida test, 11 bosqich, yakunda bajarilmagan test yo‘q**; 5 000 qatorlik import/taqsimlash va 720 dars sinovlari o‘tdi, limitlar oshirilmadi. Bittalab PDF xatosidagi to‘liq rollback ham shu to‘plamda tekshirildi. Dastlabki maqsadli users/journal/auth-timezone/staff-access **72/72**, PDF ixchamlashtirishidagi staff-access/finance-unit **20/20** va keyingi users/staff-access/user-creation-errors **35/35** ham o‘tgan. `npm audit --audit-level=high`: **0 zaiflik**. Frontendning oxirgi menyu ko‘rinishi production buildda tekshirildi.

Haqiqiy Chromiumda production web build + lokal API + sun’iy test bazasi bilan to‘qqiz guruh tekshiruv o‘tdi: login ko‘zchasi (sichqoncha/klaviatura, qiymat saqlanishi, submit qilmasligi); bittalab tasodifiy parol va PDF bilan yaratish, ko‘rinayotgan parolni xatoda tozalash; qatorni tanlab ommaviy yaratish, mavjud/arxiv profillarining bloklanishi; haqiqiy vaqtinchalik PDFni yuklash va matnidan ayni login/parollarni tekshirish; brauzer storage’da nusxa yo‘qligi va fon yangilanishlariga qaramay o‘n daqiqada oynaning tozalanishi; direktorning alohida grant UIi, faqat kartalar huquqi bor yordamchining bosh kabineti va parolsiz eksporti; haqiqiy teacher login → majburiy yangi parol → MFA talab qilmaydigan qayta login → jurnal; direktor credential+TOTP bilan yangi parol berish va eski teacher sessiyasini rad etish; 1440 px/390 px kartalar, modal va faol menyu ko‘rinishi. PDF matni `pdftotext` bilan tekshirildi, parolsiz karta sahifasi raster qilib ko‘rildi. Brauzer runtime xatosi/gorizontal toshish aniqlanmadi. PDF, screenshot va synthetic credential fayllari faqat Gitga kirmaydigan `.local`da; maktabning ish bazasi ishlatilmadi.


## O‘qituvchining boshlang‘ich paroli va qayta PDF — 2026-10-18

- Birinchi majburiy almashtirishda o‘qituvchi joriy parolni qayta yubormaydi. Login avval Argon2 bilan tekshirilgan bo‘lishi, faol sessiya, shu maktabdagi faol TEACHER akkaunt va `mustChangePassword=true` talab qilinadi. Odatdagi almashtirishda va boshqa rollarda bu istisno ishlamaydi. Eski parol bilan teng yangi parol rad etiladi; snapshot, sessiya, versiya va majburiy holat tranzaksiyada qayta tekshiriladi. Parol/audit xatosida saqlash va sessiya bekor qilish qaytariladi.
- Direktorning ikkala boshqaruv sahifasidagi doimiy PDF tugmasi serverdagi alohida `/staff-access/teachers/pending` ro‘yxatini ochadi: faol TEACHER, faol tegishli profil, boshlang‘ich paroli almashtirilmagan. Boshqa maktab, yordamchi va buxgalter kirmaydi. Shaxsiy yoki avvalgi vaqtinchalik parolni qayta o‘qish imkoniyati qo‘shilmadi.
- `/staff-access/teachers/reissue`: faqat direktor, CSRF, direktorning joriy paroli va yangi bir martalik TOTP, sabab, 1–25 noyob ID/versiya. Kriptografik yangi 14 belgili parollar va Argon2 xeshlari tranzaksiyadan oldin hisoblanadi. Actor va barcha target User satrlari saralangan holda Session va Schooldan oldin qulflanadi. Server yakunlashdan oldin maktab/rol/profil/faollik/versiyani qayta tekshiradi; parolini almashtirganlar chiqariladi. Eski yoki parallel qayta berish versiyasi rad etiladi.
- Har bir parol reseti va auditi, sessiya/challenge bekor qilinishi, TOTP iste’moli va PDF tayyorlash bitta tranzaksiyada. PDF xatosi butun to‘plamni qaytaradi. Faqat xeshlar saqlanadi; parollar auditga yoki Web Storagega yozilmaydi, tarqatish nusxasining 10 daqiqalik muddati qolgan. Tayyor nusxa eksportida versiya yana tekshiriladi.
- Baza sxemasi, paketlar va o‘qituvchi kabinetining qolgan sahifalari o‘zgarmagan.

Tekshiruv natijalari: API/web typecheck, API va web production build o‘tdi. Umumiy `npm test`: **470 alohida test, 11 ketma-ket bosqich, yakunda bajarilmagan test yo‘q**. Qo‘shimcha kuchaytirilgan yakuniy staff-access to‘plami **17/17** o‘tdi: boshqa maktabdagi aynan faol, boshlang‘ich paroli almashtirilmagan o‘qituvchi hamda eksport vakolatli yordamchi ham yangi endpointdan foydalana olmasligi tekshirildi. 25 kishilik qayta berish mavjud 10 soniyalik tranzaksiya limitida o‘tdi; limitlar o‘zgarmagan. `npm audit --audit-level=high`: **0 zaiflik**.

Haqiqiy Chromiumda to‘rtta guruh tekshiruv yakunlandi: o‘qituvchining yangi parol/takror bilan birinchi kirishi va oddiy keyingi almashtirishdagi joriy parol talabi; direktor sahifasi qayta ochilgach hali parol almashtirmaganlarni ajratib yangi vaqtinchalik parolli haqiqiy PDF yuklash; eski vaqtinchalik parolning rad etilishi va allaqachon shaxsiy parolga o‘tgan o‘qituvchi sessiyasiga tegilmasligi; ikkala direktor sahifasidagi doimiy tugma, 1440 px/390 px ko‘rinishi. PDF matnida ayni yangi login/parollar borligi, almashtirgan o‘qituvchi yo‘qligi va Web Storagega nusxa yozilmasligi solishtirildi. Brauzer runtime xatosi kuzatilmadi. Barcha sinovlar alohida lokal test bazasida sun’iy ma’lumotlar bilan bajarildi.
