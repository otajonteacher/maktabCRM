# Hisobotlar

Hisobotlar menyusidagi besh sahifa manba bo‘limlaridagi haqiqiy ma’lumotlarni davr bo‘yicha tahlil qiladi. Bu yerda import, to‘lov kiritish, baho tahrirlash yoki o‘quvchi yaratish yo‘q. Kundalik amallar o‘z bo‘limida qoladi.

## Sahifalar va tablar

| Sahifa | Tablar |
| --- | --- |
| O‘quvchilar va guruhlar | Umumiy, Sinflar bo‘yicha, Harakat, Guruhlar, Ota-onalar |
| Davomat | Bugun, Sinflar bo‘yicha, O‘quvchilar bo‘yicha, Muammoli |
| O‘zlashtirish | Sinf × fan, Qaydnoma, Imtihonlar, Reyting, Xavf guruhi, O‘quvchi kartasi |
| Darslar va jurnal | Jurnal to‘ldirish, O‘tilgan darslar, Yuklama, Jadval sifati, Xonalar |
| Moliya hisoboti | Tushum, Qarzdorlik, Hisoblangan va to‘langan, Chegirmalar, Xarajatlar, Ish haqi, Daromad va xarajat |

[Ko‘rinish va shrift mezonlari](HISOBOTLAR-DIZAYN.md) foydalanuvchi bergan 27 namunaga asoslanadi. Namunalardagi raqamlar bazaga ko‘chirilmaydi. Ma’lumot yetishmasa `—` yoki bo‘sh holat chiqadi.

## Filtr va tafsilotlar

O‘quv yili, chorak yoki sana oralig‘i, sinf hamda tabga tegishli fan, o‘qituvchi, kassa yoki xodim turini tanlang. **Ko‘rsatish** filtrlarni qo‘llaydi. Qo‘llanmagan filtr bo‘lsa eksport va xabar yuborish bloklanadi. Yangilash ayni tanlovni qayta oladi. Sana oralig‘i yil/chorak ichida, ko‘pi bilan 370 kun.

Ko‘rsatkich, diagramma va matritsa katagi ruxsatli tafsilotlarni ochadi. Qo‘shimcha manba jadvallari **Batafsil ro‘yxatlar** ichida. Jadval sahifasi 50 qatordan iborat; kartalar butun qamrovni hisoblaydi. Telefon ekranida keng jadval o‘z konteynerida aylanadi. Diagramma qiymatlarini matnli jadvalda ham ochish mumkin.

Oldingi davr yoki oldingi yil bilan taqqoslash uchun manba davr mavjud bo‘lishi kerak. Sinf boshqa yilga kodi orqali moslanadi. Mos davr, sinf yoki ruxsat bo‘lmasa sun’iy farq chiqarilmaydi. Nol bazadan foizli o‘sish ham taxmin qilinmaydi.

## Hisoblash manbalari

- O‘quvchilar: davrga tegishli sinf biriktiruvlari, kesim sanasidagi sinf, guruh a’zoligi, amaldagi sig‘im va sinf rahbari. Harakatlar biriktiruv tarixi va rasmiy ketish yozuvlaridan olinadi. Oldingi sig‘imlar tarixi saqlanmagan bo‘lsa tiklanmaydi.
- Ota-onalar: amaldagi vasiylik havolalari, kontaktlar va kabinetga kirish tarixi. Bir raqam bir ota-onaning ikki maydonida bo‘lsa takroriy ota-ona hisoblanmaydi. Ekrandagi telefonlar niqoblangan.
- Bugungi davomat: Davomat sahifasidagi kunlik o‘quvchi hisobi bilan bir xil manba. Davriy foiz: `(keldi + kechikdi) / hisobga olinadigan belgilangan yozuvlar × 100`. Belgilanmagan, bekor dars va musobaqa navbatchiligiga tegishli istisnolar asosiy davomat qoidalariga mos. Ketma-ketlik o‘quvchining qayd etilgan o‘quv kunlarida hisoblanadi.
- Baholar: jurnalning `calculate`, qayta topshirish, minimal baholar va baholash siyosati. Yopilgan chorak natijasi saqlangan nusxadan. Nashr qilinmagan imtihon berilmaydi. Qaydnomaning yakuniy attestatsiya ustuni alohida tasdiqlangan manba bo‘lmaguncha `—` qoladi.
- Reyting: Bosh sahifadagi `studentRanking` va umumiy tartiblash qoidalari; kamida 5 baho, har paralleldan ko‘pi bilan 5, maktabda Top 20. Toraytirilgan qamrov alohida nomlanadi.
- Shaxsiy karta: faqat tanlangan o‘quvchining natijalari. Sinf o‘rtachasi anonim agregat; boshqa bolalarning ismlari va baholari javobga kirmaydi.
- Jurnal intizomi: KPI bilan bir xil darslar va uch kunlik to‘ldirish muddati. Tasdiqlangan to‘liq kunlik o‘qituvchi yo‘qligi chiqariladi. “O‘tilgani qayd etilgan” jurnal mavzusi mavjudligini bildiradi; mustaqil dars kuzatuvi deb talqin qilinmaydi.
- Yuklama: haqiqiy fan biriktirish soatlari, amal davrlari kesishuvidagi eng yuqori haftalik yuklama. Me’yor xodim kartasidan, belgilanmasa 18 soat. Jadvaldagi kunlik me’yor mavjud jadval qoidalaridan olinadi.
- Xonalar: tanlangan jadvaldagi noyob vaqt slotlariga nisbatan bandlik. Tarixiy ochilmagan va jadvaldan o‘chirilgan darslar tiklanmaydi.
- Daraja guruhlari bir vaqtdaligi: sxemadagi faol guruhlarning ayni sana/boshlanish/tugash vaqtida rejalashtirilganligi. Reja bo‘lmasa foiz `—`.

### Moliya

Pul PostgreSQL `numeric` va Prisma `Decimal` bilan ikki kasrda hisoblanadi. Interfeysdagi ixcham `mln`/`ming` ko‘rinishining to‘liq summasi jadval, eksport va qiymat izohida saqlanadi.

**Tushum** haqiqiy pul kirimi, qaytarish va bekor qilishlarning `cashDelta` yig‘indisi. Boshlang‘ich qoldiq va kassalararo o‘tkazmalar tushum emas. **Hisoblangan va to‘langan** ayni hisoblar bo‘yicha chiqarilgan summa va ularga taqsimlangan to‘lovni solishtiradi; taqsimlanmagan avans tushumdan farq qiladi.

**Qarzdorlik** kesim sanasigacha bo‘lgan hisoblar, taqsimlash, tuzatish va bekor qilishlardan olinadi. Muddati kelmagan, 1–30, 31–60 va 60+ kun alohida. Sinf tanlanmasa oldingi yildagi yoki hozir sinfga biriktirilmagan moliyaviy o‘quvchilar ham hisoblanadi. **Chegirmalar** hisob satrlaridagi haqiqiy nusxadan; kassa filtri shu kassadan to‘lov taqsimlangan hisoblarni tanlaydi.

**Xarajatlar** haqiqiy xarajat/ish haqi kassa chiqimi; tasdiq kutilayotgan yozuvlar alohida. **Ish haqi fondi** tasdiqlangan/to‘langan/yopilgan hisob-kitob nusxasi. Yangi hisobda xodim turi nusxaga yoziladi; eski nusxada bo‘lmasa amaldagi profil turi ishlatiladi. **Daromad va xarajat** pul oqimi natijasi, fiskal foyda emas. Kassa qoldig‘i boshlang‘ich summa va barcha kirim/chiqim/o‘tkazmalarni hisobga oladi.

## Xabar va manba amallari

Muammoli davomatdan ota-onaga xabar, belgilanmagan davomatdan mas’ulga eslatma, xavf guruhidan joriy sinf rahbariga bildirishnoma va qarzdorlikdan moliya eslatmasi tayyorlanadi. Oldin qabul qiluvchi va matn ko‘rsatiladi; **Yuborish** bosilganda manba, amaldagi bog‘lanish va rozilik yana tekshiriladi. Moliyaviy eslatma Moliya bo‘limining joriy muddati o‘tgan qarzini ishlatadi; tarixiy qarzga avtomatik xabar yuborilmaydi. Takroriy so‘rov yangi xabar yaratmaydi.

Jarima taklifi mavjud Jarima bo‘limining ayni o‘quvchi/chorak tanlovini ochadi. Ota-ona kontaktini tuzatish va guruhga biriktirish o‘z manba sahifasida bajariladi. Hisobotdan baho, pul yoki jarima summasi tahrirlanmaydi.

## Yopiq davrlar

Yopilgan chorak/yil yoki yopilgan moliyaviy oylar uchun birinchi ko‘rishda shifrlangan, o‘zgarmas hisobot nusxasi olinadi. Bu davr yopilgan vaqtga orqaga qarab yaratilgan nusxa emas: ekranda **haqiqiy olingan vaqt** ko‘rsatiladi. Manba keyin o‘zgarsa eski raqam saqlanib, **Qayta hisoblash kerak** belgisi chiqadi. Vakolatli xodim sabab kiritib yangi tahrir yaratadi; eski tahrir o‘zgarmaydi. Ruxsat qamrovi o‘zgarsa eski kengroq nusxa berilmaydi.

## Eksport, saqlash va ulashish

Eksport barcha qo‘llangan qatorlarni oladi, faqat jadvalning ochiq sahifasini emas. Excel — jami 5 000 qator, PDF/chop etish — 1 000 qator, fayl — 12 MiB gacha. Chegara oshganda filtr toraytiriladi; yashirin qisqartirish yo‘q. XLSX kataklari matn, formulaga o‘xshash ism bajarilmaydi. Qaydnomada imzo joylari bor. Chop etish auditlangan PDF ochadi.

Telefon va ota-ona ismlarini niqoblash standart yoqilgan. Ochiq eksport ham foydalanuvchining joriy qamrovidan chiqmaydi. **Fon rejimi** faylni shifrlangan holda tayyorlaydi; vazifa holati sahifa qayta ochilganda tiklanadi. Bitta foydalanuvchiga bir vaqtda bitta, soatiga 10 ta fon eksporti; fayl bir soat amal qiladi. Sessiya yoki vakolat bekor qilinsa fayl berilmaydi.

**Saqlash va ulashish** hisobot filtrlarini saqlaydi (30 tagacha). Havola 1–168 soat, faqat tanlangan autentifikatsiyalangan xodimga. Qabul qiluvchi o‘z vakolati bilan qayta hisoblangan hisobotni ko‘radi. Havola tokeni URL fragmentida, serverda faqat xeshi saqlanadi. Havolani bekor qilish mumkin; ommaviy fayl havolasi yo‘q. Har eksport, nusxa, saqlash, ulashish va xabar amali auditga yoziladi.

## Ruxsatlar

| Foydalanuvchi | Qamrov |
| --- | --- |
| Direktor | Beshta sahifa |
| Buxgalter | Moliya hisoboti |
| Zavuch / yordamchi | Jurnal o‘qish/eksport huquqiga mos akademik hisobotlar; ota-onalar tabi O‘IBDO‘/MMIBDO‘ga |
| Sinf rahbari | O‘z sinflarining o‘quvchi/davomat/natijalari; o‘z jurnalini ko‘rish |
| O‘qituvchi | O‘z fani va biriktiruvlari, o‘z jurnalini to‘ldirish tabi |
| Kassir | Biriktirilgan kassalar bo‘yicha faqat Tushum; qarz/xarajat/ish haqi yopiq |
| Ota-ona / o‘quvchi | Faqat bog‘langan farzand / o‘zining O‘quvchi kartasi |

## Ishga tushirish

Yangi `202611080001_report_studio` migratsiyasi hisobot nusxalari, saqlangan tanlovlar, ulashish va fon eksporti metama’lumotlarini yaratadi. Chiqarishda amaldagi backup tartibidan so‘ng `npm run db:migrate`, `npm run build` bajariladi; API fon eksporti ishchisini ishga tushiradi. Mavjud biznes manbalariga ko‘chirma/demo raqamlar yozilmaydi. [Xavfsizlik va tekshiruvlar](HISOBOTLAR-XAVFSIZLIK.md).
