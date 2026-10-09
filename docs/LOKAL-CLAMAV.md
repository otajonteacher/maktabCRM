# O‘qituvchi Excel importi uchun lokal ClamAV

Xodimlarni qo‘lda qo‘shish/tahrirlash/arxivlash ClamAVsiz ishlaydi. Excel fayli uchun bepul lokal antivirus majburiy: API 127.0.0.1:3310dagi ClamAV daemoniga INSTREAM yuboradi, faqat aniq clean javob va 7 kundan eski bo‘lmagan virus bazasini qabul qiladi. Shaxsiy fayl internet skaneriga yuborilmaydi.

## Windows CMD: Docker Desktop varianti

1. Docker Desktop rasmiy saytidan o‘rnatiladi va ishga tushiriladi. Windows/WSL2 talablari mos bo‘lishi kerak. Bu bosqich foydalanuvchi Windowsida hali sinalmagan; biz Linux Dockerda sinadik.
2. CMD’da tekshiring:

```cmd
docker version
```

3. Rasmiy, digest bilan mahkamlangan image’ni olib, faqat lokal portda ishga tushiring:

```cmd
docker pull clamav/clamav@sha256:ebec5bc138401b36ae987caa1a3fa3c3b2a21ed3d51f0bfa5852825e663e67b0
docker run -d --name maktabcrm-dev-scanner --memory=2g --cpus=2 -p 127.0.0.1:3310:3310 clamav/clamav@sha256:ebec5bc138401b36ae987caa1a3fa3c3b2a21ed3d51f0bfa5852825e663e67b0
```

`127.0.0.1`ni olib tashlamang: skaner portini internetga ochmang. Bu image boshlang‘ich virus bazasini ham olib keladi, lekin uning sanasi yetarli darajada yangi bo‘lishi kafolatlanmaydi. Freshclam rasmiy serverdan bazani avtomatik yangilaydi; TLS va CVD imzo tekshiruvini o‘chirmang. Antivirus engine va mahkamlangan image digestini ham keyingi yangilanishlarda nazorat bilan yangilang.

4. Ishga tushishi va yangilanishini kuzating:

```cmd
docker logs --tail 40 maktabcrm-dev-scanner
docker exec maktabcrm-dev-scanner clamdscan --version
```

RAM va internetga qarab bir necha daqiqa kutish mumkin. Bazalar yuklanmasa, `database.clamav.net`ga ruxsat va Dockerning tarmog‘ini tekshiring; upload qayta urinishni ko‘paytirish bazani yangilamaydi. Ichki fayl yoki konfiguratsiyadagi parollarni chatga yubormang. Bir nechta freshclam jarayonini bir vaqtda ishga tushirmang; image avtomatik yangilash jarayoniga ega.

5. CRM’da **Xodimlar → Excel namunasini olish**. `Malumotlar` varag‘ini to‘ldirib saqlang; **Tekshirish → Tasdiqlab saqlash**. Noto‘g‘ri sana/fan/dublikat uchun qator xatosi chiqadi. Skaner ishlamasa yoki bazasi eski bo‘lsa, saqlash yopiq qoladi.

Keyingi ishga tushirish:

```cmd
docker start maktabcrm-dev-scanner
```

To‘xtatish:

```cmd
docker stop maktabcrm-dev-scanner
```

Bu buyruqlar PostgreSQL bazasini o‘zgartirmaydi. `.env`, direktor yoki CRM bazasini qayta yaratish kerak emas. ClamAV o‘rnatish keyinroq qilinsa ham qo‘lda kartalar bilan ishlashni davom ettirish mumkin.

## Codex cloud holati

2026-10-09: yuqoridagi rasmiy image yuklandi, daemon lokal portda ishga tushdi, oddiy matn clean va EICAR sinovi FOUND bo‘ldi. Lekin ichidagi baza 2026-09-27 sanali. Freshclam yangilanish manziliga ulana olmadi; hostdagi HTTPS tekshiruv ham 403 berdi. API eski bazani rad etdi.

Muhit qoralamasiga `database.clamav.net` ruxsati va ClamAV startup/cheklov qaydi saqlandi. Uni muhit sozlamalarida ko‘rib, saqlab, nashr qilish kerak; qoralama saqlash joriy tarmoqni darhol o‘zgartirmaydi. Nashrdan keyin Dockerning yangilanish tarmog‘i ham amalda tekshiriladi. Virus bazasi yangilanmaguncha jonli import muvaffaqiyatli deb hisoblanmaydi.
