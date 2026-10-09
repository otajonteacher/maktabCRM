# MaktabCRM uchun majburiy ko‘rsatmalar

## Har bir vazifada

- Foydalanuvchiga o‘zbek tilida javob bering.
- Kod yozishdan oldin ushbu fayl, tegishli ichki `AGENTS.md` fayllari va [xavfsizlik siyosati](docs/XAVFSIZLIK.md)ni o‘qing.
- **Maxfiylik va xavfsizlik har bir kod o‘zgarishining qabul mezoni hisoblanadi.** Ishlaydigan funksiya xavfsizlik tekshiruvisiz tayyor deb hisoblanmaydi.
- Mavjud fayllar va foydalanuvchining saqlanmagan o‘zgarishlarini asrang. Ishni mavjud checkoutda bajaring; alohida worktree faqat foydalanuvchi so‘raganda yaratiladi.
- Kelishilgan texnologiyalar: TypeScript, Next.js/React, NestJS REST API, PostgreSQL, Prisma, Tailwind CSS/shadcn/ui, Recharts. Bu ro‘yxat ilova allaqachon qurilganini anglatmaydi.

## O‘zgartirilmaydigan xavfsizlik talablari

1. Har bir maxfiy API, yozuv, maydon, fayl, eksport, qidiruv va statistika uchun serverda autentifikatsiya hamda ruxsat tekshiruvi bo‘lsin. Standart holat — ruxsatni rad etish. Interfeysdagi yashirish ruxsat nazorati emas.
2. Mijoz yuborgan ID, rol, egasi yoki tasdiqni ishonchli deb qabul qilmang. O‘qituvchi faqat biriktirilgan sinf/guruhga, ota-ona faqat bog‘langan farzandiga kira oladi. Huquqlarni oshirishga yo‘l qo‘ymang.
3. Parollar Argon2id bilan xeshlanadi. Direktor va buxgalter uchun TOTP talab qilinadi. Sessiya, login, tiklash va CSRF himoyasini xavfsizlik siyosatiga muvofiq bajaring.
4. Sirlar, tokenlar va shaxsiy/moliyaviy ma’lumotlar Git, brauzer to‘plami, oddiy log, xato javobi yoki sinov ma’lumotlari orqali sizmasin. Ishlab chiqish va namunalarda sun’iy ma’lumot ishlating.
5. Fayllar va eksportlar ochiq statik papkaga joylanmasin. Kirish, mazmun, hajm va xavfli fayllar tekshirilsin. TLS va paket yaxlitligi tekshiruvlarini o‘chirmang.
6. Pul uchun `NUMERIC` / Prisma `Decimal` ishlating. Moliyaviy operatsiya, zarur audit yozuvi va bog‘liq o‘zgarishlar atomar bo‘lsin. Takroriy so‘rov va parallel operatsiyalardan himoya bo‘lsin.
7. Audit server aniqlagan foydalanuvchi, vaqt, amal, obyekt, zarur sabab va tegishli oldingi/yangi qiymatlarni saqlaydi. Sirlar auditga yozilmaydi. Ilova foydalanuvchilari auditni tahrirlay yoki o‘chira olmaydi; uni ko‘rish ham cheklanadi.
8. Jurnalning 20:00 cheklovi serverda `Asia/Tashkent` bo‘yicha tekshiriladi. Qayta ochish vakolat, qamrov, sabab va tugash vaqtini talab qiladi.
9. O‘quvchi, xodim/o‘qituvchi va jadval importi faqat tekshirilgan `.xlsx` orqali bajariladi. Brauzer cheklovi yetarli emas: API haqiqiy fayl tuzilishi, hajm, ochilgan arxiv hajmi, satr/maydonlar va vakolatni tekshiradi. Makros, katak formulasi, tashqi bog‘lanish va ichiga joylangan bajariladigan obyekt rad etiladi. Fayldan rol, huquq, parol yoki vasiylik kirishi berilmaydi. To‘liq talablar: [Excel import shartnomasi](docs/EXCEL-IMPORT.md).

## Har bir o‘zgarishni yakunlashdan oldin

- O‘zgargan ma’lumot oqimida kim nima ko‘rishi/o‘zgartirishi, qanday ma’lumot qaytishi va auditga nima tushishini tekshiring.
- Tegishli salbiy sinovlarni bajaring: tizimga kirmagan foydalanuvchi, noto‘g‘ri rol, boshqa sinf/farzand/yozuv IDsi, ortiqcha maydon, huquqsiz fayl/eksport va takroriy moliyaviy so‘rov.
- Mavjud loyiha buyruqlariga muvofiq zarur build, typecheck va funksional sinovlarni bajaring. Faqat kosmetik o‘zgarish uchun keraksiz takroriy test yozmang; maxfiy ma’lumot ko‘rinishini baribir ko‘rib chiqing.
- Bajarilmagan, o‘tkazib yuborilgan yoki to‘siq sababli bajarilmagan tekshiruvni muvaffaqiyatli deb ko‘rsatmang.
- Tegishli jiddiy zaiflik bartaraf qilinmaguncha productionga chiqarmang; xavfsizlik tekshiruvini chetlab o‘tmang.
- Yakuniy javobda o‘zgarish, haqiqatda bajarilgan tekshiruvlar va qolgan to‘siqlarni yozing. Mutlaq xavfsizlik yoki tekshirilmagan himoyani va’da qilmang.

To‘liq talablar: [docs/XAVFSIZLIK.md](docs/XAVFSIZLIK.md).
