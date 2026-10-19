# Xabarlar, e’lonlar, o‘quvchi ballari va xodimlar KPI

## Ishga tushirish

Yangilanish qo‘shimcha jadvallar yaratadi; mavjud o‘quvchi, jurnal, moliya va tarix yozuvlarini o‘zgartirmaydi. Yangilanishdan keyin odatiy migratsiya akkaunti bilan `npm run db:migrate`, so‘ng `npm run dev` bajariladi. Paket o‘rnatish talab qilinmaydi. Sinovlar faqat alohida lokal `maktabcrm_test` bazasida sun’iy ma’lumot bilan ishlaydi.

Qabul kartasi yashirilgan. O‘quvchini qo‘shish mavjud O‘quvchilar bo‘limida qolgan. Direktor menyusiga Xabarlar, E’lonlar, Jarima va rag‘bat ballari (to‘rtta ichki menyu), Xodimlar KPI (mezonlar, baholash, natijalar) qo‘shilgan.

## Xabar va e’lonni yuborish

1. Auditoriya va kanalni tanlang. Barcha xodimlar/o‘qituvchilar, ota-onalar, o‘quvchilar, muayyan sinf/guruh yoki 100 tagacha alohida profilni tanlash mumkin. Shaxslar qidiruv va sahifalash orqali tanlanadi.
2. Sarlavha, oddiy matn va Toshkent vaqtidagi ko‘rinish sanasini kiriting. E’lonning tugash muddatini belgilash va muhim e’lonni tepaga biriktirish mumkin.
3. Qabul qiluvchilarni tekshiring. Akkaunti/telefoni borlar soni va dastlabki 30 ta ism ko‘rinadi. Oldindan ko‘rish hech narsa yubormaydi.
4. Qoralamani saqlang va sabab bilan tasdiqlang. Auditoriya, telefon yoki akkaunt o‘zgargan bo‘lsa, eski qoralama tasdiqlanmaydi; qayta tayyorlanadi.
5. Platforma xabari belgilangan vaqtda foydalanuvchining kelgan xabarlarida ko‘rinadi. Qo‘ng‘iroqcha o‘qilmaganlar sonini ko‘rsatadi; foydalanuvchi “O‘qidim” orqali o‘qilganligini tasdiqlaydi.

Ota-onaga murojaat qilishda amaldagi farzand bog‘lanishi, faol profil va bog‘lanishdagi `notifications` ruxsati kerak. Sinf/o‘quvchi e’lonlari tegishli o‘quvchi akkauntiga hamda xabarlarga ruxsatli ota-onasiga boradi. Bog‘lanish bekor qilinsa, eski e’lon ham ota-onaga ochilmaydi. Ruxsatli auditoriya serverda sahifalashdan va hisoblagichdan oldin tekshiriladi. Xabar HTML sifatida bajarilmaydi.

Yakunlash e’lonni profillardan yashiradi, navbatdagi SMSlarni to‘xtatadi; tarixni o‘chirmaydi. Yuborish boshlangan SMSni qaytarib bo‘lmaydi.

## Eskiz SMS

Haqiqiy SMS yuborish uchun maktabning Eskiz shartnomasi, amaldagi tokeni va tasdiqlangan yuboruvchi nomi/raqami kerak. Tarif va oylik paket provayder bilan belgilanadi. Ilovadagi segment limiti provayderdagi pul balansidan alohida himoya hisoblanadi.

Serverning maxfiy muhit sozlamalariga `SMS_PROVIDER=eskiz`, `ESKIZ_TOKEN` va `ESKIZ_SENDER` kiritiladi. Tokenni chatga, Gitga yoki `NEXT_PUBLIC_…` o‘zgaruvchisiga yozmang. Muddati tugagan token xavfsiz konfiguratsiya orqali yangilanadi. Sozlamalar kiritilgach API qayta ishga tushiriladi. Sozlamalar bo‘lmasa, SMS yopiq, platforma xabarlari ishlaydi. Chiqish manzili qat’iy `https://notify.eskiz.uz`; qayta yo‘naltirish va ixtiyoriy URL qabul qilinmaydi. TLS tekshiruvi yoqilgan.

Direktor har oy uchun SMS segment limitini belgilaydi. Qoralama tasdiqlanganda noyob telefonlar va taxminiy segmentlar atomar band qilinadi. Bir telefon bir xabarda takrorlanmaydi. SMS sarlavha va matni jami 320 belgigacha. Unicode uchun 70/67 UTF-16 birlikdan ehtiyotkor segment bahosi ishlatiladi; haqiqiy narx va segment soni provayderga bog‘liq. Band qilingan limit yuborilgan/yuborilmagan holatni taxmin qilib avtomatik qaytarilmaydi.

Tasdiqlangan xabardagi **SMSlarni yuborish** tugmasi navbatni bir marta tasdiqlab ishga tushiradi. Fon yuboruvchisi ko‘pi bilan ikkita SMSni parallel ishlaydi; sahifa yopilishi yoki oddiy logout ishga tushirilgan navbatni bekor qilmaydi. Kelajak sanali xabar navbatini oldindan yoqish mumkin; SMS belgilangan vaqtda ishlanadi. Har bir SMS oldidan navbatni tasdiqlagan foydalanuvchining faol holati va amaldagi vakolati tekshiriladi. Vakolat bekor qilinsa, akkaunt bloklansa yoki parol/xavfsizlik versiyasi o‘zgarsa qolgan navbat yuborilmaydi. Oddiy logout bilan xavfsizlik sababli sessiyalarni majburan bekor qilish farqlanadi. Ajratilgan oydan tashqarida SMS yuborilmaydi. Har yuborishdan oldin kontakt va amaldagi ruxsat qayta tekshiriladi.

`Navbatda`, `Yuborish boshlandi`, `Provayder qabul qildi`, `Yetkazildi`, `Yetkazilmadi`, `Natijasi noaniq`, `Yuborilmadi` farqlanadi. Tarmoq uzilishi yoki jarayon to‘xtashi noaniq natija qoldirsa, o‘sha SMS avtomatik qayta yuborilmaydi. “Provayder qabul qildi” yetkazilgan degani emas. **SMS holati** sanasi/sahifasi bo‘yicha provayderdan olinadi; telefon xeshi va so‘rov IDsi mos kelgandagina holat yangilanadi. Har server so‘rovida provayderning bitta, 100 yozuvli sahifasi o‘qiladi; interfeys bir urinishda ko‘pi bilan 10 sahifani ko‘radi; “Qolgan SMS holati” orqali keyingi qismini davom ettiradi. Yuborilgan sanani tanlash mumkin.

Telefon nusxasi shifrlanadi, qiyoslash uchun HMAC xesh ishlatiladi. Kalit, telefon, provayderning xom javobi va xabar matni oddiy logga yozilmaydi. SMSga faqat telefon va direktor/vakolatli yordamchi tasdiqlagan matn beriladi. Testlar provayder o‘rnini bosuvchi sun’iy javoblarda ishlaydi; real SMS yuborilishi shartnoma/konfiguratsiya berilmaguncha tekshirilmagan.

## O‘quvchilarning jarima va rag‘bat ballari

Direktor mezon nomi, turini, musbat ball qiymatini (1–1000) va faolligini belgilaydi. Mezonni tahrirlash/arxivlash avval berilgan ballarni o‘zgartirmaydi.

O‘qituvchi jurnalda bugungi darsni ochadi, keyin ball sahifasida dars va o‘quvchini tanlaydi. Server o‘qituvchi profili, ayni kundagi haqiqiy dars biriktiruvi, ochiq chorak va darsning saqlangan o‘quvchi ro‘yxatini tekshiradi. Boshqa o‘qituvchi/sinf/guruh yoki boshqa kundagi o‘quvchiga ball berilmaydi. Har bir o‘quvchiga har kuni ball berish majburiy emas. Ball uchun yangi 20:00 cheklovi qo‘yilmagan: u shu kun doirasida beriladi; jurnalning mavjud 20:00 qoidasi saqlangan.

Ball yozuvida mezon nomi/qiymati, o‘quvchi, dars/fan, sana, bergan o‘qituvchi va ixtiyoriy izoh saqlanadi. Tuzatish — sabab bilan eski yozuvni bekor qilib, zarur bo‘lsa yangisini berish orqali. O‘qituvchi o‘zining bugungi yozuvini, direktor tegishli yozuvni bekor qiladi. Tarix o‘chirilmaydi. Jarima va rag‘bat yig‘indisi hamda farqi alohida ko‘rinadi. Ota-ona/o‘quvchi faqat o‘ziga tegishli tarixni ko‘radi.

## KPI hisoblash

Siyosatni faqat direktor yaratadi. O‘qituvchi va boshqa xodim turi, zarur bo‘lsa aniq lavozim uchun mezonlar belgilanadi. Aniq lavozim mezonlari bo‘lsa, o‘sha lavozim umumiy mezonlar o‘rniga ulardan foydalanadi. Har bir qamrovning ulushlari jami 100% bo‘lishi kerak. Formadagi 60%/40% — boshlang‘ich taklif, saqlanmaguncha amaldagi siyosat emas.

- **Jurnal:** kuzatuv/siyosat boshlanganidan keyin 20:00 muddati o‘tgan, bekor qilinmagan reja darslarining qanchasi o‘qituvchi tomonidan mavzu va barcha o‘quvchilarning davomati bilan 20:00 gacha to‘ldirilgani. Saqlash va birinchi to‘liq yuritilgan vaqt dalili bitta tranzaksiyada yoziladi. Hozirgi mavzu yoki davomat yana to‘liqsiz bo‘lsa, eski vaqt dalilining o‘zi yuqori KPI bermaydi. Har bir o‘quvchiga baho qo‘yish majburiy emas. Direktor to‘ldirgan jurnal o‘qituvchining o‘z vaqtida bajargan ishiga aylantirilmaydi. Kuzatuvdan oldingi darslar uchun taxminiy vaqt yaratilmaydi.
- **O‘zlashtirish:** oy oxirigacha tasdiqlangan eng so‘nggi yopiq chorakdan shu o‘qituvchi dars bergan o‘quvchi–fan juftliklarining 0–100 dagi o‘rtacha natijasi. Yangi chorak tugamaguncha oxirgi tasdiqlangan ko‘rsatkich ishlatiladi. Joriy baholar shu ko‘rsatkichni bevosita almashtirmaydi.
- **O‘sish (ixtiyoriy):** aynan bir xil o‘quvchi va fan bo‘yicha oldingi chorak bilan farqning o‘rtachasi. Belgilangan foiz-punkt maqsadiga nisbatan 0–100 ga keltiriladi. Birinchi chorak yoki taqqoslanadigan juftlik bo‘lmasa, dalil yetishmaydi.
- **Boshqa xodim:** direktor belgilagan lavozim mezonlari bo‘yicha maksimal qiymatgacha qo‘lda baho va dalil yoziladi. Natija maksimal qiymatga nisbatan 0–100 ga keltiriladi.

Yakuniy KPI = har bir ko‘rsatkich × uning ulushi yig‘indisi. Yetishmagan ko‘rsatkich 0 bilan almashtirilmaydi va ulushlar yashirin qayta taqsimlanmaydi. Dalil yetishmasa yakuniy natija `—`, tasdiqlash yopiq bo‘ladi.

Misol: jurnal 95%, o‘zlashtirish 80%, ulushlar 60%/40% bo‘lsa KPI `95×0,6 + 80×0,4 = 89`.

Direktor yoki aniq vakolatli yordamchi qoralamani hisoblaydi. Oy tugagach faqat direktor to‘liq natijani tasdiqlaydi. Xodim o‘z tasdiqlangan/bekor qilingan natijasini ko‘radi; boshqalarning ma’lumotini va boshqaruv katalogini ko‘rmaydi. Tasdiqlangan snapshot o‘zgarmaydi. Qayta hisoblash uchun direktor sabab bilan tasdiqni bekor qiladi; yangi natija alohida versiya, eski snapshot tarixda qoladi. Siyosatni tahrirlash o‘rniga keyingi oyga yangi versiya yaratiladi. Maosh/moliya bilan avtomatik bog‘lanish qo‘shilmagan.

## Ruxsat va texnik himoyalar

Har bir API server sessiyasi, rol, xavfsizlik versiyasi va maktabga tegishlilikni tranzaksiyada qayta tekshiradi. Barcha yangi javoblar `no-store`; mutatsiyalar mavjud Origin/CSRF himoyasida. SQL parametrli, UUID/DTO va hajm chegaralari bor. Yordamchi faqat o‘zi yaratgan xabar/qoralamalarni boshqaradi; boshqa muallifning shaxsiy xabari boshqaruv ro‘yxati, status yoki ID orqali ochilmaydi. Direktor maktab bo‘yicha boshqaradi. Yordamchining xabar yuborish, KPI ko‘rish va KPI qoralamasini baholash huquqlarini direktor Foydalanuvchilar → Huquqlar ichida alohida beradi. Huquq kamaytirilsa eski sessiyalar bekor qilinadi.

Asosiy yozuv va audit bir tranzaksiyada; bazada tegishli auditni talab qiladigan guardlar bor. Siyosat, birinchi jurnal dalili, berilgan ball mazmuni, tasdiqlangan KPI va e’lon mazmuni tarixni saqlash qoidalari bilan himoyalangan. Idempotency kaliti takroriy tasdiq/ball/xabar yaratishni cheklaydi. Mavjud autentifikatsiya, moliya va import himoyalari o‘zgartirilmagan.

Bir xabarda ko‘pi bilan 10 000 profil, 20 000 vasiy bog‘lanishi; mezon 500 ta, KPI siyosatida 30 ta mezon. Ro‘yxatlar sahifalanadi; oldindan ko‘rish to‘liq shaxsiy ro‘yxat/telefonlarni qaytarmaydi. Saqlash muddati va productiondagi SMS tarif/monitoring siyosati maktabning foydalanish tartibiga muvofiq belgilanadi.

## Bajarilgan tekshiruvlar — 2026-10-19

- Umumiy `npm test`: 505 ta alohida test 11 ketma-ket bosqichda bajarildi; yakunda bajarilmagan test yo‘q. Avvalgi 5 000 qatorli import/taqsimlash va 720 dars nusxalash limitlari oshirilmadi.
- Yangi modullarning 26 integratsiya sinovi alohida ham o‘tdi: CSRF/rol/sessiya, imzolangan preview va idempotentlik, auditoriya/rozilik, muallif qamrovi, boshqa maktab, SMS kvota/deduplikatsiya, haqiqiy fon taymeri sun’iy provayder bilan, oddiy logout va xavfsizlik sababli bekor qilish farqi, o‘quvchi/dars/sana, KPI mezonlari va tasdiqlangan natija tarixi. 5 000 xodim auditoriyasi va sahifalangan KPI katalogi tekshirildi.
- API/web TypeScript va production build o‘tdi; `npm audit --audit-level=high` — 0 zaiflik.
- Chromium + production web + lokal API + alohida sun’iy baza bilan yettita guruh sinov o‘tdi: menyular/Qabul kartasi; sinf e’loni va ota-ona o‘qishi/XSS matni; SMS sozlanmagandagi yopiq holat va limit; o‘qituvchi ball berishi/ota-ona qamrovi; KPI siyosati/90 natija/erta tasdiq rad etilishi; yordamchi vakolatlari; desktop/390px mobil kartalar va dialog. Brauzer runtime xatosi va gorizontal overflow kuzatilmadi.

Haqiqiy Eskiz akkaunti, tarif va provayderdagi yetkazilish hali sinovdan o‘tmagan. Jonli ulanish tekshiruvi maktabning xizmat sozlamalari berilgach, alohida tasdiqlangan sinov raqami bilan bajariladi. Ish bazasiga sinov ma’lumoti yozilmagan.
