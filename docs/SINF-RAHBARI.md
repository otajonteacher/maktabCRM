# Sinf rahbari kabineti

Sinf rahbarligi alohida login yoki `User.role` emas. Direktor Sinflar sahifasidagi **Sinf rahbari** maydonida mavjud o‘qituvchini biriktiradi. Faol o‘quv yilining faol sinfi uchun o‘qituvchi menyusiga **Mening sinfim · sinf kodi** qo‘shiladi. Bir nechta sinf bo‘lsa, kabinetda sinfni tanlash mumkin.

## Ko‘rinishlar

- Bosh sahifada Mening darslarim birinchi tab sifatida saqlanadi, Sinf davomati ikkinchi bo‘ladi.
- Sinf paneli: sinf va maktabning fanlar kesimidagi o‘rtachasi, oxirgi yetti kun davomati, e’tibor talab qiladigan holatlar va barcha joriy o‘quvchilar ro‘yxati.
- O‘quvchilarim: shu sinf ro‘yxatiga to‘g‘ridan-to‘g‘ri kirish, qidiruv va xavf/kabinet filtrlari. Sahifalash orqali o‘quvchilar yashirilmaydi; jadval ixcham, kichik ekranda ichidan suriladi.
- Sinf davomati: kunlik dars matritsasi, hafta va oylik muammolar. Birinchi dars bo‘yicha kunlik davomat hisoblanadi; keyingi darsni qoldirish alohida muammo sifatida ko‘rsatiladi. Dars belgilarini fan o‘qituvchisi kiritadi.
- Sinf o‘zlashtirishi: fan filtri, rangli jadval, qaydnoma va xavf guruhi. Xavf mezoni: o‘rtacha <65% yoki oylik davomat <90%. Belgilanmagan baho nolga almashtirilmaydi. Yakunlangan chorakda saqlangan yakuniy natija ishlatiladi.
- Intizom: tizim takliflarini tasdiqlash/rad qilish, sinf yozuvlari, e’tirozga izoh va taqdirlash. E’tirozni zavuch hal qiladi. Og‘ir mezon va direktor choralarining amaldagi cheklovlari saqlanadi.
- Ota-onalar: niqoblangan kontaktlar, shu sinfga yuborilgan o‘z xabarlari va haqiqiy kabinet faolligi. Kabinet faolligi vasiy profilidagi oxirgi kirish va blok holatidan olinadi.
- Vazifalar va choralar: jarima chegarasida tizim yaratgan vazifalar, saqlanadigan qadamlar, uchrashuv va yakunlash tarixi. Yangi chora uchun boshlang‘ich muddat 7 kun. Oldingi vazifalarga taxminiy muddat yozilmaydi. 20 ballik direktor chorasi sinf rahbari tomonidan yopilmaydi.
- O‘quvchi kartasi: umumiy, fanlar, davomat, intizom, ota-ona va shaxsiy izohlar.

## Amallar va ruxsatlar

Telefon **Ko‘rsatish** orqali sabab va mavjud qayta tasdiqdan keyin 10 daqiqaga faqat oynada ochiladi. Sabab auditga yoziladi; raqam auditga, brauzer xotirasiga yoki eksportga to‘liq yozilmaydi. Aloqa tugagan, vasiy faol bo‘lmasa/o‘chirilgan yoki sinf rahbarligi olib tashlangan bo‘lsa, ochish rad etiladi.

Sababli yo‘qlik mavjud ariza oqimidan foydalanadi: oldindan tekshirish → ariza → ixtiyoriy tekshirilgan hujjat (PDF/JPG/PNG, 2 MB) → tasdiq. Uch kundan uzun davrni zavuch/direktor tasdiqlaydi. Oldin tasdiqlangan intizom jarimasi avtomatik bekor qilinmaydi; e’tirozni vakolatli xodim ko‘radi.

Xabar kabinet va sozlangan bo‘lsa SMS orqali, faqat tanlangan sinf ota-onalariga yuboriladi. Auditoriya va mazmun oldindan ko‘riladi, tizimdagi limitlar/tasdiqlash talablari qo‘llanadi. Qoralama umumiy Axborotnoma bo‘limida davom ettiriladi. Moliya qulflangan, Telegram ulanmagan, ota-ona javob yozmaydi. Direktorning mavjud Axborotnoma vakolatini cheklashi chetlab o‘tilmaydi.

Excel/PDF mavjud hisobot eksport vakolati, sabab, qayta tasdiq, suv belgisi va audit bilan beriladi. Faqat tanlangan sinf chiqariladi. Sertifikat uchun chorak tugashi va taqdirlashni direktor tasdiqlashi kerak.

Yordam rejasi va shaxsiy izohlar faqat muallifiga ko‘rinadi. E’tiroz izohlari va vazifa natijalari tegishli sinf tarixida saqlanadi. Bular `HomeroomEntry`da shifrlanadi; yozuv o‘zgartirilmaydi va o‘chirilmaydi. Takroriy so‘rov kaliti muallif va mazmunga bog‘langan. Har bir yozuv majburiy atomar audit bilan saqlanadi. Vazifa versiyasi parallel o‘zgarishni aniqlaydi; yopilgan chorakka qadam yozib bo‘lmaydi.

Zavuchga bildirish tanlansa, faqat faol O‘IBDO‘/MMIBDO‘ xodimlarining kabinetiga chora bajarilgani haqida xabar yaratiladi. Maxfiy natija matni bildirishga ko‘chirilmaydi. Ota-onaga qo‘shimcha xabar avtomatik yuborilmaydi.

## Ma’lumot chegaralari

Yangi `/homeroom` API har safar haqiqiy sessiya, ish holati va sanalari, joriy sinf rahbarligi, o‘quvchi biriktiruvi va modul huquqlarini tekshiradi. Maktab bilan taqqoslash serverda umumlashtiriladi; boshqa sinflarning o‘quvchi yoki kontakt IDlari qaytarilmaydi. Moliyaviy ma’lumot qaytarilmaydi. Sinf rahbarligi olib tashlansa, oldingi havola yoki takroriy yozuv kaliti bilan kirish davom etmaydi.

Birlashtirilgan kabinetga o‘quvchilar, baholar, davomat, intizom, ota-onalar va Axborotnoma o‘qish vakolatlari kerak. Baholar maydoni yashirilgan bo‘lsa, bu birlashtirilgan ko‘rinish ochilmaydi. Direktor bergan cheklangan vakolatlar saqlanadi. Bo‘sh holatlar sun’iy ism yoki raqamlar bilan to‘ldirilmaydi.

## Chiqarish

`202611170001_homeroom_workspace` migratsiyasini API bilan birga qo‘llash kerak. U shifrlangan, qo‘shiladigan yozuvlar jadvali, sinf bo‘yicha RLS, majburiy audit va choralarning muddat maydonlarini qo‘shadi. Production ma’lumotlari ishlab chiqish va brauzer sinovlarida ishlatilmaydi.
