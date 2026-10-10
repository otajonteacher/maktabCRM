# O‘quvchilarni Excelga eksport qilish

Direktor **O‘quvchilar → Qidirish** yonidagi Excel/yuklash belgili tugmani bosadi. Tugma matnsiz, klaviatura va ekran o‘quvchisi uchun nomlangan; fayl tayyorlanayotganda takror bosish yopiladi. Excel kompyuterga `oquvchilar-YYYY-MM-DD.xlsx` nomida yuklanadi.

## Fayldagi ma’lumot

Maktabning **barcha** o‘quvchi kartalari olinadi: qabulga tayyor, faol, to‘xtatilgan, chiqarilgan va bitirgan. Sahifadagi qidiruv, holat/sinf/o‘quv yili filtri va sahifalash eksportni cheklamaydi. Sinflar sonli bosqich/belgi, sinf ichida doimiy raqamning son qismi bo‘yicha; hozir sinfsiz kartalar oxirida turadi.

Bir kartaga bir qator va 21 ustun: ichki raqam, familiya/ism/otasining ismi, tug‘ilgan sana, jins, hozirgi sinf, o‘quv yili, qabul sanasi va holat; amaldagi vasiy familiya/ism/otasining ismi, qarindoshligi, ikki telefon, email, Telegram va uchta aloqa/vakolat holati. Sinf va qabul sanasi serverning `Asia/Tashkent` bo‘yicha bugungi amaldagi sinf bog‘lanishidan olinadi. Tarixiy sinflar va bekor qilingan vasiy kontaktlari bu faylga kirmaydi. Vasiy yoki hozirgi sinf bo‘lmasa tegishli kataklar bo‘sh. Bir ota-ona ikki farzandga bog‘langan bo‘lsa, har farzand qatorida uning kontakti bor.

Ko‘k sarlavha, oq qalin yozuv, 42 balandlikdagi birinchi qator, qotirilgan A2 nuqtasi, mos ustun kengliklari, yupqa chegaralar va navbatma-navbat och fon qo‘llanadi. Barcha kataklar aniq matn: YYYY-MM-DD sanalar, `+` telefon va `=`, `+`, `-`, `@` bilan boshlanuvchi qiymatlar formula qilib yozilmaydi; URL faol hyperlinkga aylantirilmaydi. Makros, tashqi havola yoki bajariladigan obyekt yaratilmaydi.

Bu o‘qish uchun hisobot. Importda **Excel namunasini olish** orqali olingan v3 shablonni ishlating: uning versiyasi, texnik ustunlari va CREATE/CONTACTS qoidalari saqlanadi. Eksport hech qanday akkaunt, vakolat yoki bot bog‘lanishini yaratmaydi.

## Ruxsat va limitlar

`POST /api/students/export` faqat DIRECTOR va amaldagi sessiya bilan, Origin/CSRF himoyasi orqali ishlaydi. So‘rov tanasi faqat `{"scope":"ALL"}`; mijoz maktab, foydalanuvchi IDsi, filtr yoki qo‘shimcha maydon bera olmaydi. Baza qamrovi server aniqlagan maktab bilan cheklanadi. Tranzaksiyada rol, sessiya va securityVersion qayta tekshiriladi; o‘quvchi/sinf/vasiy ma’lumotlari ilovaning maktab yozuvlari qulfida birga olinadi.

Bir direktor uchun bitta, bir API jarayonida jami ikkita parallel eksport; direktor uchun 15 daqiqada beshta tayyorlash urinishi. Hajm chegarasi 50 000 karta **va** 32 MiB jadval XML mazmuni: uzun qiymatlarda hajm limiti kartalar sonidan oldin tugashi mumkin. Limit oshsa fayl qisqartirib berilmaydi, aniq xato qaytadi. Avvalgi eski kartada bir nechta amaldagi vasiy qolgan bo‘lsa, direktor ularni kartada tartibga keltiradi; eksport bitta vasiyni indamay tashlab ketmaydi.

Fayl serverda disk, public katalog yoki keshga yozilmaydi; javob `no-store` va `nosniff`. Zarur audit faqat tayyorlash hodisasi, server aktyori, qamrov, format va karta/vasiyli karta sonlarini yozadi; ism, tug‘ilgan sana yoki kontakt qiymatlarini yozmaydi. Audit bajarilmasa fayl berilmaydi va yaratilgan buffer tozalanadi. Muvaffaqiyatli javob yakunlanganda ham buffer tozalanadi. Audit fayl tayyorlanganini bildiradi; tarmoq uzilganda uni kompyuterga to‘liq olganlik dalili emas.

Yuklangan faylda shaxsiy ma’lumotlar bor. Direktor uni vakolatli joyda saqlaydi; ilova yuklangan mahalliy nusxani keyinchalik bekor qila olmaydi. Lokal sinov dalillari va tekshirilmagan production/Windows chegaralari [tekshiruv qaydida](OQUVCHILAR-TEKSHIRUV.md).
