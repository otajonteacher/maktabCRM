# Maktab va filiallarni ajratish qarori

2026-10-12: foydalanuvchi qaroriga ko‘ra hozir bitta maktab quriladi.
Kelajakdagi har filial alohida baza va ilova nusxasida ishlaydi. Bitta umumiy
bazaga bir nechta maktab qo‘shish ushbu bosqichning vazifasi emas.

- `School_singleton` va bitta faol direktor cheklovi saqlanadi.
- Mavjud ma’lumot, o‘quvchi raqamlari va audit zanjiri ko‘chirilmaydi/o‘zgartirilmaydi.
- Har nusxa o‘z domeni, runtime/migratsiya baza vakolatlari, sessiyalari,
  ENCRYPTION_KEY, AUTH_HMAC_KEY va AUDIT_HMAC_KEY kalitlariga ega bo‘ladi.
- Filiallar orasida kalit, baza akkaunti, cookie yoki shaxsiy eksport ulashilmaydi.
  Baza akkaunti boshqa filial bazasiga kira olmasligi deployda tekshiriladi.
- Audit hozir bitta maktab bazasiga tegishli. Singleton cheklovini olib tashlab
  tizimni ko‘p maktabli qilish mumkin emas: auditda schoolId mavjud emas.
- Kelajakdagi umumiy filial paneli alohida vakolatli integratsiya bo‘ladi;
  bir nusxadan boshqa filialning bazasiga bevosita kirish berilmaydi.

## Login ingress chegarasi

Lokal `npm run dev` uchun yangi sozlama talab qilinmaydi: LOGIN_PROXY_MODE=direct
standart. Brauzer yuborgan IP sarlavhalari hisobga olinmaydi. Lokal ishlab chiqish
bir kompyuterdagi manzil limitini ulashadi; bu internetga chiqarish rejimi emas.

Production API `LOGIN_PROXY_MODE=loopback` talab qiladi. HTTPS ingress `/api/`
so‘rovlarini Next orqali emas, to‘g‘ridan-to‘g‘ri lokal APIga uzatadi va X-Real-IPni
o‘zi ko‘rgan socket manzili bilan ALMASHTIRADI. Bir IPga 30/15 daqiqa, har login
uchun 5/15 daqiqa cheklovi saqlanadi. Bir NATni ulashgan foydalanuvchilar bir IP
limitini ulashishi tabiiy; boshqa manzillar shu limitga tushmaydi.

[Nginx namunasi](../deploy/nginx-school.conf.example) — deploy qilinmagan andoza.
Domen va sertifikatlarni sozlab `nginx -t` bajarish zarur. API/web portlari tashqi
tarmoqqa ochilmasin. Next rewrite X-Real-IPni o‘chiradi: u orqali production login
ishlamaydi va soxta manzil ishonchli ingress manzili sifatida qabul qilinmaydi.
Missing/noto‘g‘ri/ko‘p qiymatli manzil xavfsiz 403 bilan rad etiladi.

CDN yoki qo‘shimcha load balancer qo‘shilsa, uning manzil uzatishi va ishonchli
tarmoq chegarasi alohida tekshiriladi; X-Forwarded-For avtomatik ishonchli emas.
Kalitlar nginx andozasiga yozilmaydi. Bu hujjat production infratuzilmasi yoki
filiallar joylashtirilganini anglatmaydi.
