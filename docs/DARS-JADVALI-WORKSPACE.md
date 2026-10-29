# Dars jadvali: qo‘lda joylashtirish va Excel importi

`Dars jadvali → Asosiy dars jadvali` haftalik qoralamani ko‘rsatadi. Jadvalni
kompyuterdagi boshqa dastur yoki Excelda tayyorlab yuklash mumkin. Maktab
ma’lumotlari tashqi xizmatga yuborilmaydi. Avtomatik tuzish tugmasi olib tashlangan.

## Fan va o‘qituvchi biriktirish

Yangi menyuda o‘quv yili, sinf, fan, o‘qituvchi, haftalik soat va davr belgilanadi.
O‘qituvchilar mavjud xodimlar bazasidan olinadi; shu fan bo‘yicha amaldagi malakasi,
ish holati va butun davrda ishlashi serverda tekshiriladi. Alohida xodim yaratilmaydi.
Bir sinf/fanda davrlar ustma-ust kela olmaydi. Guruh rejasi mavjud bo‘lsa,
o‘qituvchilar `Guruhlar ro‘yxati` yoki guruh sozlamalarida belgilanadi.

Oddiy sinf o‘qituvchisi almashtirilganda eski reja va kelgusi darslar kuchga kirish
sanasida yopiladi, yangi reja va kelgusi dars nusxalari yaratiladi. Series/jurnal
bog‘lanishi va oldingi tarix saqlanadi. To‘qnashuv yoki audit xatosida butun amal
ortga qaytadi. Soatni o‘zgartirish va parallel tahrirlar versiya bilan tekshiriladi.

## Dars vaqtlari va hafta

`Dars vaqtlari`da 5 yoki 6 kunlik hafta tanlanadi. Har ikki smenada mustaqil:

- birinchi dars boshlanishi;
- dars davomiyligi;
- odatiy tanaffus;
- darslar soni belgilanib, `Jadvalni hisoblash` bosiladi.

Har bir qatorning boshlanishi, tugashi va tanaffusi tahrirlanadi. Uzun tanaffus
kiritilsa, undan keyingi darslar mavjud davomiyliklarini saqlab siljiydi. Bo‘sh
son maydoni tahrir paytida bo‘sh qoladi. Kun chegarasi, manfiy tanaffus va darslar
to‘qnashuvi tekshiriladi. To‘liq kun sinflari birinchi smena vaqtlaridan foydalanadi.

Saqlashda kuchga kirish sanasi, sabab va barcha kunlarga umumiy qo‘llash tasdig‘i
so‘raladi. Avvalgi alohida sinf/kun profillari bo‘lsa, ular ham shu sanada yopilib,
yangi umumiy vaqtga o‘tkaziladi; tarix o‘chirilmaydi. Eski alohida tartiblar sahifasi
endi asosiy jadvalga yo‘naltiradi va menyuda ko‘rinmaydi.

Kun/soat soni kamayganda qoralamadagi dars yashirinib qolsa, saqlash to‘xtaydi: avval o‘sha darsni boshqa kunga/soatga ko‘chirish yoki qoralamadan olish kerak.

5 kunlik tartibda shanba ustuni chiqmaydi. Qatorlar haqiqiy smena darslari sonidan
olinadi. Smena filtri va sinf tanlovi mavjud. Jadval kompyuterda ixcham; kichik
ekranlarda matnni o‘qish uchun faqat to‘rning ichida gorizontal aylantirish qoladi.

## Sinf fanlarini tanlash va sudrash

Sinfni tanlab `Fanlarni tanlash`ni bosing. Tanlov yil/sinf bo‘yicha bazada saqlanadi.
Har bir fan yonidagi × uni sudrash ro‘yxatidan oladi; fan rejasini, joylangan darsni
yoki tarixni o‘chirmaydi. Yangi fan tanlash o‘qituvchi tayinlamaydi — yangi menyuda
biriktirishni tugatish kerak. Bu amal uchun erkin izoh so‘ralmaydi.

Tayyor biriktirishga ega fanni katakka sudrasangiz shu vaqtga, kun sarlavhasiga
sudrasangiz o‘sha kundagi birinchi mos bo‘sh vaqtga tushadi. Mavjud dars kartasini
ham ko‘chirish mumkin. Bu joylashtirishda dialog yoki sabab maydoni ochilmaydi.
Xona tanlovi mavjud guruh/asosiy xonani afzal ko‘radi; sig‘im, turi, bandligi va
parallel guruhlar uchun alohida xona tekshiriladi. Qo‘lda/kaviatura orqali katakni
ochib xona tanlash imkoniyati saqlangan. Qoralama saqlashda server barcha qoidalarni
qayta tekshiradi; brauzerdagi tekshiruv vakolat nazorati o‘rnini bosmaydi.

## Excel importi

`Import` bosilsa sahifa jadval ostidagi import paneliga siljiydi. Avval saqlanmagan
qoralamani saqlang, so‘ng joriy sinf va davr uchun namunani oling:

- `Yoriqnoma`, `Malumotlar`, `Namuna` varaqlari; faqat `Malumotlar` o‘qiladi;
- birinchi ustun dars raqami, qolganlari 5 yoki 6 hafta kuni;
- katakda amaldagi fanning nomi yoki kodi yoziladi;
- bo‘sh katak avvalgi darsni o‘chirmaydi, aynan mavjud dars takrorlanmaydi;
- sinf/daraja guruhlari yagona blok bo‘lib, barcha manba sinflarda bir vaqtda o‘tiladi;
- guruhlarning xonalarini oldindan ko‘rishda o‘zgartirib, qayta tekshirish mumkin.

Fayl faqat `.xlsx`, 5 MiBgacha. Umumiy qat’iy ZIP/OOXML parser, 5 soniya/128 MiB
worker, formula/makros/tashqi bog‘lanish/yashirin ma’lumotlarni rad etish ishlaydi.
Barcha import turlari bilan umumiy parallel parser va actor tezlik limitlari bor.
Original fayl saqlanmaydi va interceptor tugaganda buffer nolga tozalanadi.

`Yuklash va tekshirish` jadval yaratmaydi: server joriy biriktirishlar asosida
qoralama taklifini qaytaradi. Xato bo‘lsa katak/satr sababi ko‘rsatiladi. Noto‘g‘ri
fan kabi xatoda fayl tuzatiladi; xona tanlovi o‘zgarsa `Qayta tekshirish` bosiladi.
Keyin `Qoralamaga saqlash` mavjud `/timetable/save` orqali joriy huquq, IDlar,
resurslar, soat, vaqt va versiyani qayta tekshiradi. Mijoz taklifni o‘zgartirsa ham
ayni qo‘lda tahrirlash vakolati va cheklovlaridan tashqariga chiqa olmaydi.
Takroriy/eskirgan saqlash versiya konflikti bilan rad etiladi.

## Qoralama, nashr va maxfiylik

Qoralama o‘qituvchi/ota-onaga ko‘rinmaydi. Nashr uchun kerakli haftalik soatlar
aniq va to‘liq bo‘lishi shart. Avvalgi bazada soat `0 = belgilanmagan`; namunaviy
soatlar taxmin qilib yozilmaydi. Nashr sanasi va sababi alohida so‘raladi.
Nashr vaqtidagi konflikt tekshiruvi, o‘zgarmas nashr tarixi, audit, eski jurnal
va darslarni saqlash mexanizmi saqlangan. Eksport va brauzerdan chop/PDF mavjud.

Boshqaruv direktor va amaldagi OIBDO/MMIBDO profiliga bog‘langan zavuchga ochiq.
Har bir yangi shablon, fayl, preview, tekshirish, biriktirish va saqlash endpointi
sessiya/maktab/rol tekshiradi. O‘qituvchi faqat o‘z nashr etilgan jadvalini,
ota-ona/o‘quvchi esa faqat tegishli farzand/sinf/guruh darslarini ko‘radi.
`localStorage`, ommaviy fayl katalogi yoki tashqi Excel/AI xizmatiga ma’lumot yozilmaydi.

## Yangilash

Dasturni to‘xtatib, PR merge qilingandan keyin:

```bash
git switch main
git pull origin main
npm run db:migrate
npm run dev
```

Yangi migratsiya polymorphic qoida triggerining jadvalga tegishli identity
maydonlarini tekshiradi; versiya va audit talablarini yumshatmaydi.
Dependency o‘zgarmagan. `Dars almashtirish (Zamena)` keyingi bosqichda qoladi.

## Tekshiruv qaydi — 2026-10-29

815 ta turli test ketma-ket bosqichlarda muvaffaqiyatli bajarildi; bajarilmagan
holat qolmadi. Dastlab katta katalog va eski o‘quvchi importining hajm testlari
umumiy ishda server xatosi qaytardi. Ayni testlar o‘z vaqt/parser/tranzaksiya
chegaralarida alohida jarayonda o‘tdi; hech bir limit yumshatilmadi.

Oxirgi import tranzaksiyasi va dars raqamlari farqli parallel blok yana alohida
tekshirildi (2 test). API build va Next.js production build/TypeScript o‘tdi.
Chromiumda sun’iy API javoblari bilan kompyuter/telefon, fan tanlovi, izohsiz
sudrash, import paneliga siljish, qoralamaga saqlash, mustaqil smenalar, uzun
tanaffus, 5 kunlik to‘r, biriktirish va ortga havolalari tekshirildi. Haqiqiy API,
PostgreSQL, XLSX parseri va ruxsatlar alohida integratsion testlarda tekshirildi.
