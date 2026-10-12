# Direktor poydevori — tekshiruv holati

**Sana:** 2026-10-08. **Qamrov:** lokal ishlab chiqish, faqat sun’iy ma’lumot.

## Amalga oshirilgan

- Next.js/React direktor interfeysi, Tailwind va shadcn uslubidagi Radix Slot tugmasi.
- NestJS API, standart rad etuvchi ruxsat nazorati, CSRF/origin tekshiruvi va qat’iy DTO.
- Argon2id, TOTP, AES-256-GCM siri, bir martalik zaxira kodlari, sessiya va hisob/IP cheklovlari.
- PostgreSQL/Prisma modeli, versiyalangan SQL migratsiya va cheklangan runtime akkaunti.
- Maktab nomi/shiori/rangi, versiya orqali parallel o‘zgarishni aniqlash, atomar audit va HMAC zanjiri.
- Audit uchun runtime UPDATE/DELETE/TRUNCATE vakolati yo‘q; qo‘shimcha DB triggerlari bor. Ruxsatsiz rolning so‘rovi va rad etilgan login/MFA auditga yoziladi.
- Windows CMD sozlash va birinchi direktor yaratish buyruqlari.
- Kelishilgan bosh sahifa karkasi: yuqorida tezkor amallar, 7 kunlik davomat joyi, sinf tanlovi, audit va 9 ta ixcham bo‘lim kartasi. Akademik/moliya modullari ulanmaguncha sonlar `—`, sinf filtri faol emas.

## Haqiqatda o‘tgan tekshiruvlar

- Node.js 24.19.0, npm 11.9.0 va Docker PostgreSQL 18da `npm ci`, Prisma validate/generate, migrate deploy, API/web build va typecheck.
- Migratsiyani takrorlash mavjud jadvallar/ma’lumotlarni o‘zgartirmasdan “No pending migrations” bilan yakunlandi.
- 16 ta test: 4 ta kriptografik/CLI maxfiylik, 2 ta startup konfiguratsiya maxfiyligi va 10 ta HTTP/DB integratsion test. Nol test yoki mocks bilan almashtirilmagan.
- Integratsion sinovlar: tizimga kirmasdan ma’lumot olish, noto‘g‘ri rol, ortiqcha maydon, noto‘g‘ri origin/CSRF, login/MFA cheklovi, TOTP takrori, zaxira kodini qayta ishlatish, sessiya muddati/bekor qilish, eskirgan sozlama versiyasi, audit xatosida biznes o‘zgarishini bekor qilish, audit HMAC zanjiri va chiqish.
- Baza ruxsatlari: audit UPDATE/DELETE/TRUNCATE, User.role UPDATE va CREATE TABLE — 5 ta taqiqlangan amal rad etildi. Bitta faol direktor va Asia/Tashkent DB vaqt zonasi tekshirildi.
- Noto‘g‘ri baza URLidagi parol xato matniga chiqmasligi va production startup stack/URL o‘rniga umumiy xabar bilan to‘xtashi tekshirildi.
- Haqiqiy CLI birinchi sun’iy direktor yaratdi, parolni chiqarmadi. `setup` mavjud `.env`ni, direktor skripti mavjud direktor akkauntini saqlab qoldi.
- Brauzerda real lokal API bilan parol/TOTP ulash, 8 ta zaxira kodi, maktab nomi/rangi va auditni saqlash, qayta yuklashda qiymatlarning saqlanishi, mobil navigatsiya va chiqish tekshirildi.
- Next production web bundle bilan CSP nonce, zaxira kodi orqali kirish, o‘zbekcha sana va 320 px ekran ham tekshirildi; JavaScript xatolari yo‘q. Bu API production deploy sinovi emas.
- Brauzer JavaScript fayllari va Gitga tayyorlangan fayllar lokal private baza URLlari, parollar va maxfiy kalitlar bo‘yicha tekshirildi; private `.env`, `.local`, build va node_modules Gitdan chiqarilgan.
- CI yordamchisi alohida bazalar, cheklangan akkauntlar va 0600 konfiguratsiya yaratdi; mavjud faylni qayta yozishni rad etdi. Workflow YAML tekshirildi. To‘liq CI buyruqlari alohida lokal CI bazasida bajarildi: migratsiya, build, typecheck, 16 test va dependency audit.
- Paketlar auditida runtime va to‘liq dependency daraxti uchun 0 ta ma’lum zaiflik. Prisma CLI transitive paketlari `deepmerge-ts` 8.0.2 va `mysql2` 3.24.5ga mahkamlangan; validate/generate/migrate ishladi.

## Chegaralar va keyingi tekshiruvlar

- GitHub Actionsning masofadagi bajarilishi alohida tasdiqlanadi; lokal CI natijasi masofadagi job muvaffaqiyatini anglatmaydi.
- Haqiqiy Windows CMD foydalanuvchi muhitida ishga tushirish hali tekshirilmagan; buyruqlar cloud Linuxda bajarilgan.
- Production deploy, HTTPS, reverse proxy orqali ishonchli IP aniqlash/rate limit, key rotation, zaxira/tiklash, ma’lumot saqlash muddati va tashqi audit checkpointlari hali tekshirilmagan. Hozirgi API faqat loopback interfeysda ishlaydi; tashqi proxy ortidan kirgan so‘rovlar bir IP cheklovini ulashishi mumkin.
- Xodimlar/huquqlar, o‘quvchilar, aralash guruhlar, jadval, davomat, baho, moliya va boshqa kabinetlar keyingi bosqichlarda ulanadi. Jurnal uchun 20:00 qoidasining eslatmasi uning serverda allaqachon bajarilganini anglatmaydi.

Prisma yuklashdagi oldingi 403 to‘sig‘i rasmiy paketlarni qayta o‘rnatishdan keyin bartaraf bo‘ldi. TLS/checksum tekshiruvi o‘chirilmagan. `binaries.prisma.sh` va tekshirilgan setup/start buyruqlari muhit qoralamasida saqlanadi; nashr etilmagan qoralama kelgusi taskdagi aktiv konfiguratsiya emas.

## 2026-10-09: lokal setup tuzatishi

CMD’da manzil/port savolini readline o‘chirib yuborishi tuzatildi. Bo‘sh va bir xil parollar uchun xavfsiz, aniq xabarlar qo‘shildi. Alohida vaqtinchalik papkalarda 4 ta yangi setup testi va mavjud 4 ta kriptografik/CLI testi — jami 8 ta tekshiruv o‘tdi. Savollar, parolni chiqarmaslik, URLga maxsus belgilarni to‘g‘ri yozish, rad etilganda `.env` yaratmaslik va mavjud kalitlarni saqlash tekshirildi. Bu o‘zgarishda to‘liq API/DB testlari qayta bajarilmadi; haqiqiy Windows CMD qayta sinovi foydalanuvchi kompyuterida davom etadi.


## 2026-10-12 — auditning 1–4-bandlari

- Login manzili direct/loopback tartibida tekshiriladi; production uchun lokal ingress majburiy. Next rewrite ishonchli IP sarlavhasini o‘chiradi. Alohida IP limitlari va akkaunt limiti birgalikda saqlanadi.
- Buxgalter login/MFA va logoutdan foydalanadi, direktor kabineti so‘rovlari yuborilmaydi. Backend direktor ruxsatlari kengaytirilmadi.
- [Bitta maktab / kelajakdagi alohida filial bazalari qarori](MAKTAB-IZOLYATSIYASI.md) qayd etildi. Singleton va bitta faol direktor cheklovi test bilan tasdiqlandi.
- Maktab sozlamalari AcademicService.write orqali actor/session/school bloklari va qayta tekshiruvlar bilan yoziladi. Audit bilan atomarlik saqlanadi.
- `npm test`: 9 fayl, 217 test o‘tdi, skip yo‘q. Faqat ajratilgan lokal test bazasi qayta yaratildi; ilova bazasiga migratsiya qo‘llanmadi.
- `npm run typecheck`, `npm run build`: o‘tdi. `npm audit --audit-level=high`: jami 0 zaiflik.
- Production Next brauzer tekshiruvi: buxgalter ekrani, 10 soniyalik yangilanishda direktor so‘rovlari yo‘qligi, /dashboard/students orqali kirish, logout, 320/390/1440 px va JS xatolari tekshirildi. UI identifikatsiyasi sun’iy javob bilan ajratilgan; haqiqiy backend MFA va rol himoyasi integratsion testda tekshirildi. Nextga yuborilgan soxta X-Real-IP upstreamga yetib bormadi.
- Nginx serveri bu muhitda o‘rnatilmagan: andozaning `nginx -t`, haqiqiy HTTPS ingress va tashqi klient IP uzatilishi deploy vaqtida tekshirilishi kerak. Production deploy bajarilmadi; yuqoridagi eski ingress cheklovi kod/shartnoma darajasida hal qilindi.
- Yangi migratsiya yoki paket o‘rnatish talab qilinmaydi.
