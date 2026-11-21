# Direktor tasdiqlashlari

Direktor kabinetida **Bosh sahifa**dan keyingi **Tasdiqlashlar** menyusi `/dashboard/approvals` sahifasini ochadi. Hammasi, ikki kishilik tasdiq, KPI yakuniy tasdig‘i, taqdirlash, moliya, eksport va komissiya tablari haqiqiy kutayotgan yozuvlarni ko‘rsatadi. Hisoblagichlar, sana, yuboruvchi, tur filtri, yuboruvchi filtri va 25 qatorli sahifalash server ma’lumotiga asoslanadi. Maktab nomi va logotipi umumiy maktab sozlamalaridan olinadi.

## So‘rovlar va qaror natijasi

| Manba | Markazdagi qaror |
| --- | --- |
| Xavfsizlik studiyasi: huquq/rol/kirish va katta eksport so‘rovlari | Amaldagi ikki kishilik tartib saqlanadi; bir direktor ikki marta tasdiqlay olmaydi. O‘z so‘rovini tasdiqlash berilmaydi. |
| Chorak KPI sikli: REVIEW yoki e’lon qilinmagan CLOSED | Direktor yakuniy natijani yopadi va e’lon qiladi yoki baholashga sabab bilan qaytaradi. |
| Taqdirlash: PROPOSED | APPROVED; qaytarilganda OPEN bo‘lib, mas’ul qayta taklif qila oladi. |
| Intizomdagi direktor qarori kerak bo‘lgan ochiq komissiya vazifasi | DONE yoki REJECTED. Oddiy sinf rahbari vazifalari bu navbatga kirmaydi. |
| Moliyaviy so‘rov: PENDING | Mavjud moliya domenidagi tasdiq/rad. Tasdiqlangan chegirma va boshqa ijro qilinadigan amallar asl tranzaksiya ichida bajariladi. Pul qaytarish uchun mavjud alohida to‘lov tartibi saqlanadi. |
| Xarajat va ish haqi: PENDING | APPROVED yoki RETURNED. Tasdiqning o‘zi pul to‘lamaydi; to‘lov alohida ruxsatli moliya jarayonida bajariladi. |
| Chorak KPI ustama tavsiyasi: PROPOSED | ACCEPTED yoki REJECTED; amaldagi sikl reviziyasi qayta tekshiriladi. |

Markaz kutayotgan yozuvlarning ikkinchi nusxasini yaratmaydi: ro‘yxat asl manbalardan olinadi, qaror mavjud domen funksiyasi orqali bajariladi. O‘IBDO‘ning jurnal tuzatish, davomat va dars almashish kabi akademik qarorlari uning kabinetida qoladi. Ushbu sahifa direktorga kundalik operatsiyalarning barchasini tasdiqlatadigan umumiy to‘siq qo‘shmaydi.

## KPI yakuniy tasdig‘i

Diagramma va xodim turlari jadvali siklning saqlangan shabloni, ishtirokchilari, avtomatik manbalari va qo‘lda baholaridan hisoblanadi. To‘liq baholanmagan, ziddiyatli, kutilayotgan yoki eskirgan avtomatik hisob bor bo‘lsa, yoxud chorak tugamagan bo‘lsa, yakuniy tasdiq berilmaydi. Namuna rasmdagi sonlar bazaga ko‘chirilmaydi.

O‘IBDO‘ va tayinlangan baholovchining dastlabki baholash/REVIEW vakolati saqlanadi. CLOSED yakuniy bosqichi eski to‘g‘ridan-to‘g‘ri API orqali ham faqat direktorga ochiq. Markazdagi **KPI ni tasdiqlash** natijalarni muzlatish, reyting va e’lon auditini bitta tranzaksiyada bajaradi. Audit xatosi ham butun tasdiqni bekor qiladi. **Baholashga qaytarish** REVIEW bosqichini MANUALga o‘tkazadi; sabab baholovchining mavjud KPI oynasida ko‘rinadi va tuzatish muddati kamida bugundan 5 kungacha ochiladi. E’lon qilinmagan CLOSED uchun mavjud qayta ochish va natijalarni bekor qilish qoidasi ishlaydi.

## Ruxsat, maxfiylik va audit

- Har bir API direktor sessiyasi va yangi server ruxsatlarini tekshiradi; barcha obyektlar maktab bilan cheklanadi. Modulni ko‘rish huquqi bo‘lmasa, uning so‘rovlari hisoblagich va yuboruvchilar ro‘yxatidan ham chiqariladi. Ish haqi/ustama uchun salary maydoni ham ochiq bo‘lishi kerak.
- Muhim qarorlar mavjud so‘rovga bog‘langan autentifikator tasdig‘i, CSRF, versiya va majburiy sabab bilan bajariladi. SMS tasdig‘iga o‘tilmaydi. Moliya tafsilotlari va qarorlari mavjud moliyaviy sessiya hamda favqulodda rejim tekshiruvlariga bo‘ysunadi.
- Ro‘yxat va tafsilotlar ruxsatli maydonlardan yig‘iladi; xom JSON payload, parol, shifrlangan qiymat, taklif tokeni va ish haqi satrlari markaz javobiga berilmaydi. Qaror javobi ham ichki domen natijasini to‘liq uzatmaydi.
- Qaror tarixi maktabdagi direktorlarning ruxsatli manba auditidan olinadi; qo‘shimcha audit ko‘rish huquqi talab qilinadi. Sabab, aktyor, sana va qaror holati ko‘rinadi. Auditni o‘zgartirish/o‘chirish API yo‘li qo‘shilmaydi.
- Takroriy yoki eskirgan qarorlar asl domenning versiya, holat va idempotentlik tekshiruvlari bilan rad etiladi. Moliyaviy pul qiymatlari Decimal bo‘lib qoladi.

Alohida baza migratsiyasi talab qilinmaydi. Tegishli sinovlar: `tests/security-studio.test.ts`, `tests/kpi-studio.test.ts`, `tests/discipline.test.ts`, `tests/finance.test.ts`.
