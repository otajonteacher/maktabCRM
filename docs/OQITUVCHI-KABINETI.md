# O‘qituvchi kabineti

O‘qituvchining barcha sahifalari yagona vertikal menyu bilan ochiladi. To‘q ko‘k yon panel, to‘q sariq faol band, ostki menyular va pastdagi haqiqiy foydalanuvchi/fan kartasi ishlatiladi. Moliya, kadrlar, qabulxona va huquqlar bandlari yo‘q. Boshqa rollarning mavjud kabinetlari alohida qoladi.

## Ixcham ko‘rinish

Asosiy matn 12 px, sarlavha 20–22 px, jadval va filtrlar odatda 10–12 px. Boshqaruvlar 28–34 px, karta ichki masofasi 12–16 px. Yon menyu 208 px; torroq kompyuterda 190 px. Telefonda menyu ochilib/yopiladi, keng jadvallar o‘z konteynerida aylanadi. Telefon kiritish maydonlari kattalashtirishni oldini olish uchun 16 px bo‘lishi mumkin. Uslublar o‘qituvchi kabineti bilan cheklangan.

| Bo‘lim | Manzil | Ishlashi |
| --- | --- | --- |
| Bosh sahifa | `/dashboard` | Bugungi darslar, davomat/jurnal holati, vazifalar, e’lon va haqiqiy diagrammalar |
| Mening jadvalim | `/dashboard/schedule` | Hafta, bugun, ro‘yxat; faqat nashr etilgan shaxsiy jadval; chop etish/PDF |
| Zamena | `/dashboard/schedule/substitutions` | Tayinlangan darsga javob, o‘z so‘rovlari, tarix, dars almashtirish so‘rovi |
| Elektron jurnal | `/dashboard/journal` | Jurnal, mavzular va uy vazifasi, choraklik baholar |
| Davomat | `/dashboard/attendance` | O‘z darslari, tez rag‘bat/jarima, jonli xulosa, tarix |
| Imtihonlar | `/dashboard/exams` | Ro‘yxat, ball kiritish, fan/imtihon bo‘yicha tahlil |
| Sinflar va guruhlarim | `/dashboard/groups/list` | Butun sinf va guruhlar, to‘liq ro‘yxat, cheklangan o‘quvchi kartasi, daraja tavsiyasi |
| Jarima va rag‘bat | `/dashboard/points` | Mavjud mezon, yozuv va vakolatli ball berish oqimlari |
| Hisobotlar | `/dashboard/reports/grades`, `/attendance`, `/lessons` | Amaldagi o‘z fani/guruhi va sinf rahbarligi qamrovi bilan |
| Axborotnoma | `/dashboard/messages`, `/inbox`, `/announcements` | Xabarlar, kelgan xabarlar va e’lonlar; mavjud yuborish ruxsati/limitlari bilan |
| Mening KPI | `/dashboard/kpi/results` | Faqat shaxsiy e’lon qilingan natijalar va avtomatik ko‘rsatkichlar |
| Profil va xavfsizlik | `/dashboard/profile` | O‘z ma’lumotlari, o‘z sessiyalari va o‘z faoliyati |

Bosh sahifa namunaviy raqam ishlatmaydi. Guruh natijalari jurnalning server hisobidan olinadi. Jurnal vazifasi mavzu va baholanadigan o‘quvchilar bo‘yicha aniqlanadi; ochilmagan rejalashtirilgan dars ham hisobga olinadi. Bo‘sh va xato holatlar alohida ko‘rsatiladi.

## Jurnal, mavzu va davomat

O‘qituvchi jurnalida tanlangan oydagi haqiqiy dars sanalari ko‘rsatiladi. Sana ustuni **34 px**, barcha ruxsatli o‘quvchilar darhol ko‘rinadi. Bir bosishda katakka ball yoziladi. Enter, Tab va to‘rtta strelka bilan yurish hamda avtomatik saqlash saqlangan. Oddiy ochiq muddatdagi raqamli baho uchun modal/izoh talab qilinmaydi. Yopiq chorak, muddat, A/S, muallif va versiya tekshiruvlari serverda qoladi.

Mavzu/uy vazifasining alohida kichik oynasi baholar yoki davomatni yubormaydi. Mavjud ichki qayd o‘zgartirilmasdan saqlanadi. Zarur tuzatish sababi va dars versiyasi mavjud API bilan tekshiriladi. Xatoda foydalanuvchi yozgan matn yo‘qolmaydi.

Chorak va yillik baholar mavjud server kalkulyatoridan olinadi, qo‘lda yakuniy ball o‘zgartirilmaydi. Barcha sahifalar to‘liq yig‘ilgach jadval e’lon qilinadi. Excel eksporti yana qamrovni tekshiradi va audit yozadi; amaldagi eksport sababi/tasdiq siyosati qo‘llanadi.

Davomatning holatlari to‘liq yozilgan. Rag‘bat/jarima alohida ustunda, xulosa diagrammasi joriy tanlov bilan yangilanadi. Saqlash, avvalgi kun sababi, kechikish daqiqasi, rasmiy sababli yo‘qlik, muddat va xabarnoma qoidalari qayta ishlatiladi. Sinf rahbarining sababli yo‘qlik arizalari tarix bo‘limidan ochiladi.

## Zamena javobi

Yangi migratsiya: `202611140001_teacher_substitution_reply`.

- Oldingi tasdiqlangan zamenalar `ACCEPTED` bo‘lib qoladi.
- Yangi qo‘lda tasdiqlash interfeysi `teacherAcceptance: true` yuboradi. API eski mijozlar uchun avvalgi holatni saqlaydi.
- Rozilik so‘ralgan tayinlash `PENDING`: u qabul qilinmaguncha jadval, jurnal va davomat vakolati bermaydi.
- Faqat tayinlangan faol o‘qituvchi, dars boshlanishidan oldin, joriy versiya bilan javob beradi. Qabul qilishda bo‘sh vaqt va biriktirish qayta tekshiriladi.
- Rad etish sabab talab qiladi va yozuvni `CANCELLED / DECLINED` qiladi. Zavuchga qayta tayinlash uchun ichki xabar yoziladi. Takroriy yoki eskirgan javob rad etiladi.
- Javob, audit va ichki xabarlar bitta tranzaksiyada. O‘qituvchi javobi rahbarning SMS vakolatini meros olmaydi. Avtomatik yakunlovchi faqat qabul qilingan darslarni yakunlaydi.
- Baza himoyasida faqat ushbu tor javob o‘tishi qo‘shilgan; tasdiqlangan jadvalning boshqa maydonlari va audit o‘zgarmasligi saqlangan.

Almashtirish so‘rovi o‘qituvchining o‘z shaxsi/darsidan yaratiladi. O‘qituvchi nomi bo‘yicha ixtiyoriy tavsiya tayinlash hisoblanmaydi; haqiqiy bo‘sh vaqtni zavuch tekshiradi.

## Daraja tavsiyasi va profil

Daraja tavsiyasi faqat amaldagi o‘z daraja guruhi va shu guruhdagi amaldagi o‘quvchi uchun yuqori darajaga beriladi. U alohida yozuv, audit va direktor/zavuchga ichki xabar yaratadi; a’zolik yoki darajani o‘zgartirmaydi. So‘rov kaliti bir tavsiyani takror yaratmaydi. Jadvalga ilova foydalanuvchisining tahrir/o‘chirish huquqi berilmagan; majburiy audit baza triggerida ham tekshiriladi.

Cheklangan o‘quvchi kartasi allaqachon ruxsatli jurnal ma’lumotidan tuziladi. Ota-ona kontaktlari, moliya va hujjatlar qo‘shilmaydi. Profil API’si faqat faol o‘qituvchining o‘z ruxsatli maydonlarini qaytaradi. Sessiya API’si token/xesh bermaydi, faqat o‘z sessiyalarini ko‘rsatadi; boshqa foydalanuvchining yoki joriy sessiyaning yopilishi rad etiladi. Sessiya yopilishi va audit atomar.

## Imtihonlar

Ball kiritish maydoni markaziy huquqlar sozlamasidagi `exams.update` ruxsatiga ham bog‘langan. Faqat ko‘rish ruxsati bo‘lsa, maydon o‘rniga direktor tahrirlash ruxsatini berishi kerakligi tushuntiriladi; sahifa mavjud huquq sozlamalarini kengaytirmaydi. Qog‘ozdagi imtihon bali amaldagi variantning maksimal bali bilan tekshiriladi va mavjud API’da saqlanadi. Kompyuter testining avtomatik natijasi faqat ko‘rsatiladi; yozma javob navbati bo‘lsa, tekshirish amali ochiladi. Tasdiqlangan natijani tuzatish va e’lon qilishning avvalgi rahbar vakolatlari saqlangan. Tahlilda tanlangan fan/imtihonning taqsimoti va shu fanning guruhlari taqqoslanadi.

## Tekshiruv

To‘liq lokal `npm test`: **1211 ta alohida test, 13 navbatli bosqich, yakunda qolib ketgan test yo‘q**. API build, web TypeScript, production build va paket xavfsizligi tekshiruvi o‘tgan; `npm audit --audit-level=high`: 0 zaiflik. Yangi sinovlar o‘z profil/sessiya qamrovi, boshqa rol, soxta ID/maydon, zamena javobi, eski versiya, majburiy audit rollbacki, daraja tavsiyasi/a’zolik o‘zgarmasligi va chorak eksportini qamraydi.

Production build brauzerda 16 ta manzil va 1366, 1093, 911, 768, 390 px kengliklarda tekshirildi; sahifa tashqi tomonga chiqmagan, telefon menyusi ochilib/yopilgan. Haqiqiy API orqali inline baho saqlash, Enter/strelka, 17 o‘quvchili ro‘yxat, mavzu/uy vazifasi, sabab va qayta tasdiqli Excel yuklash, cheklangan karta, davomat saqlash/tarix, qog‘oz imtihoni bali, avtomatik natijaning faqat ko‘rilishi, shaxsiy sessiyani yopish va zamena so‘rovi tekshirildi. Imtihonning faqat ko‘rish ruxsatida ball maydoni ochilmasligi ham tekshirildi.

Brauzer sinovlari alohida sun’iy bazada bajariladi. Production bazaga namuna yozilmaydi. Yakuniy ekran/amallar dalillari PR tavsifida keltiriladi; lokal natijalar GitHub Actions ishga tushganini anglatmaydi.
