# Foydalanilmagan guruhni o‘chirish

Sinf ichidagi guruhlar uchun yangi o‘chirish oynasi 2→0, 3→2, 4→3 qoidasini bajaradi. Ikki guruhdan birini o‘chirish so‘ralganda, ikkala guruh va sxema bir tranzaksiyada bekor qilinadi. Sinf/fan bandligi ham yakunlanadi, tekshirilgan importlar bekor qilinadi; yangi bo‘linishni qayta yaratish mumkin. Uch/to‘rt guruhdan bittasi o‘chirilganda boshqa guruh sig‘imi, o‘qituvchisi va a’zoligi qayta taqsimlanmaydi.

“Ishlatilmagan” — guruhga hech qachon o‘quvchi yoki o‘qituvchi yozuvi biriktirilmagan, dars jadvali, jurnal yoki imtihon bog‘lanishi yo‘q. Tugatilgan va nol uzunlikka bekor qilingan biriktirish ham tarix sanaladi. Ikki guruhning birida shunday yozuv bo‘lsa, ikkala guruhni o‘chirish rad etiladi. O‘quvchi/o‘qituvchi ajratib bo‘shatish orqali bu shartni chetlab bo‘lmaydi. Tarixli guruhlarda yakunlash/arxivlash ishlatiladi.

Kamida ikkita guruh talabi sinf ichidagi bo‘linishga tegishli. Daraja guruhlari mustaqil: bitta foydalanilmagan daraja guruhi o‘chiriladi, uning yonidagi boshqa daraja guruhi saqlanadi.

## Qayerda

- Sinf guruhidagi ustun tepasida savatcha.
- Daraja guruhidagi o‘chirish ikonkasi.
- Guruhlar ro‘yxatida qatorni ochish → Amallar → Foydalanilmagan guruhni o‘chirish. Kelgusi davrda ochilgan foydalanilmagan guruhlar ham shu yerdan o‘chiriladi.

Uchala joy bitta `UnusedGroupDelete` oynasi bilan bir xil server oqimini ishlatadi. Sinf guruhidagi ishlamaydigan eski `DELETE /groups/:id` murojaati olib tashlandi.

## Xavfsizlik

Direktor yoki shu maktabdagi faol, akkauntiga bog‘langan MMIBDO/OIBDO yordamchi ruxsat oladi. O‘qituvchi, umumiy yordamchi, buxgalter, ota-ona va o‘quvchi o‘chira olmaydi. Har bir endpoint CSRF va sessiya tekshiruviga ega; vakolat obyekt qidirilishidan oldin tekshiriladi.

`POST /group-deletion/:id/preview` versiyani tekshiradi va o‘chadigan guruhlar ro‘yxati, qoladigan guruhlar soni va shifrlangan 10 daqiqalik tasdiqni beradi. Tasdiq maktab, aktyor, sessiya, guruh va manba holatiga bog‘langan. Ro‘yxatda shaxsiy kontaktlar qaytarilmaydi. `POST /group-deletion/:id/confirm` sababni talab qiladi, foydalanuvchi/sessiya va maktab yozuvlarini bloklab, barcha biriktirishlar, versiyalar, davr va aynan tasdiqlangan guruhlar tarkibini qayta tekshiradi. 3 tadan bittasiga berilgan tasdiq holat 2 taga o‘zgarsa, ikkisini yashirincha o‘chirmaydi — qayta ochish talab qilinadi.

O‘chirish `active=false, deletedAt` orqali ro‘yxatdan olishdir; audit, identifikator/kod va mavjud tarix jismonan o‘chirilmaydi. Har bir guruh va sxema bekor qilinishi server aktyori/sabab bilan auditlanadi. Bitta audit xatosida barcha o‘zgarishlar qaytadi.

`202610270002_unused_group_deletion` migratsiyasi kechiktirilgan baza cheklovini qo‘shadi. Eski o‘chirish, arxivlash va to‘g‘ridan-to‘g‘ri SQL orqali ham amaldagi fan davrida ikkita sinf guruhini bitta qilib bo‘lmaydi. Yangi boshqariladigan sxemada yakuniy holatda yagona guruhni kiritish/reaktivatsiya ham rad etiladi. Cheklov tranzaksiya yakunidagi holatni va kelgusi sanalarni hisobga oladi; o‘zaro turli davrlardagi guruhlar sun’iy ravishda ikkita deb sanalmaydi. Avvaldan mavjud eski yakka guruhlar migratsiyada qayta yozilmaydi.

Deploy: `npm run db:migrate`. Paketlar va Prisma modeli o‘zgarmagan; `npm ci` kerak emas.

## Xato yaratilgan guruhni bekor qilish

Avval biriktirilgan va keyin bo‘shatilgan guruh uchun alohida amal mavjud. Tugatilgan a’zolik/o‘qituvchi tarixi bekor qilishga to‘sqinlik qilmaydi. Hozirgi va kelgusi biriktirishlar, kelgusi dars jadvali, jurnal, imtihon yoki guruhga manba sifatida bog‘langan moliyaviy operatsiya bekor qilishni to‘xtatadi. Tugagan va nol uzunlikka bekor qilingan jadval qatorlari ham saqlanadi; jurnal/dars yozuvi bo‘lsa faqat arxivlash mumkin.

Sinf ichidagi oxirgi ikki guruh bir tranzaksiyada bekor qilinadi va barcha rejalarning qolgan davri yakunlanadi. 3/4 guruhdan faqat tanlangani bekor qilinadi. Mustaqil daraja guruhida faqat tanlangan guruh ta’sirlanadi. `cancelledAt` va sabab saqlanadi, `deletedAt` qo‘yilmaydi: “Guruhlar ro‘yxati → Holat: Arxiv”da “Bekor qilingan” belgisi bilan ko‘rinadi. Kod noyobligi va barcha tarix saqlanadi. Bekor qilingan guruh o‘zgartirilmaydi va faollashtirilmaydi.

Amal sinf guruhi ustunidagi “Amallar”, daraja guruhi tafsiloti va guruhlar ro‘yxatining kengaytirilgan qatorida bor. Kamida 5 belgili sabab talab qilinadi. Alohida preview/confirm tokeni actor, sessiya, maktab, guruh va aniq holatga bog‘langan; o‘chirish tokeni bekor qilishga va aksincha ishlamaydi. Tasdiqda sessiya, vakolat, barcha bog‘lanishlar va juftlik qayta tekshiriladi. DB cheklovi oxirgi bitta sinf guruhi qolishiga yo‘l qo‘ymaydi; bekor qilish audit bilan atomar.
