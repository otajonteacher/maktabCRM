# Moliya: 18 ko‘rinish xaritasi

2026-11-07. Foydalanuvchi yuborgan 18 namuna uchun navigatsiya va haqiqiy ma’lumot manbalari. Umumiy ko‘rinish: och kulrang fon, oq kardlar, to‘q ko‘k matn, sariq asosiy tugma, matn bilan birga yashil/sariq/qizil holatlar. Asosiy sarlavha 28 px, kard sarlavhasi 16 px, jadval 11 px, jadval sarlavhasi 10 px, boshqaruvlar 28–34 px. Kichik ekranlarda ustunlar qayta joylashadi.

| № | Ko‘rinish | Ochish |
|---|---|---|
| 01 | Moliya holati | `/dashboard/finance`; haqiqiy kassa/bank balansi, 6 oylik grafik, oxirgi operatsiyalar, davr balansi |
| 02 | Shartnomalar va hisoblar | `/dashboard/finance/accounts`; ikki tab, alohida shartnoma va qarzdorlik holati, ommaviy hisob tayyorlash/chiqarish |
| 03 | To‘lovlar | `/dashboard/finance/payments`; Kirim / Chiqim / Qaytarishlar |
| 04 | Xarajatlar va ish haqi | `/dashboard/finance/expenses`; oylik budjet va haqiqiy sarf, huquqli ish haqi tabi |
| 05 | Tariflar va chegirmalar | `/dashboard/finance/tariffs`; sinf bosqichlari, xizmat, narx va muddat, ikki tab |
| 06 | Tasdiqlashlar | `/dashboard/finance/approvals`; kutilmoqda / tasdiqlangan / qaytarilgan, butun davr sanog‘i |
| 07 | O‘quvchining moliyaviy kartasi | Shartnoma/hisob/qarzdor ro‘yxatidagi o‘quvchi; To‘lovlar jurnali / Hisob-kitob / Shartnoma / Ota-ona, qarz va avans, PDF |
| 08 | Yangi shartnoma | Shartnomalar → Yangi shartnoma; sahifa ichidagi forma, oylik jadval va jami narx |
| 09 | To‘lov qabul qilish | To‘lovlar yoki o‘quvchi kartasidagi tugma; modal, qarz/avans, kassa/usul, taqsimot va yakuniy qoldiq |
| 10 | Xarajat so‘rovi | Xarajatlar → Xarajat so‘rovi; sahifa ichida, tekshirilgan xususiy hujjat, qoralama/yuborish |
| 11 | Ish haqi hisob-kitobi | Xarajatlar → Ish haqi; stavkalar, KPI, qo‘shimcha, ushlanma, tekshirish/tasdiqlash/to‘lash/yopish |
| 12 | Tarif yoki chegirma yaratish | Tegishli tab → Yangi tarif / Yangi chegirma; sahifa ichidagi forma va hisoblash namunasi |
| 13 | So‘rovni ko‘rib chiqish | Tasdiqlashlar → Ko‘rib chiqish; budjet ta’siri, xususiy hujjat, muallif, jarayon tarixi, sababli qaror |
| 14 | To‘lov tafsiloti va qaytarish | To‘lov nomi → taqsimot/tarix → qaytarish so‘rovi; dastlabki to‘lov saqlanadi |
| 15 | Qarzdorlik hisoboti | Dashboarddagi qarz kartasi / hisobot havolasi; kechikish guruhlari, to‘lovchi, eksport, tayyorlash va alohida yuborish |
| 16 | Bo‘sh va qidiruv holatlari | Ro‘yxat bo‘sh bo‘lsa birinchi yozuv; filtr natijasiz bo‘lsa filtrlarni tozalash |
| 17 | Yuklanish, xatolik va huquq | Skelet bloklar; qayta urinish; ruxsatsiz ish haqida yopiq holat, maxfiy raqamlar ko‘rsatilmaydi |
| 18 | Mobil ko‘rinishlar | Shu sahifalar; dashboard moslashadi, to‘lovlar ro‘yxati kartaga o‘tadi, to‘lov formasi bitta ustun |

API: yangi `/finance/desk/*` ekran o‘qishlari va kassa/xarajat/ish haqi buyruqlari mavjud `/finance/*` hisob, taqsimot, qaytarish va tasdiq mexanizmidan foydalanadi. Pul `NUMERIC/Decimal`, brauzer hisoblash namunasi `BigInt` bilan yuradi. Baza cheklovlari, sessiya/rol/qamrov, audit va idempotentlik serverda tekshiriladi.

Dizaynda ko‘rsatilgan ismlar va mablag‘lar productionga seed qilinmaydi. Bo‘sh maktabda haqiqiy bo‘sh holat ochiladi. [Qo‘llanma](MOLIYA-QOLLANMA.md) va [tekshiruvlar](MOLIYA-TEKSHIRUV.md).
