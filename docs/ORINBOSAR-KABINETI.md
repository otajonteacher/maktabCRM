# O‘quv ishlari bo‘yicha direktor o‘rinbosari kabineti

Faol `ASSISTANT` hisobi, amaldagi `OIBDO` xodim profili va `DEPUTY` xavfsizlik roli yangi kabinetga kiradi. Oddiy yordamchi va MMIBDO‘ mavjud kabinetida qoladi; MMIBDO‘ning eski domen vakolatlari kengaytirilmaydi. Faolsiz, ishdan ketgan, muddati tugagan yoki xavfsizlik versiyasi yangilangan hisob qayta tekshiriladi.

## Ko‘rinish va maktab identifikatsiyasi

Yuborilgan namunalar asosida 192px vertikal menyu, gorizontal yuqori panel, 22px sarlavha, 11–12px jadval va 29–30px tugmalar qo‘llanadi. Ichki menyular doim ochiq. Tor ekranda yon menyu alohida ochiladi, jadval o‘z chegarasi ichida suriladi.

Maktab nomi, qisqa nomi, logotip, menyu va tugma ranglari `School` yozuvidan olinadi. Kabinetlar autentifikatsiyalangan `/school/identity/logo`dan foydalanadi; anonim kirish ekranida `/branding` saqlanadi. Bu endpointlarda mijoz ixtiyoriy maktab IDsi tanlay olmaydi. O‘IBDO‘ paneli brendni fokus qaytganda va har 15 soniyada yangilaydi; bu fon so‘rovi sessiyaning faol vaqtini uzaytirmaydi. Boshqa kabinetlar ham ayni `School` manbasidan o‘qiydi.

## Sahifalar va amallar

- Bosh sahifa: bugungi haqiqiy davomat, tasdiq kutayotgan yozuvlar, jurnali to‘ldirilmagan darslar, zamena kerak darslar va yaqin imtihonlar. Bo‘sh bazaga namuna raqamlari qo‘yilmaydi.
- Tasdiqlashlar: jarima/rag‘bat, ota-ona e’tirozi, axborotnoma, jurnal tuzatish so‘rovi va o‘qituvchi yo‘qligi. Sabab va versiya talab qilinadi; har bir tur o‘zining mavjud domen qoidalari bilan tasdiqlanadi. E’tirozning hujjati mavjud qamrovli himoyalangan endpoint orqali ochiladi.
- Asosiy jadval: sinf, o‘qituvchi, xona va to‘qnashuv tablari, haqiqiy haftalik soatlar, dars qo‘shish/tahrirlash va nashr qilish. Standart tanlov — bugungi chorak. Fan, biriktirilgan o‘qituvchi/guruh, xona va dars vaqti bazadan olinadi. Server preview, saqlash va nashrda to‘qnashuv hamda qamrovni tekshiradi. Daraja/sinf guruhlarining birgalikdagi darsi saqlanadi. Yangi biriktirish yaratish darsning bitta katagini o‘zgartirish deb yashirilmaydi.
- Zamena: bugun kerak, tayinlangan, yo‘qlik so‘rovlari va oylik tarix. Nomzodning malakasi, bandligi va yuklamasi mavjud tekshiruvdan o‘tadi. Tayinlov o‘qituvchining qabul javobini kutadi; jurnal va xabarnomalar mavjud zamena oqimida ochiladi. Oylik ko‘rinishni o‘qish fayl eksporti hisoblanmaydi.
- Elektron jurnal: oy/sinf/fan/o‘qituvchi filtrlari, rejalashtirilgan darslar bo‘yicha to‘ldirish, bo‘sh mavzu va kech to‘ldirish nazorati. Tafsilotda o‘qituvchining shaxsiy izohi qaytarilmaydi. Kech to‘ldirish — dars boshlanganidan 24 soat o‘tib birinchi to‘ldirish qaydi.
- Davomat: bugungi sinflar, belgilanmagan darslar va so‘nggi 30 kundagi muammoli o‘quvchilar. Muammoli mezoni — kamida 3 qayd etilgan sababsiz kun; ketma-ketlik saqlangan dars kunlari bo‘yicha hisoblanadi. Tasdiqlangan sababli yo‘qliklar natijaga tatbiq etiladi. Eslatma sinf rahbari/o‘qituvchiga odatiy axborotnoma preview va yuborish oqimi bilan tayyorlanadi.
- Imtihonlar: haqiqiy haftalik jadval, natija nazorati va qog‘ozdagi 100 ballik imtihon yaratish. Sinf/guruh, xona, nazoratchi, vaqt va natija kiritish muddati tekshiriladi. Natijani o‘qituvchi kiritadi; javob kalitlari bu paneldan olinmaydi.
- O‘quvchilar: sinf tartibida, qidiruv va holat filtrlari bilan faqat ko‘rish. Joriy baholar o‘rtachasi yakuniy chorak natijasi sifatida berilmaydi. Ota-ona telefoni niqoblanadi va ko‘rish auditi saqlanadi; o‘quvchi/ota-ona qo‘shish amali yo‘q.
- O‘qituvchilar: fanlar, sinf rahbarligi, haftalik dars soni, jurnal intizomi va ish holati. Telefon, maosh, shaxsiy hujjat yoki hisob paroli qaytarilmaydi.
- KPI: direktor biriktirgan qo‘lda baholanadigan mezonlar. “Ochiq dars” oynasidagi beshta 1–5 baho serverda tasdiqlangan mezon og‘irligiga mos hisoblanadi; mijoz yakuniy ballni yubora olmaydi. Kuzatuv sanasi sikl choragi ichida bo‘lishi shart. Boshqa qo‘lda baholanadigan mezonlar mavjud RUBRIC/BOOLEAN qoidalarini saqlaydi. Yakuniy tasdiq direktorda.
- Hisobotlar va axborotnomada mavjud modullar, profilda faqat o‘z ma’lumoti, o‘z sessiyalari va o‘z faoliyati ishlatiladi.

## Jurnalni vaqtli tuzatish so‘rovi

O‘qituvchi faqat o‘zining mavjud, kelajakdagi bo‘lmagan va bekor qilinmagan darsi uchun sabab bilan so‘rov yuboradi. Bir dars uchun bir kutilayotgan so‘rov saqlanadi; so‘rov kaliti takrorini tekshirish mavjud. O‘IBDO‘ tasdiqlasa, o‘qituvchi va darsga bog‘langan 1–24 soatlik `JournalGrant` (standart 4 soat) qaror bilan bir tranzaksiyada yaratiladi. Rad etish ruxsat yaratmaydi. Yopilgan chorak himoyasi saqlanadi; tasdiqning o‘zi bahoni o‘zgartirmaydi. So‘rov, qaror, grant va audit rollback/versiya nazorati bilan himoyalangan.

Yangi `JournalCorrectionRequest` jadvali uchun `202611200002_deputy_journal_requests` migratsiyasi kerak. Productionda mavjud tartib bo‘yicha `npm run db:generate` va `npm run db:migrate`, so‘ng build/restart bajariladi. Migration ilova roliga o‘chirish huquqini bermaydi; boshlang‘ich va terminal holat triggerlari hamda majburiy audit tekshiruvi bor.

## Vakolat va ma’lumot chegarasi

Yangi `/deputy/*` ma’lumotlari har bir so‘rovda O‘IBDO‘ning amaldagi profilini hamda tegishli modul/maydon ruxsatini tekshiradi. Bosh sahifa va tasdiqlashlar tarkibidagi ichki modul ham yashirilgan huquqni chetlab o‘tmaydi. Moliya va xodim hisoblarini boshqarish eski qo‘shimcha ruxsat mavjud bo‘lsa ham O‘IBDO‘ uchun yopiq; akademik hisobot unga moliyaviy bo‘lim bermaydi. O‘quvchi, ota-ona va xodim hisoblarini yaratish mavjud domen cheklovlari bilan rad etiladi.

PDF/XLSX faqat avtorizatsiyadan so‘ng, mavjud sabab/qayta tasdiq/suv belgisi/audit bilan beriladi. So‘rov va eksportlar o‘qituvchining shaxsiy izohi, tibbiy hujjati, maoshi yoki moliyaviy summalarni yashirincha qo‘shmaydi. Katta natijalar belgilangan chegaradan oshsa server xato qaytaradi; statistikani soxta raqam bilan to‘ldirmaydi.
