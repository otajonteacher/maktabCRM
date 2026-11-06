# Choraklik xodim KPI tizimi

Yangi sahifalar: `/dashboard/kpi/criteria`, `/dashboard/kpi/evaluation`, `/dashboard/kpi/results`. Oylik avvalgi KPI yozuvlari va APIlari saqlangan; natijalar sahifasidagi **Oylik arxiv** orqali ochiladi. Yangi API: `/kpi/studio`.

## Ishga tushirish

1. Odatdagi zaxira nusxa va migratsiya tartibida `202611060002_quarterly_kpi` migratsiyasini qo‘llang, Prisma klientini qayta yarating, API/webni qayta ishga tushiring.
2. Direktor KPI mezonlarida o‘quv yili/amal qilish choragini tanlab, **Tayyor shablonlar**ni yaratsin. Statistikalar haqiqiy xodimlardan olinadi; namunadagi ismlar va sonlar productionga yozilmaydi.
3. Mezonlarni tekshirib, 100 ballik qoralamani saqlang va tasdiqlang. Tasdiqlangan shablon tahrirlanmaydi: yangi versiya keyingi chorakdan qo‘llanadi. Siklda qaysi versiya ishlatilgani saqlanadi.
4. Baholashda chorak, tasdiqlangan shablon va qo‘lda baholash muddatini tanlab sikl yarating. Har xodim bir chorakda bir siklga kiradi; bitta siklda 500 tagacha xodim.
5. Bosqichlar: rejalashtirish → yig‘ish → qo‘lda baholash → tasdiqlash → yopish. Yig‘ishni boshlang. API ichidagi ishchi ma’lumotlarni hisoblaydi; undan keyin qo‘lda baholashni oching. Baholash muddati chorak tugashidan keyingi 30 kun oralig‘ida belgilanadi.
6. Baholovchilarni tayinlang, matritsada ball va dalillarni kiriting. O‘IBDO‘ uchun o‘quv/metodik, MMIBDO‘ uchun tarbiyaviy guruhlar avtomatik tayinlanadi, agar ularda faol hisob va KPI ko‘rish/yozish ruxsati bo‘lsa. Qolgan mezonlar direktorga tushadi. O‘zini baholashga yo‘l qo‘yilmaydi. **Almashtirish** eski tayinlovni bekor qiladi, tarixini o‘chirmaydi; **qo‘shimcha baholovchi** farqlarni solishtirish uchun ishlatiladi.
7. Dalili yetishmagan avtomatik ko‘rsatkich nolga aylantirilmaydi. Vakolatli tasdiqlovchi sabab bilan uni hisobdan chiqara oladi. Juda yuqori/past baho izohi va farqli baholar qarori tugamaguncha yakunlash rad etiladi.
8. Chorak tugagach natijalarni ko‘rib yoping. **E’lon qilish** faqat direktorda: undan keyin xodim o‘z kartasini ko‘radi va 5 kun ichida bitta izohli e’tiroz yubora oladi. Direktor javobi saqlanadi.

## Hisoblash

- Guruh vazni undagi faol mezonlar ballari yig‘indisiga teng; jami 100. Faol mezonlar 1–30 ta, qoralama/arxiv mezon vazni 0.
- Foizli: `(qiymat − nol) / (maqsad − nol) × maksimal ball`, 0–maksimal ball bilan chegaralanadi. Masalan, 60–95 va vazn 8 bo‘lsa, 82 → 5,03 ball. Maqsad past bo‘lishi yaxshi bo‘lgan ko‘rsatkich uchun teskari chegaralar ham ishlaydi.
- Pog‘onali: qiymatdan oshmaydigan eng yuqori chegara foizi. Ayirmali: maksimal balldan har hodisa uchun belgilangan ball ayriladi. Ha/yo‘q: chegara bajarilsa to‘liq ball. Rubrika: daraja/ta’rif/foiz. Aralash: avtomatik va qo‘lda foizlar belgilangan ulushda birlashtiriladi.
- Qo‘lda kiritish 0–mezon maksimal ball oralig‘ida. Rubrika darajasi yuborilsa, balli bilan mosligi serverda tekshiriladi. Baholovchilar ballining o‘rtachasi olinadi; barchasining bahosi kerak.
- Standart izoh chegaralari: 90% dan yuqori yoki 40% dan past; kamida 5 belgili dalil. Standart farq chegarasi 20 foiz punkt: o‘rtacha yoki yakuniy qaror sabab bilan tasdiqlanadi. Qaror manba xeshiga bog‘langan; asl baho o‘zgarsa qaror eskiradi.
- Qo‘llanmaydigan yoki sabab bilan chiqarilgan mezonlar maxrajdan chiqariladi; qolgan ball 100 ga normallashtiriladi. Qo‘shimcha yutuq +10 gacha, yakuniy KPI hech qachon 100 dan oshmaydi.
- Standart darajalar: A’lo ≥90, Yaxshi ≥75, Qoniqarli ≥60, Past <60. Chegaralar va mukofot tavsiyasi foizlari shablonda sozlanadi.
- Reyting sikl ichida; teng ballga teng o‘rin. Barcha shablonlar ko‘rinishida har bir siklning o‘z reytingi ko‘rsatiladi.

## Avtomatik manbalar va cheklovlar

- Elektron jurnal: haqiqiy jadval va saqlangan darslar; bekor qilingan/yopilgan kunlar va to‘liq kunlik tasdiqlangan xodim yo‘qligi chiqariladi. Mavzu, qatnashchilar va jurnalni 3 kun ichida yakunlash hisobga olinadi; hali muddati kelmagan darslar maxrajga kirmaydi.
- Davomat: dars kuni birinchi marta yakunlangan, hozir ham yakunlangan darslar ulushi. Baho har bir darsda hamma o‘quvchiga qo‘yilishi talab qilinmaydi.
- O‘quv natijalari: SCORED jurnal baholari; oldingi yopilgan chorakdagi bir xil o‘quvchi–fan juftligi bilan dinamika; shu sinf bosqichi/fandagi boshqa sinflar o‘sishiga nisbatan taqqoslash. Oldingi yoki parallel ma’lumot yo‘q bo‘lsa natija noma’lum bo‘ladi.
- Imtihon: eng so‘nggi **e’lon qilingan qaror nusxasi**dagi GRADED natijalar. Sinf/guruh o‘qituvchisi, fan va sana bilan chegaralangan; qayta topshirish tanlovi imtihon tizimining tasdiqlangan nusxasidan olinadi.
- Zamena: bajarilgan/tasdiqlangan ulushi. Jarima/rag‘bat: haqiqiy hodisalar sof balli, faqat bitta va ko‘pi bilan 5 ballik mezon.
- Hisoblar oyma-oy ham saqlanadi. Chorak formulasi chorakning birlashtirilgan haqiqiy qiymatiga qo‘llanadi, oylik foizlarning oddiy o‘rtachasi olinmaydi.
- Xodimning ilk 2 oyi standart hisobga kirmaydi (0–6 oy sozlanadi). Ishlagan kunlar 50% dan kam bo‘lsa baholanmaydi. Kalendar yakshanbasiz olti kunlik ish haftasi, maktab yopilishlari, boshlanish/tugash sanasi va to‘liq kunlik yo‘qliklarni hisobga oladi. Soatga oid qisman yo‘qliklar ish kunini butunlay yo‘q deb hisoblamaydi.
- Xodimlar uchun alohida vaqt belgilash/turniket manbasi mavjud bo‘lmagani uchun **kechikish** manbasi ulanmagan deb ko‘rsatiladi. Unga faol ball berish serverda rad etiladi.
- Ota-ona/hamkasb so‘rovi va o‘zini baholash boshlanishida o‘chirilgan. Shuning uchun o‘qituvchi boshlang‘ich shablonida o‘quv 45, intizom 25, metodik 15, tarbiyaviy 10, jarima/rag‘bat 5; yig‘indi 100. Bu vaznlar tahrirlanadi.

API ichidagi ishchi 10 soniyada navbatni tekshiradi; maktab vaqti bilan 03:00 dan boshlab kunlik yangilashni qismlarga bo‘lib bajaradi. Bir vaqtda faqat bitta navbat ishlaydi. Qo‘lda yangilash ham navbatga qo‘yiladi. Yopilgan sikl qayta hisoblanmaydi; tasdiqlash bosqichida ma’lumotlar faqat aniq yangilash so‘rovi bilan o‘zgaradi. Qo‘lda vazifalar uchun shaxsiy platforma eslatmasi kuniga bir marta yaratiladi, KPI sahifalarida ko‘rinadi. Real SMS/Telegram yuborish bu oqimga ulanmagan.

## Maxfiylik, audit va tarix

Har bir so‘rov yangi sessiya/rol/maktab tekshiruviga ega. Direktor shablon yaratish, tayinlov, qo‘shimcha yutuq, e’lon qilish va qayta ochishni boshqaradi. KPI ko‘rish/yozish huquqi berilgan faol zavuch o‘ziga tayinlangan matritsani tahrirlaydi; faqat siklning tasdiqlovchilar ro‘yxatiga aniq kiritilgan zavuch barcha dalillarni ko‘rib tasdiqlay oladi. Xodim o‘z e’lon qilingan natijasi va joriy avtomatik qiymatlarini ko‘radi; o‘z kartasida boshqalarning o‘rni/balli yo‘q. Vakolatli rahbarlar e’lon qilingan reytingni ko‘radi.

Yopilgan natija, tasdiqlangan shablon, baholash qamrovi va e’lon qilish vaqti DB triggerlari bilan ham himoyalangan. Yozuvlar o‘chirilmaydi. Qayta ochishda sabab va oldingi nusxa saqlanadi, amaldagi natija qaytarib olinadi; keyingi yopish yangi yakun nusxasini yaratadi. Parallel saqlash versiya orqali tekshiriladi, birinchi saqlash ham 1-versiya beradi. Muhim amallar, eksportlar va avtomatik hisoblashlar auditga yoziladi. Natijaga telefon, tug‘ilgan sana yoki kasallik hujjati kiritilmaydi.

Xodim profilida e’lon qilingan chorak natijasiga havola; bosh sahifada eng so‘nggi chorakning top/past 5 natijasi bor. Yangi chorak natijasi bo‘lmaganda eski oylik blok ishlaydi.

## Moliya

**Moliyaga yuborish** faqat e’lon qilingan, yopilgan siklda, direktor tomonidan bajariladi. Xodim kodi/ismi va mukofot foizidan iborat idempotent tavsiya yaratiladi. Buxgalter `/dashboard/finance/kpi-bonuses`da tavsiyani ma’qullaydi yoki sabab bilan rad etadi; unda boshqa KPI dalillari/reytngi ochilmaydi. Sikl qayta ochilsa kutilayotgan tavsiya qaytarib olinadi, eski tavsiya amaldagi revisionga mos kelmaydi.

Natijalar › Tahlil sahifasidagi **Oylik stavkalar · Hisoblash** oynasida tavsiya qilingan xodimlarning oylik stavkalari kiritiladi. Umumiy stavkani hammasiga qo‘llash va har birini alohida tuzatish mumkin. `POST /kpi/studio/results/estimate` faqat direktorga ochiq; summa serverda `Prisma.Decimal` bilan, har xodim uchun ikki kasrga HALF_UP yaxlitlanib, keyin yig‘ib hisoblanadi. Noma’lum xodim, takroriy stavka, salbiy/eksponent/ortiqcha kasrli summa va ortiqcha moliyaviy maydonlar rad etiladi. Stavka yetishmasa jami noma’lum ko‘rsatiladi. Namuna rasmdagi 18,4 mln yoki boshqa son qotirib yozilmaydi.

Yangi interfeysdan Moliyaga yuborish uchun bitta yopilgan, e’lon qilingan sikl tanlanadi, fan/daraja/qidiruv filtrlari tozalanadi va uning barcha tavsiya qilingan xodimlari uchun stavka hisoblanadi. Siklning kutilgan revisioni yuboriladi; natija qayta yopilgan bo‘lsa hisob yangilanadi. Stavkalar va taxminiy summalar faqat direktor hamda buxgalterga beriladigan tavsiya nusxasida saqlanadi. Oddiy KPI ko‘rish huquqli zavuchning reyting/tahlil javobiga ish haqi yoki mukofot summasi kiritilmaydi. Oldingi foizli tavsiyalar bilan moslik uchun API stavkasiz tavsiyani ham qabul qiladi; yangi UI taxminiy hisobdan keyin yuboradi. Bir revision uchun tavsiya idempotent; qayta yuborishda boshqa stavka bilan yashirincha almashtirish rad etiladi.

Bu taxminiy tavsiya bo‘lib, ish haqi to‘lovi emas. Tavsiyani ma’qullash `FinanceOperation` yaratmaydi. To‘lov buxgalter tasdig‘i va alohida moliyaviy operatsiyani talab qiladi.

## Choraklik KPI asosining tekshiruvlari (774b8ed)

- Alohida mahalliy test bazasida to‘liq Vitest: 45 fayl, 1037 test muvaffaqiyatli. Yangi KPI faylida 19 ta funksional/salbiy test; imtihondan KPIga e’lon qilingan natijani olish uchun qo‘shimcha integratsion test.
- API TypeScript build, web typecheck va Next.js production webpack build muvaffaqiyatli.
- Chromiumda sun’iy ma’lumotlar bilan 44 ta ko‘rinish: 1366, 1920, 1093, 911, 768, 390 px; 125/150% ekran zichligi. Asosiy sahifalar, mezon oynasi, natija/tahlil/karta, sahifa/oyna overflowi, 34 px tugmalar va matn kontrasti tekshirildi. Matritsada ballni saqlash va keyingi xodimga o‘tish ham sinovdan o‘tdi. Brauzer tekshiruvlari production ma’lumotida o‘tkazilmadi.
- Salbiy testlar: autentifikatsiya/rol, tayinlanmagan xodim va ID, ortiqcha maydonlar, o‘zini baholash, parallel boshlang‘ich saqlash, izoh/ball chegarasi, eski versiya/xesh, yopilgan nusxa, e’lon qilish va qayta ochish vakolati, shaxsiy eksport, e’tiroz muddati, idempotent tavsiya va pul operatsiyasi yaratilmasligi.

Bu natijalar lokal tekshiruvlarga tegishli; GitHub CI natijasi PR ochilgandan keyin alohida ko‘riladi.

## Natijalar dizayni yangilanishi

Reyting, xodim KPI kartasi va tahlil/mukofot ko‘rinishlari 2026-11-06 dagi uchta namuna bo‘yicha yangilandi. Sarlavha 28 px, bo‘lim sarlavhasi 16 px, asosiy matn 12 px, jadval 11 px / sarlavha 10 px, amal tugmalari 34 px. Kichik ekranda jadvallar karta ichida aylanadi; kartalar moslashadi.

- Chorak, xodim turi, fan, daraja va qidiruv filtrlari serverdagi jadval, statistika, tahlil hamda Excel eksportiga bir xil tatbiq etiladi. Holatli rang izohi, o‘zgarish yo‘nalishi, mini ustunlar va e’lon qilinmagan yakun banneri bor. Hisoblagichlar sahifadagi 25 qator bilan cheklanmaydi.
- Oldingi KPI `createdAt` bilan emas, chorakning boshlanish sanasi bo‘yicha tanlanadi. Joriy guruhdagi bir xil xodimlarning oldingi natijalari o‘rtachasi taqqoslanadi. Kartada oxirgi 5 chorak, o‘quv yili va chorak nomlari ko‘rsatiladi. Xodim tarixiga faqat o‘z e’lon qilingan yozuvlari chiqadi.
- Guruhni bosish haqiqiy/maqsad/ball mezonlarini almashtiradi. Baholovchi izohlari alohida kartada; guruhlar bajarilishiga asoslangan kuchli va zaif tomonlar, moliyaviy tavsiya holati va e’tirozning aniq tugash kuni bor.
- PDF eksport `finalId` bilan aynan tanlangan nusxani beradi. Qaytarib olingan tarixiy nusxada uning amaldagi yakun emasligi yoziladi; uni tanlash yangi revision PDFini yashirincha yuklamaydi. Vakolat serverda qayta tekshiriladi, eksport auditga yoziladi.
- Tahlilda to‘rtta daraja gistogrammasi, fan/tur o‘rtachasi, guruhlar va eng past alohida mezon hamda tasdiqlangan shablon mukofot jadvali bor. Hisoblashning o‘zi natijalarni yoki yopilgan ballarni o‘zgartirmaydi.

Natijalar yangilanishi tekshiruvlari: to‘liq Vitest — 45 fayl / 1042 test; KPI faylida 24 test. API build, web typecheck va production webpack build muvaffaqiyatli. Sun’iy API ma’lumotlari bilan Chromiumda 30 ta ko‘rinish (390–1920 px, 125/150% ekran zichligi), shuningdek filtr/eksport, e’lon qilish, stavka hisoblash/Moliyaga yuborish va xodim e’tirozi oqimlari tekshirildi.
