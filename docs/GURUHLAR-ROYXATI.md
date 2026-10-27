# Guruhlar ro‘yxati

`/dashboard/groups/list` “Fan rejasi” menyusi o‘rnini oladi. Eski `/dashboard/groups/plans` manzili faqat tasdiqlangan katalog ID filtrlarini yangi ro‘yxatga yo‘naltiradi. Butun sinf biriktiruvini yakunlash “Sinf guruhlari”dagi band katak tafsilotida, sabab va eski versiyani tekshirish bilan saqlanadi. Fan biriktirishlari bazadan o‘chirilmaydi: dars jadvali, imtihon va a’zolik tarixi ularga bog‘liq.

## Qamrov va vakolat

- Direktor barcha guruhlarni ko‘radi va boshqaradi.
- ASSISTANT akkaunti faqat shu maktabdagi faol, joriy ish davridagi MMIBDO/OIBDO xodim kartasiga bog‘langan bo‘lsa boshqaradi. Oddiy yordamchi avtomatik vakolat olmaydi.
- TEACHER faqat faol, o‘z akkauntiga bog‘langan o‘qituvchi kartasi va guruhning amaldagi o‘qituvchi biriktiruvi doirasida o‘qiydi. Arxiv guruhda oxirgi kun biriktiruvi ishlatiladi; boshqa o‘qituvchiga o‘tgan guruh ochilmaydi.
- Buxgalter, ota-ona va o‘quvchi uchun endpointlar yopiq. Menyu yashirilishidan tashqari, har bir katalog, statistika, batafsil ko‘rish, tarix, jadval, chop etish va eksport serverda tekshiriladi.
- Yozuv va eksportlar sessiya/foydalanuvchi hamda maktabni bloklash va qayta tekshirish bilan bajariladi. Qidiruv POST tanasida; ism, telefon yoki qidiruv matni URL, localStorage va oddiy loglarda saqlanmaydi.

## Kundalik ko‘rinish

Sinf va daraja guruhlari bitta ro‘yxatda. Faol o‘quv yili standart; boshqa yil tanlanadi. Jadval, o‘qituvchi va o‘quvchi ko‘rinishi 25 tadan serverda sahifalanadi. Fan, sinf/bosqich, o‘qituvchi, tur, holat va tez filtrlar mavjud. Guruh qatori ro‘yxatni shu joyda ochadi; o‘quvchilar yashirin qismda alohida vakolatli so‘rov bilan olinadi.

Faol guruhlar maktab yili/sxema/guruh faol va davri tugamagan guruhlardir; kelgusi guruh ham faol reja hisoblanadi. Tugagan yoki nofaol guruhlar “Arxiv”da. Guruh soni/darajasi real saqlangan ma’lumotdan hisoblanadi. “To‘lgan” — joriy o‘quvchilar soni sig‘imga teng yoki katta. Biriktirilmaganlar — amaldagi sxema uchun sinfdagi faol/sinovdagi, a’zoligi yo‘q takrorlanmas o‘quvchilar; o‘qituvchiga begona sinf statistikasi berilmaydi.

O‘qituvchining jami o‘quvchilari takrorlanmas shaxslar bo‘yicha, a’zoliklari esa alohida sanaladi. Yuklama — filtrdagi guruhlar soni; haftalik soat degani emas. Direktor pastki/yuqori chegarani versiya nazorati bilan sozlaydi (standart: 2 tadan kam — kam; 5 tadan boshlab — yuqori).

## Amallar va tarix

O‘qituvchi almashtirish bugundan (kelgusi guruh uchun boshlanishidan) yangi davr yaratadi, eski biriktirish sanasi saqlanadi. Faqat shu fan va butun qolgan davrga mos o‘qituvchi qabul qilinadi. Sig‘im DBdagi tarix va kelgusi a’zolik chegaralariga, sinf ichida guruhlar sig‘imi yig‘indisi sinf sig‘imiga tekshiriladi.

Xona guruhning asosiy xonasidir. Bu amal avvalgi yoki kelgusi dars jadvalini yashirincha qayta yozmaydi. Xona shu maktabniki, faol va guruhga yetarli bo‘lishi kerak; amaldagi guruhga biriktirilgan xonani kichraytirish/yopish DBda ham to‘xtatiladi.

Arxivlash amaldagi/kelgusi a’zoligi yoki kelgusi darsi bor guruhda rad etiladi. Tarix va guruhning o‘zi o‘chirilmaydi. Bir nechta guruh amali bitta tranzaksiya: begona ID, eski versiya, mos kelmagan fan yoki sig‘im sabab xato bo‘lsa hammasi qaytadi. Har bir guruh o‘zgarishi auditga yoziladi. Ichki guruhning xona o‘zgarishi ham kechiktirilgan DB audit talabiga kiradi; zavuch faqat aniq yangi amal bilan va faol xodim qamrovida ruxsat oladi.

A’zolik tarixi alohida oynada qidiruv va sahifalash bilan. Ichki guruhda o‘zgarmas voqealar jurnali; eski daraja guruhlarida saqlangan a’zolik davrlari ko‘rsatiladi. O‘qituvchiga faqat o‘z guruhiga tegishli, o‘zi biriktirilgan davrdagi yozuvlar beriladi. Guruhni to‘liq ko‘rish ustunlarda barcha ruxsatli guruhlar/o‘quvchilarni ochadi; direktor mavjud boshqaruv sahifasiga ham o‘ta oladi.

Eksport va chop etish serverda yangidan vakolat tekshiradi va audit yozadi; faqat ism/kod/sinf, guruh/o‘qituvchi/xona maydonlari chiqadi. Kontaktlar, login va shaxsiy hujjatlar berilmaydi. XLSX kataklari aniq matn, formulalar yoki tashqi havolalar emas. Bir eksport 100 guruh/5000 a’zolikkacha, foydalanuvchiga 15 daqiqada 10 ta, servisga 2 parallel eksport. Chop etish ma’lumoti faqat vaqtincha React holatida, chop etish tugagach yoki filtr almashgach tozalanadi.

## Chiqarish

Yangi migration: `202610270001_group_directory`. U avvalgi guruh/a’zolik ma’lumotlarini qayta yozmaydi, asosiy xona uchun nullable bog‘lanish va yuklama sozlamalarini qo‘shadi. Deployda `npm run db:migrate` kerak. Paketlar o‘zgarmagan.
