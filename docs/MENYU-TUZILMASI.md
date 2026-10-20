# Direktor menyusi

Mavjud direktor sahifalari beshta bo‘limga guruhlandi: **Asosiy**, **O‘quv jarayoni**,
**Kadrlar va nazorat (HR)**, **Moliya va hisobot**, **Tizim va aloqa**.
Ichki menyular dastlab ochiq; sarlavhasidan yopish va qayta ochish mumkin.
Tanlangan sahifa ichki menyuda belgilanadi. Telefonda havola tanlanganda yon menyu yopiladi.
Yon menyuning skroll chizig‘i yashirilgan; sichqoncha, klaviatura va telefon orqali
surish saqlangan. Qabulxona (Lidlar) bandi buyurtmachi qaroriga ko‘ra menyudan olib tashlangan.

Direktor yon menyusi va yuqori paneli to‘q ko‘k (`#14213D`), tanlangan menyu bandi
sariq (`#FCA311`). Guruh sarlavhalari va qulfli bandlar alohida och fon olmaydi.
Yozuv, ikonlar, xabarlar tugmasi, profil va fokus belgisi shu ranglarga moslashtirilgan.
Bu ranglar direktor navigatsiyasiga tegishli; sahifalardagi maktab brendi saqlanadi.

## Hozircha qulfli bandlar

| Band | Holati |
| --- | --- |
| Ota-onalar | Alohida umumiy ro‘yxat sahifasi hali yo‘q. Mavjud ota-ona/vasiy amallari o‘quvchi kartasida ishlaydi. |
| Xarajatlar va Ish haqi | Alohida xarajat va ish haqi sahifalari hali yo‘q. |
| SMS shlyuz | Shlyuzni sozlash interfeysi hali yo‘q. Mavjud SMS yuborish, limit va yetkazish holatlari Xabarlar sahifasida qoladi. |

Qulfli bandlar bosilmaydi va sahifaga olib bormaydi. Qulf belgisi va «Hali tayyor emas»
izohi bor; ular yangi server ruxsati yoki yangi funksiya yaratmaydi.

## Mavjud funksiyalarga o‘tish

- **O‘quvchilar → Ro‘yxat**: `/dashboard/students`.
- **O‘quvchilar → Arxiv / Bitiruvchilar**: `/dashboard/students?status=GRADUATED`.
  Mavjud holat filtri ishlatiladi: «Bitirgan» yoki «Chiqarilgan»ni tanlab qidirish mumkin.
  Ro‘yxatga qaytganda boshlang‘ich filtr tozalanadi.
- **Sinflar va Guruhlar**: mavjud Sinflar, Sinf guruhlari, Daraja guruhlari va Fan rejasi.
- **Dars jadvali**, **Davomat**, **Elektron jurnal**, **Imtihonlar**: mavjud manzillar.
- **Xodimlar**, **Xodimlar KPI**, **Jarima va rag‘bat**: mavjud manzillar.
  Jarima va rag‘bat o‘quvchilar uchun, KPI xodimlar uchun qoladi.
- **Moliya**: mavjud beshta sahifa; yangi xarajat/ish haqi hisoblari yaratilmaydi.
- **Hisobotlar**: o‘quvchilar/guruhlar, davomat, o‘zlashtirish, darslar/jurnal va moliya.
  Mavjud umumiy hisobot `/dashboard/reports` orqali saqlangan; yon menyuda alohida
  «Umumiy holat» takrorlanmaydi. Bosh sahifa ma’lumotlarini hisoblash o‘zgarmaydi.
- **Axborotnoma**: Xabarlar va E’lonlar. Kelgan xabarlarga yuqoridagi qo‘ng‘iroqdan kiriladi.
- **Xavfsizlik va Huquqlar**: Foydalanuvchilar, Xodimlar kirish ma’lumotlari,
  Huquqlar, Sessiyalar va O‘zgarishlar jurnali.
- **Maktab sozlamalari**: Umumiy sozlamalar, O‘quv yillari, Choraklar, Fanlar, Xonalar.
  O‘quv kataloglari `/dashboard/academic?section=years|terms|subjects|rooms` orqali
  kerakli tabni ochadi. Eski `/dashboard/academic` manzili ham ishlaydi.

## Chegaralar va tekshiruv

Menyu direktorning mavjud rol tekshiruvidan keyin ko‘rsatiladi. Boshqa rollarning
kabinetlari va serverdagi autentifikatsiya, ruxsatlar, eksport hamda audit qoidalari
o‘zgartirilmagan. Menyuni yashirish serverdagi ruxsat tekshiruvining o‘rnini bosmaydi.

Qabul mezonlari: bo‘limlar tartibi, qulfli bandlarning bosilmasligi, mavjud havolalar,
tanlangan sahifa belgisi, tab/filtr almashishi, telefon menyusi va ruxsatsiz rollarda
direktor menyusi ko‘rinmasligi. Brauzer dizayn sinovlarida faqat sun’iy javoblar,
HTTP/SQL xavfsizlik sinovlarida esa alohida mahalliy test bazasi ishlatiladi.
