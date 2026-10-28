# Daraja migratsiyasidagi P3018 / LEVEL_LAST_CHILD holatini tiklash

Eski interfeys daraja sxemasining barcha ichki guruhlarini olib tashlashga ruxsat bergan. Sxema va darajalar saqlanib qolgan. `202610280002_level_selection_budget` bunday yozuvni yangi oxirgi-guruh cheklovi bilan tekshirganda COMMIT rad etilgan. Shu sabab Prisma migratsiyani muvaffaqiyatsiz deb belgilagan.

## Tayyorlangan yechim

Oldin chop etilgan `202610280001_level_workspace` va `202610280002_level_selection_budget` fayllari o‘zgarmaydi. Yangi `202610280001_repair_level_children` migratsiyasi nomi ataylab ularning orasida tartiblanadi. Prisma deploy avval yetishmayotgan tayyorlash bosqichini, so‘ng odatdagi sig‘im migratsiyasini bajaradi. Sig‘im migratsiyasi allaqachon muvaffaqiyatli o‘tgan bazada ham yangi bosqich alohida qo‘llanadi.

Tiklash faqat hali tugamagan, faol daraja sxemasining faol ichki guruhi qolmagan darajalariga tegadi. Har biriga yangi kodli bo‘sh guruh yaratiladi. O‘quvchi yoki o‘qituvchi avtomatik biriktirilmaydi. Oldingi guruhlar, a’zoliklar, o‘qituvchi biriktirishlari, baholar va audit yozuvlari yangilanmaydi. Tugagan va allaqachon to‘liq guruhlangan sxemalar o‘z holida qoladi. Biror yopilgan/arxivlangan o‘quv yilida zid holat aniqlansa, yilni avtomatik ochish o‘rniga amal to‘xtaydi va `LEVEL_REPAIR_YEAR_REVIEW_REQUIRED` chiqadi.

Tiklangan guruhlar alohida `LevelGroupRepair` qaydida maktab/sxema/daraja/guruh IDlari, sana, migrator va sabab bilan saqlanadi. Bu qayd oddiy ilova hisobidan yozilmaydi va o‘zgartirilmaydi; mavjud imzolangan audit zanjiri qayta yozilmaydi. Bu operator migratsiyasi bo‘lgani uchun direktor bajargan amal sifatida soxta audit yaratilmaydi.

## Operator qadamlari

Ilovani to‘xtating, tuzatish PRini `main`ga merge qilib, loyiha papkasida bajaring:

```bat
git switch main
git pull origin main
node scripts/recover-level-migration.cjs
npm run dev
```

Skript loyihaning `.env` sozlamalaridan foydalanadi; parol yoki `DATABASE_URL`ni chatga yuborish talab qilinmaydi. Paketlar o‘zgarmagan, `npm ci` kerak emas.

Skript faqat `maktabcrm_migrator` hisobi bilan ishlaydi. Muvaffaqiyatsiz yozuv aynan shu migratsiya va `LEVEL_LAST_CHILD` ekanini, SQL checksumini, yangi ustun/funksiya/triggerlar qolmaganini tekshiradi. Boshqa migratsiya xatosi yoki qisman qo‘llangan DDL bo‘lsa, avtomatik davom etmaydi. Parallel tiklash urinishlaridan bittasi davom etadi; ikkinchisi `RECOVERY_BUSY` bilan to‘xtaydi.

Tekshiruv o‘tsa, skript Prisma’ning odatdagi `migrate resolve --rolled-back 202610280002_level_selection_budget` buyrug‘idan foydalanadi va `migrate deploy`ni bajaradi. Baza reset qilinmaydi; bajarilmagan migratsiya `applied` deb belgilanmaydi. Xato sababli o‘zgarmagan bazani qayta urinishga ruxsat beruvchi metadata yangilanadi.

Muvaffaqiyatli natija, masalan:

```json
{"result":"OK","resolvedRollback":true,"restored_groups":3,"schemes":1}
```

Qayta bajarish yangi nusxa yaratmaydi. Agar `STOPPED` chiqsa, faqat shu qisqa kodni yuboring; skript parol, so‘rov tanasi yoki xom baza xatosini chiqarmaydi. `migrate reset` ishlatish yoki migratsiyani `--applied` bilan o‘tkazib yuborish bu tiklash tartibiga kirmaydi.
