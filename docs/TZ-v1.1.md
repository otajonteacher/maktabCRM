# MaktabCRM — xususiy maktab boshqaruv tizimi

## Texnik topshiriq, v1.1 — funksional talablar va navigatsiya tasdiqlangan

**Sana:** 2026-10-08

**Ishchi nom:** MaktabCRM; foydalanuvchiga ko‘rinadigan maktab nomi, shiori, logotipi va brend rangi direktor sozlamasidan olinadi.

**Holat:** 2026-10-08 buyurtmachi “Menga maqul” javobi bilan TZ v1.1 va navigatsiya ro‘yxatini ma’qulladi. Asosiy funksional talablar va menyu ishlab chiqish uchun asos sifatida tasdiqlangan. Hujjatda ochiq deb belgilangan formulani yakuniy kelishish/yaxlitlash, istisno siyosati va texnik/yuridik tafsilotlar ochiq qoladi. Yorug‘ va sodda dizayn yo‘nalishi tanlangan; yakuniy ekran prototiplari hali tasdiqlanmagan.

**Manbalar:** buyurtmachining TZ v0.5 va ERD qoralamasi, suhbatdagi aniqlashtirishlar.

**Hujjat maqsadi:** ishlab chiqish, tekshirish va bosqichma-bosqich qabul qilish uchun umumiy talablarni belgilash.

Keyingi bosqich — tasdiqlangan funksional talablar va navigatsiya asosida vizual dizaynni kelishish. Ma’lumotlar bazasining to‘liq sxemasi, API shartnomalari va vazifalar ro‘yxati shu TZga moslashtiriladi. Ochiq formula va siyosat bandlariga alohida qaror kiritiladi.

**Ko‘rib chiqish yo‘riqnomasi:** avval 1-bo‘limdagi kelishilgan talablar, 4-bo‘limdagi rollar, 9-bo‘limdagi guruhlar, 12-bo‘limdagi baholash, 16–18-bo‘limdagi moliya va 32-bo‘limdagi MVP tarkibini o‘qing. O‘zgartirilishi yoki tasdiqlanishi kerak bo‘lgan qarorlar 35-bo‘limda jamlangan. Qolgan bo‘limlar shu jarayonlarning ekranlari, ma’lumotlari, istisnolari va tekshiruvlarini batafsil belgilaydi.

## 1. Talablarning holati va o‘zgarish tartibi

### 1.1. Buyurtmachi bilan kelishilgan talablar — K

- K-01: dastlab bitta xususiy maktab uchun ishlaydi.
- K-02: bir odam tizimda bitta rol bilan ishlaydi; bir nechta rol yoki rollarni almashtirib ishlash rejimi bo‘lmaydi. Bu cheklovni chetlab o‘tish uchun bir odamga turli rolli takroriy akkauntlar ochilmaydi.
- K-03: asosiy admin — direktor. Yordamchi admin sifatida zovuch, ma’naviyatchi va nazorat metodisti ishlashi mumkin.
- K-04: akademik baholash 100 ballik tizimda bo‘ladi.
- K-05: ayrim sinflarda ayrim fanlar asosiy dars o‘rniga darajaga mos guruhlarda o‘tiladi; boshqa sinflarda shu fan butun sinf bilan o‘tiladi.
- K-06: maktab to‘lovi oylik; narxlar, chegirmalar va hisoblash qoidalarini rahbariyat belgilaydi.
- K-07: boshlang‘ich kirish login va parol orqali bo‘ladi; hozir SMS kabi pullik xizmat ulanmaydi.
- K-08: mavjud tasdiqlangan dizayn yoki tayyor to‘liq texnik sxema yo‘q; yuborilgan hujjatlar qoralama.
- K-09: ishni boshlashdan oldin TZ buyurtmachi tomonidan ko‘rib chiqiladi; keyin dizayn kelishiladi.
- K-10: barcha yordamchi adminlarga bir xil boshlang‘ich vakolat beriladi. Lavozim avtomatik farqli permission bermaydi; direktor individual huquqni kamaytiradi yoki standartga qaytaradi.
- K-11: chorak va yillik baholar formula orqali avtomatik hisoblanadi. Buyurtmachining hozirgi taklifi: chorak — barcha kunlik va nazorat baholari o‘rtachasi; yillik — chorak baholari o‘rtachasi. Aniq qoida keyin yakuniy kelishiladi, hozircha formula nomzodi sifatida saqlanadi.
- K-12: o‘qituvchining tegishli kundagi baho/davomat kiritish va tahrirlash oynasi har kuni soat 20:00 da yopiladi, Asia/Tashkent. Direktor va yordamchi adminlar tuzatish yoki ruxsatli qayta ochishni bajaradi.
- K-13: oylik to‘lov uchun umumiy muddat barcha standart to‘lovchilarga bir xil; odatiy oxirgi muddat har oyning 5-sanasi, rahbariyat sozlay oladi. Bepul/chegirmali o‘quvchilar istisnolari rahbariyat tomonidan alohida belgilanadi.
- K-14: oy o‘rtasida kelish/chiqish va kelmaslik bo‘yicha summa rahbariyatning alohida tasdig‘i bilan belgilanadi.
- K-15: direktor va buxgalter login/paroldan tashqari autentifikator ilovasidan TOTP bilan kiradi; SMS hozir ulanmaydi.
- K-16: 7-, 8-, 9-sinf kabi turli bosqichdagi o‘quvchilar shu fan uchun bilim darajasi bo‘yicha bitta guruhda o‘qishi mumkin; tegishli fan darslari bir vaqtda rejalashtiriladi.
- K-17: faqat direktor Maktab sozlamalari orqali maktab nomi, shior, logotip va brend rangini boshqaradi; o‘zgarish barcha rollarga bir xil tatbiq etiladi.
- K-18: umumiy navigatsiya katalogi bo‘ladi; menyu rol, haqiqiy permission va joriy bosqichda faol modullarga qarab kamayadi.
- K-19: 2026-10-08 dizayn yo‘nalishi tanlandi — yorug‘ va sodda, oq fon, aniq jadvallar va kam bezak. Direktor sozlaydigan brend rangi qo‘llanadi; yakuniy ekranlar prototipi keyingi kelishuv.

### 1.2. Dastlabki qoralamadan saqlangan talablar — Q

O‘zbek/rus/ingliz interfeysi, responsive veb-platforma, sinf va guruhlar tarixi, davomat, jurnal, ota-ona va o‘quvchi kabinetlari, moliya, audit, intizom ballari, qabul, uy vazifalari, aloqa, keyingi bosqichdagi maosh va integratsiyalar saqlangan.

### 1.3. Aniqlik uchun taklif qilingan qoidalar — T

Suhbatda belgilanmagan, lekin ishlaydigan tizim uchun zarur tafsilotlar ushbu hujjatda taklif qilingan. Xususan, bahoning kasr aniqligi, formulani yakuniy tasdiqlash/yaxlitlash, chegirmali to‘lovchining muddat istisnosi, moliyaviy yakuniy tasdiqlar doirasi, qayta ochishning tafsilotlari, fayl limitlari, xizmat ko‘rsatish va tiklash mezonlari T hisoblanadi. K-10–K-18 endi tavsiya emas, buyurtmachi bilan kelishilgan talabdir.

T qoidalari buyurtmachi tasdiqlamaguncha yakuniy kelishuv hisoblanmaydi. Muhim qarorlar 35-bo‘limda jamlangan. Ushbu qoralamadagi “shart” va “mumkin emas” so‘zlari tasdiqlangandan keyingi tizim xulqini bildiradi.

### 1.4. Talablarni boshqarish

- Har bir bosqich uchun scope, qabul ssenariylari va tasdiqlangan qarorlar qayd qilinadi.
- Yangi talab qo‘shilsa, uning bosqichi, muddat va xarajatga ta’siri alohida baholanadi.
- Tuzatilgan hujjat versiyasi va o‘zgarishlar ro‘yxati saqlanadi. TZ-v1.0.md oldingi tarixiy qoralama sifatida saqlangan; joriy hujjat TZ-v1.1.md.
- Bosqichlar mavjud, ammo ishlab chiqish muddati va byudjet ushbu TZda taxmin qilib belgilanmaydi.

**v1.1 o‘zgarishlari:** yordamchi adminlar yagona standart vakolatga o‘tkazildi; 24 soatlik jurnal oynasi kunlik 20:00 chegarasiga almashtirildi; yakuniy baho avtomatik hisoblashga o‘tkazildi va buyurtmachining teng o‘rtacha formulasi nomzod sifatida yozildi; 5-sana umumiy to‘lov muddati qo‘shildi; TOTP tasdiqlandi; turli bosqichlardan guruh/jadval qoidalari kengaytirildi; direktor boshqaradigan maktab brendi va to‘liq rol navigatsiyasi qo‘shildi. Yangi AC-47–AC-58 ssenariylari bilan jami 58 qabul ssenariysi mavjud.

## 2. Mahsulot maqsadi va qamrovi

### 2.1. Maqsad

O‘quvchi qabulidan bitirishigacha bo‘lgan o‘quv, tashkiliy va moliyaviy jarayonlarni yagona tizimda yuritish; qog‘oz jurnal va nazoratsiz Excel hisobini kamaytirish.

### 2.2. Natijalar

- Har bir o‘quvchining sinfi, guruhi, vasiysi, davomati, baholari va holati aniqlanadi.
- Direktor to‘ldirilmagan jurnallar, davomat, o‘zlashtirish va qarzdorlikni kuzatadi.
- O‘qituvchi faqat o‘ziga biriktirilgan o‘quv jarayonini yuritadi.
- Ota-ona faqat o‘ziga bog‘langan farzandlarni ko‘radi.
- Buxgalter rahbariyat tasdiqlagan qoidalar asosida hisob-kitob qiladi.
- Muhim amallarning muallifi, vaqti, oldingi va keyingi qiymati qayd etiladi.

### 2.3. Platforma va cheklovlar

- Kompyuter, planshet va telefon brauzerida ishlaydigan veb-tizim.
- Internet orqali ishlaydi. MVPda oflayn jurnal va oflayn to‘lov kiritish mavjud emas.
- Dastlab bitta maktab; ko‘p mustaqil maktabga xizmat ko‘rsatadigan SaaS va filial boshqaruvi hozirgi scopega kirmaydi.
- Keyingi kengayish uchun maktabga bog‘liq obyektlar ajratiladi, lekin ko‘p maktabli xizmat tayyor deb hisoblanmaydi.
- Native Android/iOS ilovasi, biometrik davomat, turniket, transport GPS, davlat tizimlari va to‘liq buxgalteriya dasturi birinchi versiyaga kirmaydi.
- Direktorning brend rangi, nomi, shiori va logotipini sozlash funksiyasi ushbu TZga kiradi. Aniq boshlang‘ich rang, shrift, logotip va komponentlarning vizual ko‘rinishi dizayn bosqichida kelishiladi.

## 3. Atamalar va umumiy biznes qoidalari

| Atama | Mazmun |
|---|---|
| Maktab | Tizimdan foydalanadigan bitta tashkilot |
| Sinf | Muayyan o‘quv yilidagi asosiy o‘quvchilar jamoasi, masalan 7-A |
| Parallel | Bir o‘quv yilidagi bir xil bosqich sinflari, masalan barcha 7-sinflar |
| Fan | O‘quv predmeti |
| Fan o‘qitish rejimi | Butun sinf bilan yoki guruhlarga bo‘lib o‘qitish |
| Guruh sxemasi | Muayyan fan bo‘yicha o‘quvchilarni guruhlarga ajratish tizimi |
| Ichki guruh | Bitta sinf ichidan tuzilgan guruh |
| Daraja/toifaviy guruh | Bir yoki bir nechta sinfdan tanlangan o‘quvchilar guruhi |
| Jadval yozuvi | Muayyan davrda takrorlanadigan dars rejalashtirish yozuvi |
| Dars | Muayyan sanada rejalashtirilgan yoki o‘tilgan mashg‘ulot |
| Hisob-faktura | Ichki to‘lov talabi; davlat elektron hisob-fakturasi degani emas |
| Storno | Noto‘g‘ri moliyaviy operatsiyani bog‘langan qarshi yozuv bilan bekor qilish |
| Refund | Haqiqatan qabul qilingan pulni to‘lovchiga qaytarish |
| Arxiv | Kundalik ro‘yxatdan chiqarish, tarixni saqlash |
| TOTP | Autentifikator ilovasida olinadigan vaqtga bog‘liq bir martalik kod |
| MVP | Maktabning asosiy kundalik jarayonlari uchun ishlaydigan birinchi versiya |
| RBAC/permission | Rol va aniq amal bo‘yicha kirish huquqini boshqarish |
| p95 | So‘rovlarning 95 foizi oshmaydigan vaqt; eng tez so‘rov yoki oddiy o‘rtacha emas |
| RPO | Nosozlikda yo‘qotilishi mumkin bo‘lgan ma’lumotning maksimal vaqt oralig‘i |
| RTO | Nosozlikdan keyin xizmatni tiklash uchun belgilangan maksimal vaqt |
| SLA | Xizmat mavjudligi va ko‘rsatish darajasi bo‘yicha kelishuv |
| Idempotency | Bir amal qayta yuborilsa ham uning natijasi ikki marta yaratilmasligi |
| Reconciliation | Tarixiy operatsiyalar, balans va bank/provayder ma’lumotlarini solishtirish |

### 3.1. Vaqt va identifikatorlar

- Maktab vaqt zonasi: Asia/Tashkent. “Bugun”, muddatlar va dars kuni shu vaqt zonasi asosida aniqlanadi.
- Aniq vaqtlar bazada UTCda, interfeysda maktab vaqt zonasida ko‘rsatiladi.
- Dars sanasi va a’zolik sanasi vaqt zonasi siljishiga uchramaydigan kalendar sana sifatida yuritiladi.
- Asosiy obyektlar UUID bilan belgilanadi; audit uchun ketma-ket bigint ID ishlatilishi mumkin.
- Pul — UZS, aniq decimal; float ishlatilmaydi.
- Telefonlar yagona xalqaro formatga keltiriladi; login telefon raqamidan mustaqil bo‘lishi mumkin.

### 3.2. Tarix va o‘chirish

- Baho, davomat, intizom, moliya va audit tarixining izsiz o‘chirilishi mumkin emas.
- Faol ishlatilgan foydalanuvchi, fan, sinf, guruh, tarif va mezon arxivlanadi.
- Bog‘lanmagan xato qoralamalarni ruxsatli foydalanuvchi o‘chirishi mumkin; muhim o‘chirish auditga yoziladi.
- Shaxsiy ma’lumotlarni qonuniy o‘chirish yoki anonimlashtirish tartibi alohida saqlash siyosati bilan belgilanadi; “arxiv” qonuniy saqlash muddati cheksiz degani emas.
- Bloklash kelajakdagi kirishni to‘xtatadi, tarixdagi muallifni yo‘qotmaydi.

## 4. Rollar va huquqlar modeli

### 4.1. Asosiy rollar

| Rol | Vazifasi | Asosiy cheklov |
|---|---|---|
| Direktor — asosiy admin | Maktab egasi sifatida to‘liq boshqaruv, yordamchi adminlar, siyosatlar, moliyaviy tasdiqlar, audit | Audit va tarixiy moliyani izsiz o‘zgartira olmaydi |
| Yordamchi admin | Zovuch, ma’naviyatchi yoki metodist vazifalari | Direktor va boshqa yordamchi adminlarning huquqlarini boshqarmaydi; auditni ko‘rmaydi |
| O‘qituvchi | O‘z darslari, davomat, baho, vazifa; tayinlansa sinf rahbarligi | Begona dars, oila moliyasi va huquqlar boshqaruviga kirish yo‘q |
| Buxgalter | Shartnoma, hisob-faktura, to‘lov, qarzdorlik, keyinchalik maosh/kassa | Narx siyosati, chegirma va refundni o‘zi yakuniy tasdiqlamaydi |
| Ota-ona/vasiy | Bog‘langan farzandning o‘qishi, shartnomasi va to‘lovlarini kuzatish | Boshqa bolalar ma’lumoti va xodimlarning maoshi ko‘rinmaydi |
| O‘quvchi | O‘z jadvali, vazifalari, baholari, davomati, intizom natijalari | To‘lov, oila moliyasi va boshqa o‘quvchilarning shaxsiy ma’lumoti ko‘rinmaydi |

Direktor va yordamchi admin “admin” oilasiga kiradi, lekin bir xil vakolatga ega emas.

### 4.2. Yordamchi adminlarning yagona standart vakolati

Zovuch, ma’naviyatchi va nazorat metodisti lavozim nomlari hisoblanadi. Barchasining roli YORDAMCHI_ADMIN va boshlang‘ich vakolat to‘plami bir xil. Lavozimga qarab avtomatik huquq kamaytirilmaydi.

**Bir xil standart vakolatlar:**

- O‘quvchi/vasiy/xodim kartalari, oddiy akkauntlarni yuritish, o‘quv tuzilmasi, sinf/guruh, a’zolik va jadvalni boshqarish.
- Davomat va joriy/nazorat baholarini sababli tuzatish; 20:00 dan keyingi jurnal oynasini qayta ochish; chorak jurnalini tekshirish/yopish/qayta ochish.
- Faol bosqichdagi qabul, vazifa nazorati, intizom mezonlari/qaydlari, e’lon/xabar/murojaat va hisobot bilan ishlash.
- Moliyaviy kundalik amallar: shartnoma va hisoblar, to‘lov kiritish, qarzdorlik; tasdiq talab qiladigan tarif/chegirma/refund siyosatini o‘zicha yakuniy tasdiqlash bundan mustasno.
- 3-bosqichda maosh/kassa hisobotini ko‘rish; hisoblash/bajarishning buxgalter funksiyalari alohida vakolat bilan.

**Direktor uchun saqlanadigan vakolatlar:**

- Yordamchi admin yaratish/bloklash, ularning huquqlarini belgilash va standartga qaytarish.
- Batafsil audit ko‘rish/eksport; direktor maqomi va egalik topshirish.
- Maktab nomi, shiori, logotipi va brend rangini o‘zgartirish.
- TZdagi direktor tasdig‘ini talab qiluvchi yakuniy moliyaviy qarorlar; bunday qarorlar huquq kamaytirish ekranidan yashirin yordamchiga berilmaydi.

**Individual cheklovlar:**

- Direktor har bir yordamchi uchun ko‘rish, yaratish, tahrirlash, eksport, jurnal tuzatish va qayta ochish kabi permissionlarni kamaytira oladi.
- Cheklovni olib tashlash “standartga qaytarish” yoki alohida ruxsatni tiklash orqali bajariladi; yordamchi direktorning eksklyuziv vakolatlarini olmaydi.
- Direktor bir yordamchidagi to‘plamni boshqasiga nusxalab tenglashtira oladi; ta’sir oldindan ko‘rsatiladi va audit qilinadi.
- Har bir yordamchi shaxsiy akkauntga ega; o‘z vakolatini o‘zgartira olmaydi.
- Permission olib tashlansa tegishli menyu/tugma darhol yangilanadi, ochiq sahifadagi API ham rad etadi.
- Standart to‘plam keyinchalik o‘zgarsa individual cheklovlar avtomatik yo‘qolmaydi; direktor ta’sir ro‘yxatini ko‘rib alohida tatbiq etadi.

### 4.3. Huquqni tekshirish

- Har bir server amali rol, permission va tegishli obyekt doirasi bilan tekshiriladi; menyu ham shu haqiqiy vakolatdan olinadi.
- Interfeysda tugmani yashirish xavfsizlik nazorati o‘rnini bosmaydi.
- Hisobot, eksport, fayl yuklab olish, qidiruv va bildirishnoma ham shu cheklovlarga bo‘ysunadi.
- Huquq o‘zgarganda eski sessiyalarning vakolati ham qayta tekshiriladi.
- Yashirin obyekt mavjudligi ruxsatsiz foydalanuvchiga oshkor qilinmaydi.
- O‘qituvchi bo‘lib ishlaydigan ota-ona uchun bir akkauntda ota-ona kabineti ochilmaydi; bu K-02ning ongli cheklovidir. Kelajakdagi ehtiyoj alohida kelishiladi.

### 4.4. Vakolatlar matritsasi

Belgilar: B — boshqarish; O — o‘ziga tegishli doira; K — ko‘rish; T — tasdiqlash; P — yagona standart vakolat va direktorning individual cheklovi bo‘yicha; — — kirish yo‘q.

| Modul/amal | Direktor | Yordamchi admin | O‘qituvchi | Buxgalter | Ota-ona | O‘quvchi |
|---|---|---|---|---|---|---|
| Oddiy akkaunt va profil kartalari | B | P | O, cheklangan | O, cheklangan | O, cheklangan | O, cheklangan |
| Admin tayinlash va huquq berish | B | — | — | — | — | — |
| O‘quvchi/vasiy kartalari | B | P | K, dars/sinf doirasida | K, moliya uchun zarur qism | K, farzandi | K, o‘zi |
| Sinf/guruh va a’zolik | B | P | K, o‘ziniki | K, moliya doirasida | K, farzandiniki | K, o‘ziniki |
| Jadval va o‘rinbosar | B | P | K, o‘ziniki | — | K, farzandiniki | K, o‘ziniki |
| Davomat/baho kiritish | B | P | O | — | K | K |
| Jurnalni yopish/qayta ochish | B | P | — | — | — | — |
| Uy vazifasi | K; favqulodda moderatsiya | P | O, yaratish/tekshirish | — | K | O, topshirish |
| Qabul/arizalar | B | P | — | K, moliyaga o‘tkazilgan qismi | — | — |
| Tarif/chegirma siyosati | B, T | P, faqat taklif | — | K, taklif tayyorlash | — | — |
| Shartnoma va hisob-faktura | B, T kerakli amalda | P | — | B, tasdiqlangan qoidada | K, vakolatli farzandi | — |
| To‘lov kiritish | B | P | — | B | K; onlayn 2-bosqichda | — |
| Storno/refund tasdiqlash | T | — | — | So‘rov va bajarish | — | — |
| Intizom mezonlari | B | P | K | — | K | K |
| Intizom bali berish | B | P | O, mezon vakolatida | — | K | K |
| Intizom balini bekor qilish | B | P | So‘rov | — | — | — |
| E’lon va xabar | B | P | O | O, moliyaviy aloqa | O, ruxsatli suhbat | O, o‘z o‘qituvchisi |
| Hisobot/eksport | B | P | O | O, moliyaviy | O, farzandi uchun berilgan hisobot | O, shaxsiy |
| Maosh/kassa | K, T; vakolatli boshqaruv | P, standartda K | K, o‘z maoshi | B | — | — |
| Audit jurnalini ko‘rish/eksport | K | — | — | — | — | — |
| Maktab siyosati/texnik sozlama | B | P, brend va eksklyuziv amallarsiz | — | — | — | — |
| Maktab nomi/shiori/logotip/brend rangi | B | — | — | — | — | — |

Moduldagi B belgisi uning ichki tasdiqlash va tarixni saqlash qoidalarini bekor qilmaydi.

## 5. Kirish, akkaunt va sessiyalar

### 5.1. Akkaunt yaratish

- Ochiq ro‘yxatdan o‘tish MVPda yo‘q.
- Direktor birinchi marta nazoratli boshlang‘ich sozlash orqali yaratiladi; ommaviy standart parol bo‘lmaydi.
- Direktor xodimlarni va yordamchi adminlarni yaratadi; vakolatli yordamchi admin o‘quvchi/ota-ona akkauntlarini yaratishi mumkin.
- Login maktab bo‘yicha yagona, katta-kichik harfga bog‘liq bo‘lmagan, 3–64 belgili.
- Login uchun lotin harflari, raqam, nuqta, pastki chiziq va tire qabul qilinadi; bosh/oxirgi bo‘shliq olib tashlanadi. Paroldagi bo‘shliq esa yashirin olib tashlanmaydi.
- Telefon profilga tegishli aloqa ma’lumoti; umumiy oilaviy telefonni bir necha profil ishlatishi mumkin. Alohida akkauntlarning loginlari baribir turlicha.
- Vaqtinchalik parol xavfsiz yaratiladi va birinchi kirishda almashtiriladi. Uni olish kanali maktabning nazoratli jarayonida belgilanadi; SMS talab qilinmaydi.
- Profil mavjudligi avtomatik akkaunt mavjudligi degani emas: o‘quvchi, vasiy va xodim kartasi akkauntsiz yaratilishi mumkin.

### 5.2. Parol va himoya — taklif

- Parol kamida 12, ko‘pi bilan 128 belgili; uzun iboralardan foydalanish mumkin.
- Keng tarqalgan va buzilganligi ma’lum parollar rad etiladi.
- Parol Argon2id yoki muqobil zamonaviy xeshlash bilan saqlanadi; oddiy matn va qayta ochiladigan shifrlash ishlatilmaydi.
- Parolni ko‘rish imkoniyati hech bir adminda bo‘lmaydi.
- Besh marta xato kirishdan so‘ng vaqtinchalik kutish; IP va akkaunt darajasida tezlik cheklovi. Bu doimiy bloklash emas.
- “Login topilmadi” va “parol xato” tashqi javoblarda akkaunt mavjudligini ajratib bermaydi.
- Parol tiklash: vakolatli mas’ul shaxs foydalanuvchini maktab tartibida tasdiqlab, vaqtinchalik parol beradi; amal auditga yoziladi va oldingi sessiyalar yopiladi.
- Direktor parolini tiklash uchun oddiy yordamchi admin vakolati yetarli emas; alohida egani tasdiqlash tartibi talab qilinadi.

### 5.3. Qo‘shimcha tasdiqlash — kelishilgan

- Direktor va buxgalter uchun TOTP birinchi bosqichdan majburiy. Oddiy login/parol to‘g‘ri bo‘lsa ham TOTP tasdiqlanmasdan to‘liq sessiya berilmaydi.
- Yordamchi adminlar uchun ham yoqish tavsiya etiladi.
- SMS xizmati talab qilinmaydi; Google/Microsoft Authenticator kabi standart TOTP ilovasi ishlaydi.
- Ulash uchun QR va birinchi kodni tasdiqlash, ajratish uchun qayta autentifikatsiya talab etiladi.
- Bir martalik zaxira kodlari bir marta ko‘rsatiladi, xeshlangan holda saqlanadi.
- TOTP siri shifrlanadi, log/eksportga tushmaydi; bir kod qayta ishlatilmaydi.
- Telefon yo‘qolganda zaxira kod yoki hujjatlashtirilgan egani tekshirish jarayoni qo‘llanadi.
- Buyurtmachi rad etsa, TZda bu band o‘zgartiriladi; “allaqachon tasdiqlangan” deb qabul qilinmaydi.

### 5.4. Sessiyalar — taklif

- Direktor/buxgalter: 30 daqiqa harakatsizlikdan keyin chiqish.
- Yordamchi admin/o‘qituvchi: 2 soat harakatsizlikdan keyin chiqish.
- Ota-ona/o‘quvchi: 7 kunlik sessiya; “meni eslab qolish” siyosati alohida boshqariladi.
- Maksimal sessiya muddati va bloklash serverda tekshiriladi.
- Dastlabki mutlaq sessiya limiti: direktor/buxgalter/yordamchi admin/o‘qituvchi uchun 12 soat, ota-ona/o‘quvchi uchun 7 kun. Harakatsizlik limitini uzaytirish mutlaq limitni cheksiz surmaydi.
- Barcha rollarda joriy qurilmalar ro‘yxati va boshqa sessiyalarni yopish mavjud.
- Parol/rol o‘zgarishi, bloklash va muhim xavfsizlik hodisasida sessiyalar bekor qilinadi.
- Moliyaviy tasdiq va xavfsizlik sozlamalarida zarur bo‘lsa qayta tasdiqlash so‘raladi.
- Sessiya cookie’lari HttpOnly, Secure va mos SameSite siyosati bilan yuritiladi; CSRF himoyasi bo‘ladi.

## 6. Maktab va o‘quv yilini sozlash

- Direktor boshqaradigan ko‘rinadigan maktab nomi, brend/shior/logotip/rang; yuridik nom, aloqa ma’lumotlari, manzil, rekvizitlar, vaqt zonasi va ish kunlari.
- O‘quv yili: nom, boshlanish/tugash sanasi, holati — qoralama/faol/yopilgan/arxiv.
- Dastlab bitta joriy faol o‘quv yili; keyingi yilni oldindan qoralama qilib tayyorlash mumkin.
- Chorak: nom, boshlanish/tugash, yakuniy baho kiritish muddati, yopilgan holat.
- Choraklar yil chegarasidan tashqariga chiqmaydi va bir-birini qoplamaydi.
- Fanlar: nomlar, kod, holat, qo‘llaniladigan sinflar; ishlatilgan fan arxivlanadi.
- Xonalar: nom, sig‘im, turi, bino/joylashuv izohi, foydalanish holati.
- Dars vaqt oralig‘i: boshlanish, tugash, tanaffus; sinflar smenasi turlicha bo‘lishi mumkin.
- Dam olish kunlari va istisno o‘quv kunlari: butun maktab, sinf yoki guruh doirasida.
- O‘quv yili yopilishi tarixni o‘zgartirmaydi; tuzatish uchun ruxsatli qayta ochish va sabab talab qilinadi.
- Ishlatilayotgan sozlamani o‘zgartirishdan oldin ta’sirlanadigan yozuvlar ko‘rsatiladi.

### 6.1. Maktab sozlamalari — brend va umumiy identifikatsiya

**Brendni o‘zgartirish vakolati faqat direktorda.** Yordamchi adminlar, buxgalter, o‘qituvchi, ota-ona va o‘quvchi brendni ko‘radi, ammo tahrirlay olmaydi.

| Maydon | Qoida |
|---|---|
| Platformada ko‘rinadigan maktab nomi | Majburiy, 1–200 belgi; barcha rollarda bir xil |
| Qisqa nom | Ixtiyoriy, 1–40 belgi; tor ekran uchun to‘liq nomni almashtiruvchi alias |
| Shior | Ixtiyoriy, 300 belgigacha; barcha rollarga bir xil, UZ/RU/EN variantlari bo‘lishi mumkin |
| Logotip | PNG/JPEG/WebP, 5 MBgacha, oldindan ko‘rish va xavfsiz fayl tekshiruvi |
| Asosiy brend rangi | Direktor tanlaydigan rang; tugma/link/tanlangan menyu kabi accentlarda ishlaydi |
| Qo‘shimcha rang | Ixtiyoriy; texnik/dizayn spetsifikatsiyasidagi ruxsatli komponentlarda |
| Yuridik nom va rekvizitlar | Interfeys brend nomidan alohida; hujjat uchun kerakli haqiqiy rekvizitlar |

- Direktor “Maktab sozlamalari → Brend va ko‘rinish”da oldindan ko‘radi, saqlaydi yoki bekor qiladi.
- Nom “eduCRM”dan “ELITA akademik maktabi”ga o‘zgarsa direktor, yordamchilar, o‘qituvchi, buxgalter, ota-ona va o‘quvchining joriy interfeysida aynan shu yangi nom ko‘rinadi.
- Login, sidebar/header, brauzer sarlavhasi, maktab haqidagi sahifa va yangi hisobot/kvitansiya headerlari umumiy branding manbasidan olinadi.
- Maktab nomi tarjima kalitiga qattiq yozib qo‘yilmaydi; barcha til rejimlarida bir xil brend nomi ko‘rinadi. Shior tarjimasi bo‘lmasa asosiy variant ishlatiladi.
- Saqlangandan so‘ng ochiq faol sahifalar odatda 10 soniya ichida yangilanadi; sahifa qayta ochilganda yangi brend darhol olinadi. Faqat bir akkaunt yoki bir browserda lokal rang saqlash umumiy maktab brendi hisoblanmaydi.
- Boshqa foydalanuvchining individual til/filtr sozlamasi brendni o‘zgartirmaydi.
- Rang tanlanganda matn/tugma kontrasti va statuslarni ajratish saqlanadi; zararli yoki o‘qib bo‘lmaydigan kombinatsiya uchun xavfsiz rang/kontrast hosil qilinadi va previewda ko‘rsatiladi.
- Brend rangi “xato”, “muvaffaqiyat”, “ogohlantirish” ma’nolarini yashirmaydi; semantik status ranglari dizayn qoidasi bilan yuritiladi.
- Erkin CSS/HTML/JavaScript kiritish yo‘q; faqat tekshirilgan nom, matn, fayl va rang qiymatlari.
- Logo olinmasa xavfsiz matnli nom/fallback; buzilgan rasm butun ilovani buzmaydi.
- Public login branding javobida faqat nom, shior, xavfsiz logo va theme qiymatlari; private maktab sozlamasi/rekvizit/kalitlar oshkor qilinmaydi.
- Brendni saqlash huquqi API darajasida direktor bilan tekshiriladi va auditga yoziladi.
- Avval yaratilgan PDF, imzolangan shartnoma va kvitansiya original nusxasi qayta yozilmaydi; yangi hujjat joriy brend/rekvizit nusxasi bilan yaratiladi.
- “Standart ko‘rinishga qaytarish” direktorga oldindan natijani ko‘rsatadi, nomni tasodifan yo‘qotmaydi.
- Dizayn keyin kelishiladi; direktorning rang tanlash imkoniyati hozirdan funksional talab.

### 6.2. Maktab sozlamalaridagi vakolat doiralari

- Brend va yuridik identifikatsiya — faqat direktor.
- Oylik to‘lovning umumiy kuni, moliyaviy istisno siyosati — direktor/rahbariyat qarori; kundalik bajarish tegishli moliyaviy vakolatga.
- Akademik kalendar va fan/sinf sozlamalari — direktor va vakolati saqlangan yordamchi admin.
- Baho formulasi — direktor tasdiqlagan versiya; yordamchi admin natijalarni tekshiradi va ruxsatli qayta ochishni bajaradi. Formula tasdiqlash vakolati alohida va hozircha direktor uchun taklif.
- Xavfsizlik, admin vakolatlari va integratsiya credentiallari — direktorning cheklangan boshqaruv doirasi.
- Menyuda “Maktab sozlamalari” nomini ko‘rish uning barcha ichki sahifalarini o‘zgartirish huquqini bermaydi.


## 7. O‘quvchi, vasiy va xodim kartalari

### 7.1. O‘quvchi

- F.I.Sh., tug‘ilgan sana, ichki o‘quvchi raqami, zarur aloqa, manzil va hujjatlar.
- Jins kabi qo‘shimcha ma’lumotlar faqat maktabga zarur bo‘lsa kiritiladi.
- Holat: qabulga tayyor/faol/vaqtincha to‘xtatilgan/chiqarilgan/bitirgan.
- Sinfga qabul sanasi, chiqarish/bitirish sanasi va sababi.
- Sinf, guruh, vasiy, shartnoma, hujjat, davomat, baho va intizom bo‘limlari.
- Tibbiy va boshqa sezgir ma’lumotlar alohida cheklangan kirish bilan saqlanadi; oddiy o‘qituvchi/buxgalterga avtomatik ochilmaydi.
- Profil holati va login bloklanishi alohida: chiqarish moliyaviy qarzni avtomatik o‘chirmaydi.
- Chiqarilgan/bitirgan o‘quvchiga yangi dars/vazifa biriktirilmaydi. O‘quvchi kabineti tarixni ko‘rish rejimiga o‘tadi; vakolatli vasiyning eski natija, qarz va kvitansiyaga kirishi saqlanadi. Yakuniy kirishni tugatish maktab siyosati va ma’lumot saqlash muddatiga bog‘liq.
- Takroriy o‘quvchi ehtimoli F.I.Sh., tug‘ilgan sana va aloqa bo‘yicha ko‘rsatiladi; bir xil ismning o‘zi avtomatik rad etilmaydi.
- Noto‘g‘ri takroriy kartani birlashtirish moliyaviy va akademik tarix bilan alohida nazoratli amal bo‘ladi; MVPda avtomatik birlashtirish yo‘q.

### 7.2. Vasiy va bog‘lanish

- Bir o‘quvchining bir nechta vasiysi, bir vasiyning bir nechta farzandi bo‘lishi mumkin.
- Bog‘lanishda qarindoshlik, asosiy aloqa, moliyaviy ko‘rish huquqi, bildirishnoma olish va amal qilish sanalari saqlanadi.
- Faqat vakolatli mas’ul tasdiqlagan bog‘lanish ota-ona kabinetiga kirish beradi.
- Bir xil familiya, telefon yoki bolaning IDsi asosida avtomatik bog‘lanish bo‘lmaydi.
- Vasiylik huquqi o‘zgarsa, tegishli kirish va bildirishnomalar to‘xtaydi; tarixiy bog‘lanish audit uchun qoladi.
- To‘lovchi shartnomada belgilanadi. Boshqa vasiy moliyaviy ma’lumotni faqat vakolat berilganida ko‘radi.
- Vasiy kontaktni o‘zgartirish so‘rovini yuborishi mumkin; huquq va bog‘lanishni o‘zi o‘zgartira olmaydi.

### 7.3. Xodim

- F.I.Sh., aloqa, lavozim, ish boshlash/tugash, holat.
- O‘qitiladigan fanlar, haftalik yuklama, mavjud vaqt oralig‘i, sinf rahbarligi.
- Mehnat rekvizitlari va maosh ma’lumoti faqat vakolatli moliya/rahbariyatga.
- Xodim profili foydalanuvchi roli bilan bir xil tushuncha emas.
- Xodim ketganda akkaunt bloklanadi, o‘tilgan darslar muallifi saqlanadi, kelgusi darslar qayta taqsimlanadi.
- O‘qituvchiga fan biriktirish uning barcha sinflarga kirishini anglatmaydi; dars/sinf biriktirilishi ham kerak.
- Sinf rahbari uchun qo‘shimcha vakolat faqat tayinlangan sinf va davrga tegishli.

## 8. Sinflar va o‘quvchilar harakati

- Sinf kaliti: o‘quv yili + bosqich + belgi/smena. Bir xil yil ichida takroriy sinf yaratilmaydi.
- Sinf sig‘imi, sinf rahbari, asosiy xona va fan rejasi belgilanadi.
- Asosiy xona barcha darslar aynan shu xonada o‘tadi degani emas.
- O‘quvchi bir sanada faqat bitta faol asosiy sinfga ega.
- A’zolik [boshlanish sanasi, tugash sanasi) ko‘rinishida: tugash sanasi a’zolikka kirmaydi.
- Sinfni almashtirish oldingi a’zolikni tugatadi va yangisini ochadi; eski baho/davomat ko‘chirilmaydi yoki o‘chirilmaydi.
- Keyingi yilga o‘tkazish: oldindan ro‘yxat, maqsad sinf, chiqarilgan/bitirganlarni chiqarib tashlash, xatolarni ko‘rsatish, tasdiqlash.
- Sinf rahbari almashishi tarix bilan saqlanadi.
- Tarixiy harakatni tuzatish audit va ta’sir tekshiruvi bilan; dars qatnashchilari avtomatik qayta yozilmaydi.
- Guruh mosligi va kelgusi jadval to‘qnashuvlari sinf ko‘chirishda qayta tekshiriladi.
- Sinfning o‘quvchilar ro‘yxati tanlangan sanaga mos chiqarilishi mumkin.

## 9. Guruhlar va fan o‘qitish rejimi

### 9.1. Sinf-fan kesimidagi rejim

Har bir o‘quv yili, sinf va fan uchun quyidagilardan biri tanlanadi:
1. BUTUN_SINF: shu sinfning faol o‘quvchilari birga o‘qiydi.
2. ICHKI_GURUH: sinf shu fan uchun bir nechta kichik guruhga bo‘linadi.
3. DARAJA_GURUH: bir yoki bir nechta sinf o‘quvchilari bilim darajasi/toifasiga mos guruhlarda o‘qiydi.

Bir fan turli sinflarda turli rejimda bo‘lishi mumkin. Masalan, 7-A ingliz tilini daraja guruhida, 7-B ingliz tilini butun sinf bilan o‘qiydi. Guruhda o‘tilgan dars ayni fan bo‘yicha asosiy darsning o‘rnini bosadi.

### 9.2. Guruh sxemasi

- O‘quv yili, fan, turi, nomi, tegishli sinflar, davr, taqsimlash mezoni va holati.
- Guruhlar soni sozlanadi; 3–5 soni majburiy cheklov emas.
- Guruh: nom, daraja/toifa, o‘qituvchi biriktirishlari, sig‘im, davr.
- Turli bosqichlar, jumladan 7-, 8-, 9-sinf o‘quvchilarini fan va bilim darajasi bo‘yicha bitta guruhga qo‘shish qo‘llab-quvvatlanadi; faqat bosqich farqi sababli taqiq bo‘lmaydi.
- O‘quvchi bitta sxemada bir vaqtda bitta guruhga a’zo.
- O‘quvchi turli fan sxemalarining bir nechta guruhida bo‘lishi mumkin.
- ICHKI_GURUH a’zosi tegishli sinfga a’zo bo‘lishi shart.
- DARAJA_GURUH a’zosi sxemaga kiritilgan sinflardan bo‘lishi shart.
- Guruh sxemasini, tarkibni yoki rejimni almashtirish amal qilish sanasi bilan bajariladi.
- Asosiy fan uchun guruh rejimi faol bo‘lsa, o‘quvchi taqsimlanmagan holat alohida xato sifatida ko‘rsatiladi; yakuniy jadvalni e’lon qilish bloklanadi.
- Guruh a’zoligi [boshlanish, tugash) sana qoidasida yuritiladi.
- Guruhdan chiqish oldingi dars, davomat va baholarni o‘zgartirmaydi.

### 9.3. Taqsimlash va tekshiruv

- Qo‘lda, bir nechta o‘quvchini tanlab yoki Excel orqali taqsimlash.
- O‘zgarishdan oldin sig‘im, sinf mosligi, faol a’zolik, o‘quvchi jadvali va sxema cheklovlari tekshiriladi.
- Guruhdan guruhga o‘tishda tugash va boshlanish chegarasi bir xil bo‘lib, ustma-ust davr bo‘lmaydi.
- Bir guruh darsining ro‘yxatida o‘quvchining o‘sha vaqtdagi asosiy sinfi ko‘rsatiladi.
- Qo‘shimcha pullik to‘garak asosiy daraja guruhi bilan birlashtirilmaydi; u keyingi bosqichdagi alohida xizmatdir.

### 9.4. 7–8–9 kabi turli bosqichlardan bir daraja guruhi

- Bir o‘quv yilidagi 7-, 8-, 9-sinf yoki belgilangan boshqa sinflarning tegishli fan darslari bir xil kun va vaqt oralig‘iga sinxron rejalashtiriladi.
- Bir guruh sxemasiga shu sinflar bog‘lanadi; direktor yoki vakolatli yordamchi bilim darajasiga ko‘ra a’zolarni taqsimlaydi.
- Masalan: 7-A dan 6, 8-A dan 5, 9-A dan 4 o‘quvchi ingliz tili “Daraja 1” guruhida, jami 15 o‘quvchi. Ularning asosiy sinfi o‘zgarmaydi.
- Qolgan o‘quvchilar tegishli daraja guruhlariga taqsimlanadi; bu fan bo‘yicha guruh rejimidagi sinfning hech bir a’zosi ro‘yxatsiz qolmaydi.
- Boshqa sinf, masalan 7-B, ingliz tilini butun sinf bilan davom ettirishi mumkin.
- Har bir daraja guruhida bitta haqiqiy dars, tegishli o‘qituvchi va xona. Uch manba sinf borligi sabab uchta bir xil dars yaratilmaydi.
- Bir vaqtda ishlaydigan turli daraja guruhlari uchun o‘qituvchi va xona alohida; bitta o‘qituvchi ikki guruhga bir vaqtda qo‘yilmaydi.
- Tegishli sinflarning reja ko‘rinishida “Ingliz tili — daraja guruhlarida” blok ko‘rinadi, o‘quvchining shaxsiy jadvalida esa faqat o‘z guruhining darsi.
- Guruh darsiga qo‘shimcha ayni vaqtdagi butun sinf ingliz tili darsi avtomatik yaratilmaydi.
- Guruh darsining rosterida o‘quvchi, asosiy sinf va guruh ko‘rinadi; har bola uchun bitta davomat va tegishli baho.
- Fan natijasi, chorak/yillik hisob va sinf hisoboti o‘quvchining asosiy sinfi/yili bilan bog‘lanadi; ta’lim bosqichi yo‘qolmaydi.
- Mavzu/material umumiy bo‘lishi yoki guruhga moslashishi mumkin; baholash mezoni bosqichga qarab farqlansa tegishli assessment/policy alohida belgilanadi.
- Bir qatnashuvchi boshqa guruhga o‘tsa shu vaqt blokining boshqa darsida to‘qnashuv va a’zolik tekshiruvi qayta bajariladi.
- Guruh sxemalari/jadval bloklari sinxronligi e’lon qilishdan oldin tekshiriladi; vaqtlar mos kelmasa muammo aniq ko‘rsatiladi.



## 10. Jadval va darslar

### 10.1. Jadval tuzish

- Rejim: qoralama → tekshirilgan → e’lon qilingan → almashtirilgan/arxiv.
- Jadval yozuvi: hafta kuni, vaqt, fan, o‘qituvchi, xona, sinf yoki guruh, boshlanish/tugash davri.
- Bitta yozuvning asosiy auditoriyasi sinf YOKI guruh; ikkisi bir vaqtda asosiy nishon bo‘lmaydi.
- Guruhning tegishli sinflari qo‘shimcha bog‘lanishdan olinadi.
- Haftalik qo‘lda tuzish va nusxalash MVPda; avtomatik optimal jadval generatori alohida scope.
- Jadvalni o‘qituvchi, sinf, guruh, xona va sana bo‘yicha ko‘rish.
- Qoralama ota-ona va o‘quvchiga ko‘rinmaydi.
- E’lon qilishdan oldin xato, sig‘im, taqsimlanmagan o‘quvchi va fan rejasiga moslik tekshiriladi.

### 10.2. To‘qnashuvlar

- Bir o‘qituvchi bir vaqt oralig‘ida ikki darsga biriktirilmaydi.
- Bir xona bir vaqt oralig‘ida ikki darsga berilmaydi.
- Bir o‘quvchi qatnashadigan sinf/guruh darslari ustma-ust tushmaydi.
- Sinfning turli ichki guruhlari turli o‘qituvchi/xonalarda parallel dars o‘tishi mumkin.
- Tekshiruv hafta kuni bilangina cheklanmaydi: amal qilish davri, istisno kun va haqiqiy vaqt oralig‘i ham hisoblanadi.
- Qo‘shni darslar uchun tugash va boshlanish vaqti bir xil bo‘lishi to‘qnashuv emas.
- Dam olish, xonaning sig‘imi va o‘qituvchining mavjud bo‘lmagan vaqti tekshiriladi.
- Majburiy to‘qnashuvni oddiy “baribir saqlash” orqali chetlab o‘tish mumkin emas.

### 10.3. Haqiqiy dars

- Jadvaldan dars yaratilishi takrorlanmaydigan bo‘ladi: bir yozuv va sana uchun bitta dars.
- Dars: sana/vaqt, fan, o‘quvchilar ro‘yxati, sinf/guruh, haqiqiy o‘qituvchi, asl o‘qituvchi, xona, mavzu, holat.
- Holatlar: rejalashtirilgan/o‘tilgan/bekor qilingan/ko‘chirilgan.
- Dars ro‘yxati shu dars sanasidagi a’zoliklarga asoslanadi; tarix uchun saqlanadi.
- Kelgusi darslar a’zolik/jadval o‘zgarishiga mos yangilanadi; boshlangan yoki yakunlangan darslar avtomatik qayta yozilmaydi.
- O‘rinbosar faqat shu dars va unga bog‘liq jurnalga kiradi; asl o‘qituvchi vakolati almashtirish qoidasi asosida tekshiriladi.
- Darsni ko‘chirish eski va yangi yozuv bog‘lanishini va sababni saqlaydi, qayta to‘qnashuv tekshiradi.
- Bekor qilingan dars davomatsizlik yoki maosh soati sifatida avtomatik hisoblanmaydi.
- O‘tilgan dars mavzusi bo‘sh bo‘lsa, jurnal “to‘liq” hisoblanmaydi.
- Jadval o‘zgarishi ta’sirlangan foydalanuvchilarga tizim ichidagi bildirishnoma beradi; pullik kanal shart emas.

## 11. Davomat

### 11.1. Belgilash

- Davomat darsning saqlangan qatnashchilar ro‘yxati bo‘yicha yuritiladi.
- Holatlar: BELGILANMAGAN, KELDI, KELMADI, KECHIKDI, SABABLI_KELMADI.
- Belgilanmagan holat kelmadi deb hisoblanmaydi; hisobotda alohida ko‘rsatiladi.
- “Hammasi keldi” amali mavjud, lekin saqlashdan oldin tekshiruv va alohida o‘quvchilarni o‘zgartirish mumkin.
- Kechikishda daqiqa va izoh; sababli kelmaslikda sabab yoki tasdiqlangan murojaat ko‘rsatiladi.
- Bir dars va o‘quvchi uchun yagona faol davomat yozuvi bo‘ladi.
- O‘qituvchi faqat o‘ziga biriktirilgan yoki o‘rinbosar sifatida berilgan darsni belgilaydi.
- Saqlash qisman muvaffaqiyatli bo‘lsa, muvaffaqiyatli/xato qatorlar aniq ko‘rsatiladi; saqlanmagan qator “saqlandi” deb ko‘rsatilmaydi.

### 11.2. Kiritish va tahrirlashning kunlik chegarasi

- O‘qituvchi o‘z darsi davomida davomat belgilaydi; dars tugagach shu dars kuni soat 20:00 gacha kiritish/tuzatish mumkin.
- Aynan 20:00:00 dan boshlab o‘qituvchi uchun tegishli sana yopiq; 24 soatlik sirpanadigan oyna ishlatilmaydi.
- Chegara Asia/Tashkentdagi dars sanasi va server vaqti asosida; qurilma soati yoki browserni ochiq qoldirish bilan chetlab o‘tilmaydi.
- Oldingi kun yozuvi keyingi kuni ertalab avtomatik ochilmaydi; faqat joriy kundagi tegishli darslar odatdagi tartibda ochiq.
- 20:00 dan keyin direktor yoki jurnal tuzatish huquqi saqlangan yordamchi admin sabab bilan bevosita tuzatadi yoki 12.5 bo‘yicha o‘qituvchiga cheklangan qayta ochish beradi.
- Jurnal ko‘rish ochiq qoladi; faqat yozish/tahrirlash bloklanadi.
- Yopilgan chorakdagi tuzatish uchun kunlik oynadan tashqari chorakni qayta ochish ham talab qilinadi.
- Har bir tahrir eski/yangi holat, sabab, muallif va vaqt bilan auditga yoziladi.
- Ota-onaning murojaati davomatni avtomatik o‘zgartirmaydi; mas’ul tasdiqlaydi.

### 11.3. Hisoblash va xabarnoma

- Darslar bo‘yicha davomat va kunlik umumiy davomat alohida ko‘rsatkichlar.
- Kunlik hisobot: shu kundagi darslarning kelgan/kelmagan/kechikkan/belgilanmagan soni.
- “Kun davomida umuman kelmadi” faqat o‘quvchining rejalashtirilgan tegishli darslari belgilanganidan keyin chiqariladi; aralash holat “qisman qatnashgan”.
- Davomat foizi hisobida bekor darslar va a’zolikdan tashqari darslar hisoblanmaydi.
- Belgilangan qatnashuv foizi: (KELDI + KECHIKDI) / barcha belgilangan tegishli darslar × 100. Sababli kelmaslik alohida son bilan ko‘rsatiladi.
- Belgilanmagan darslar foiz maxrajiga yashirin qo‘shilmaydi; qamrov darajasi alohida ko‘rsatiladi.
- Kelmadi holati tasdiqlanganda ota-onaga tizim ichida bildirishnoma; tuzatilsa, tuzatish xabari.
- Har bir dars uchun takroriy xabar yuborilmasligi nazorat qilinadi.

## 12. Elektron jurnal va 100 ballik baholash

### 12.1. Baho modeli

- Akademik baholar 0–100 oralig‘ida; MVPda butun son — taklif. Kasrli baho zarur bo‘lsa tasdiqdan oldin o‘zgartiriladi.
- 0 haqiqiy akademik natija bo‘lishi mumkin; “baho yo‘q”, “kelmadi” va “topshirmadi”dan farqlanadi.
- Turlar: joriy, nazorat, uy vazifasi, chorak, yillik.
- Manba baho o‘quvchi, fan, o‘quv yili, turi, muallif va vaqtga bog‘lanadi; tizim hisoblagan yakuniy natijada inson muallifi o‘rniga formula versiyasi, hisoblash vazifasi va manba yozuvlar qayd etiladi.
- Joriy/nazorat bahosi darsga yoki aniq baholash ishiga bog‘lanadi.
- Chorak bahosi fan + o‘quvchi + chorakka, yillik baho fan + o‘quvchi + yilga tegishli; darsga majburan bog‘lanmaydi.
- Bir nazorat/ish uchun bir o‘quvchining bitta faol natijasi; qayta topshirish alohida urinish sifatida saqlanadi.
- Baholash ishining nomi, turi, sanasi va qo‘llaniladigan sinf/guruh mavjud.
- Dars mavzusi, o‘qituvchi izohi va baho izohi alohida maydonlar.
- Intizom jarimasi akademik bahoni avtomatik kamaytirmaydi.

### 12.2. Vakolat va tahrir

- O‘qituvchi o‘z darsi yoki baholash ishining tegishli o‘quvchilariga baho qo‘yadi.
- Guruh almashganda oldingi baholar o‘sha fan tarixida qoladi; yangi o‘qituvchi zarur tarixni ko‘rishi mumkin, lekin eski bahoni tahrirlamaydi.
- O‘qituvchining joriy/nazorat bahosini kiritish/tahrirlash oynasi tegishli dars yoki baholash sanasining 20:00:00 vaqtida avtomatik yopiladi; shu kun darsidan keyingi ruxsat 20:00 gacha.
- Dars sanasidan keyingi kuni kiritilgan/o‘zgartirilgan baho auditda kech yozuv sifatida belgilanadi; bu avtomatik taqiq emas.
- 20:00 dan keyingi kirish/tahrir direktor yoki tegishli huquqli yordamchi admin orqali sabab bilan; o‘qituvchiga 12.5dagi cheklangan qayta ochish berilishi mumkin. Yakuniy baho bevosita qo‘lda almashtirilmaydi, formula manbalari tuzatiladi va qayta hisoblanadi.
- Baho bekor qilish “delete” emas: bekor qilgan, sabab, vaqt va oldingi qiymat saqlanadi.
- Bekor baho faol o‘rtachaga kirmaydi, lekin tarixda ko‘rinadi.
- Bir nechta xodim bir yozuvni tahrirlasa, eskirgan versiya bilan saqlash rad etiladi; yangi qiymatni qayta ochish talab qilinadi.

### 12.3. Formula orqali avtomatik chorak va yillik natija

- MVPdan chorak va yillik baho formula orqali avtomatik hisoblanadi; o‘qituvchi joriy/nazorat natijalarini kiritadi, yakuniy natija maydoni read-only.
- Direktor/yordamchi admin ham hisoblangan yakuniy sonni qo‘lda almashtirmaydi. Xato manba natija yoki formula siyosati tuzatiladi, tizim qayta hisoblaydi.
- Formula doirasi: o‘quv yili, fan, tegishli sinf/bosqich, chorak/yillik tur; versiya va amal qilish sanasi saqlanadi.
- Tasdiqlangan formula teng og‘irlikli o‘rtacha yoki kelajakda kelishilgan boshqa siyosatni belgilaydi; minimal baholar soni, qayta topshirish va yaxlitlash aniqligi ham shu versiyada yoziladi.
- Agar keyinchalik foizli/og‘irlikli formula tasdiqlansa, ulushlar yig‘indisi 100% bo‘lishi shart; mavjud bo‘lmagan kategoriya ulushi yashirin qayta taqsimlanmaydi. Hozirgi formula nomzodida barcha kunlik va nazorat natijalari teng og‘irlikda.
- Bahosiz, kelmagan yoki bekor yozuv avtomatik 0 emas. Yetarli manba bo‘lmasa “hisoblash uchun ma’lumot yetarli emas” holati qaytariladi.
- Formula kiritilmagan/mos kelmagan bo‘lsa “formula sozlanmagan” ko‘rsatiladi; 40/60 kabi ulush o‘zicha tanlanmaydi. Quyidagi o‘rtacha formulasi buyurtmachining hozirgi taklifi, yakuniy tasdiqlangan siyosat degani emas.
- Boshlang‘ich formula nomzodi: chorak bahosi = shu chorakdagi barcha amaldagi kunlik va nazorat baholari yig‘indisi / shu baholar soni. Har bir bahoning og‘irligi bir xil; kategoriya o‘rtachalarini alohida o‘rtachalash bilan almashtirilmaydi.
- Yillik formula nomzodi: yakunlangan choraklarning natijalari yig‘indisi / tegishli choraklar soni. Yakuniy yil natijasi uchun barcha rejalashtirilgan choraklar tugallangan bo‘lishi taklif etiladi; o‘quv yili davomida oraliq ko‘rsatkich alohida belgilangan.
- Buyurtmachi bu formulani hozircha taxmin sifatida berdi va keyin maslahatlashib kelishishni so‘radi. Formula nomzodi qoralama holatida; productionda yakuniy baholash uchun tasdiqlangan versiya zarur. Avtomatik hisoblash funksiyasi MVP scopeida qoladi.
- Nazorat bahosi oddiy kunlik bahodan avtomatik ikki baravar og‘ir qilinmaydi. Uy vazifasi joriy baho sifatida jurnalga kiritilgan bo‘lsa manbaga kirishi mumkin; alohida ulush tasdiqsiz qo‘shilmaydi.
- Hisoblash ichki aniqligi, yakuniy yaxlitlash, minimal natija soni, missing chorak va qayta topshirishning ta’siri hali alohida kelishiladi. Yaxlitlangan chorakdanmi yoki aniq ichki natijadanmi yillik hisoblash ham aniq belgilanadi.
- Manba baho qo‘shilsa/tuzatilsa/bekor qilinsa ochiq davrning tegishli hisoblangan natijasi yangilanadi; manba IDlari, hisoblash vaqti va formula versiyasi saqlanadi.
- Chorak/yillik natijalar joriy baholar o‘rtachasiga qayta qo‘shilmaydi; doiraviy o‘zini hisoblash yo‘q.
- Turli bosqichlar bir guruhda o‘qisa, natija o‘quvchining asosiy sinfi/fani/choragiga yoziladi; guruh barcha a’zoni bir sinfga aylantirmaydi.
- Hisoblangan natija tafsilotida foydalanilgan baholar, ularning og‘irligi, istisno va yaxlitlash ko‘rinadi; teng o‘rtacha bilan kategoriya bo‘yicha o‘rtacha chalkashtirilmaydi.
- Yopilgan chorakning natijasi muzlatiladi. Direktor/vakolatli yordamchi admin sababli qayta ochsa, tasdiqlangan versiya bilan qayta hisoblanadi va o‘zgarish auditi saqlanadi.
- Formulaning yangi versiyasi yopilgan eski davrni avtomatik qayta yozmaydi.
- Formulada maxsus yaxlitlash/ma’lumot yetishmasligi siyosati bo‘lmasa natija yakuniy deb e’lon qilinmaydi; minimal son va missing Term talablariga yozma javob kerak.
- Har kuni 20:00 da yopiladigan narsa — o‘qituvchining baho kiritish/tahrirlash maydoni. Tizimning ruxsatli o‘zgarishdan keyingi avtomatik hisoblash vazifasi 20:00 sababli to‘xtamaydi.

### 12.4. Jurnal ko‘rinishlari

- O‘qituvchi: fan va sinf/guruh, sana oralig‘i, o‘quvchilar, davomat, baholar, mavzular.
- Rahbariyat: to‘ldirilmagan darslar, kech yozuvlar, baholash qamrovi, chorak holati.
- Ota-ona/o‘quvchi: faqat tegishli bolaning natijalari va ruxsatli izohlar.
- Ko‘rsatkichlarda sinf/guruh, fan, sana oralig‘i va hisoblash usuli ko‘rinadi.
- Turli bilim darajali guruhlar o‘rtasidagi taqqoslash kontekstsiz yagona reyting sifatida berilmaydi.

### 12.5. Jurnal oynasini ruxsatli qayta ochish — tafsilotlar taklifi

- Direktor yoki qayta ochish huquqi saqlangan yordamchi admin amali.
- Qaysi o‘qituvchi, qaysi dars/baholash ishi, sana, baho/davomat amallari, sabab va ruxsat tugash vaqti ko‘rsatiladi.
- Ochish butun maktab yoki cheksiz o‘quv yiliga tatbiq etilmaydi; ko‘rsatilgan doira bilan cheklanadi.
- Tugash vaqti majburiy; cheksiz ruxsat yo‘q. Odatiy davomiylik/maximal muddat hali kelishilmagan, direktor yoki vakolatli yordamchi har safar tugash vaqtini belgilaydi.
- O‘qituvchi faqat hali o‘ziga tegishli bo‘lgan dars va ruxsat berilgan amalni bajaradi; qayta ochish boshqa fan/o‘quvchiga kirish bermaydi.
- Ruxsat tugasa yoki bekor qilinsa maydon yana yopiladi; qayta ochish/uzaytirish/bekor qilish va barcha tahrirlar auditga yoziladi.
- Chorak yopiq bo‘lsa uni qayta ochish ruxsati alohida tekshiriladi.
- Baho/davomatni saqlashning yakuniy server tekshiruvida vaqt va grant holati tekshiriladi; 19:59da ochilgan, 20:00dan keyin yuborilgan forma oddiy huquq bilan saqlanmaydi.
- Fon yopish vazifasi kechiksa ham server vaqti asosidagi taqiq kuchda; cron yoki browser soati yagona nazorat emas.
- UI: “Jurnal bugun 20:00 da yopiladi”, “Yopilgan”, “Ruxsat bilan ... gacha ochiq” holatlari; joriy kun yozish holati oldingi kunni ochmaydi.

## 13. Uy vazifalari va o‘quv materiallari — 2-bosqich

- Vazifa: nom, tavsif, fan/dars, sinf yoki guruh, muallif, fayllar, topshirish muddati, baholash kerakligi.
- Holatlar: qoralama/e’lon qilingan/yopilgan/bekor qilingan.
- Qoralama o‘quvchiga ko‘rinmaydi; e’lon qilinganda tegishli oluvchilar qayd etiladi.
- Guruh a’zoligi o‘zgarganda avval berilgan vazifa va topshiriq yo‘qolmaydi.
- O‘quvchi matn yoki ruxsatli fayl bilan topshiradi; urinish va yuborilgan vaqt saqlanadi.
- Holatlar: topshirilmagan/topshirilgan/kech topshirilgan/qayta ishlashga qaytarilgan/tekshirilgan.
- Deadline maktab vaqt zonasida ko‘rinadi; “kech topshirilgan” server vaqti bilan aniqlanadi.
- O‘qituvchi kech topshirishni qabul qilishni vazifa uchun belgilaydi.
- Qayta topshirishlar oldingi urinishni o‘chirmaydi; oxirgi qabul qilingan natija ajratiladi.
- Tekshirish: 0–100 baho, izoh, qayta ishlash talabi; baho jurnalga takroriy yozuvsiz bog‘lanadi.
- Ota-ona vazifani ko‘radi, bolaning o‘rniga topshira olmaydi.
- Materiallar kutubxonasi: fan, sinf/guruh, nom, tavsif, fayl/havola, kirish doirasi.
- Xavfli tashqi havolalar va fayllar avtomatik ishonchli deb olinmaydi.
- Vazifa muddati o‘zgarsa tegishli bildirishnoma yuboriladi.

## 14. Intizom ballari — 2-bosqich

### 14.1. Mezonlar

- Jarima va rag‘bat alohida turlar; ball miqdori musbat butun son.
- Nom UZ, ixtiyoriy RU/EN, tavsif, miqdor, berishga ruxsatli rol/lavozim, holat.
- Direktor va mezon boshqarish vakolati saqlangan yordamchi admin mezonlarni yuritadi; lavozim nomi alohida huquq sharti emas.
- O‘qituvchi mezondan tashqari erkin ball miqdorini kiritmaydi — taklif.
- Ishlatilgan mezon o‘chirilmaydi; arxiv mezon bilan yangi ball berilmaydi.
- Mezon tahriri kelgusi ballarga ta’sir qiladi; oldingi qayddagi nom/tur/miqdor nusxasi o‘zgarmaydi.

### 14.2. Ball qaydi

- O‘quvchi, mezon, qayd va hodisa vaqti, miqdor, muallif, izoh, o‘sha paytdagi sinf va tegishli guruh/dars.
- O‘qituvchi faqat o‘z darsi/guruhi yoki sinf rahbari bo‘lsa o‘z sinfiga ball beradi.
- Takroriy yuborish ikkinchi qayd yaratmaydi.
- Ota-ona/o‘quvchi kim, qachon, qanday mezon bilan ball berganini va ruxsatli izohni ko‘radi.
- Bekor qilish sabab bilan direktor/vakolatli yordamchi admin tomonidan; o‘qituvchi bekor qilish so‘rovi yuborishi mumkin.
- Bekor qilingan qayd tarixda qoladi, amaldagi yig‘indiga kirmaydi.
- Rag‘bat jami, jarima jami va sof ball alohida chiqariladi.
- Ballar o‘quv yili kesimida yuritiladi; yangi yil oldingi tarixni o‘chirmaydi, joriy yil yig‘indisi yangi davrdan boshlanadi — taklif.
- Ball moliyaviy jarimaga, akademik bahoga yoki avtomatik chiqarishga aylanmaydi.
- Sinf o‘rtachasi va o‘quvchi soni umumiy yig‘indi bilan birga ko‘rsatiladi; turli hajmli sinflarni faqat yig‘indi bilan taqqoslashga tayanilmaydi.

## 15. Qabul va arizalar — 2-bosqich

- Ariza: bola/vasiy ma’lumoti, aloqa, qiziqayotgan sinf, manba, mas’ul, yaratilgan vaqt.
- Bosqichlar: yangi/bog‘lanildi/suhbat belgilandi/suhbat o‘tdi/taklif berildi/shartnoma/qabul qilindi/rad etildi/ariza yopildi.
- Har bir o‘tish vaqti, mas’ul va zarur sabab qayd etiladi.
- Aloqa urinishlari, suhbat natijasi, eslatma va vazifalar alohida faoliyat tarixida.
- Vazifa: kimga, muddat, holat, bajarilgan vaqt; muddati o‘tganlari ajratiladi.
- Bir xil telefon bilan kelgan ariza ehtimoliy takror sifatida ko‘rsatiladi; avtomatik o‘chirilmaydi.
- Qabul qilishda mavjud o‘quvchi bilan bog‘lash yoki yangi karta yaratish tanlanadi; bir ariza qayta qabul qilinmaydi.
- Shartnoma/qabul va sinf biriktirish alohida amallar; hujjatlar to‘liq bo‘lmasa holat aniq ko‘rinadi.
- Rad etish/yopish sababi va manba statistikada saqlanadi.
- Qabul konversiyasi bosqich va davr bo‘yicha; “shu davrda yaratilgan arizalar” va “shu davrda qabul qilinganlar” farqlanadi.
- Ommaviy onlayn ariza formasi alohida kelishiladi; MVPda yo‘q.

## 16. Tarif, chegirma va shartnoma

### 16.1. Rahbariyat siyosati

- Narx, to‘lov kuni, chegirma, qayta hisoblash va istisnolarni rahbariyat belgilaydi.
- Direktor yakuniy tasdiqlovchi sifatida taklif qilinadi.
- Buxgalter ma’lumot tayyorlaydi va tasdiqlangan qoidani qo‘llaydi; o‘zi istalgan narx/chegirma yarata olmaydi.
- Siyosat yoki individual istisnoni o‘zgartirish: taklif → tasdiqlash/rad etish → kuchga kirish.
- Direktor bevosita belgilagan siyosat tasdiqlangan hisoblanadi, lekin audit va versiya saqlanadi.
- Qarzdorlik bolaning jurnalini yoki davomatini avtomatik yashirmaydi — taklif.

### 16.2. Tarif

- Nom, xizmat, oylik summa, UZS, amal qilish davri, qo‘llaniladigan sinf/toifa, holat.
- MVPda asosiy o‘qish tarifi; keyinchalik transport, ovqat, to‘garak alohida xizmat qatori.
- Tarif o‘zgarishi oldingi chiqarilgan hisob-fakturalarni qayta yozmaydi.
- Kelgusi oylarga yangi tarif faqat tasdiqlangan davrdan qo‘llanadi.
- 0 UZS tarif yoki to‘liq grant bo‘lishi mumkin; sabab/tasdiq kerak.
- Bir xizmat va davrda o‘quvchiga qarama-qarshi ikki faol narx qoidasi bo‘lmaydi.

### 16.3. Chegirma

- Tur: foizli yoki aniq summa; asos: rahbariyat qarori, aka-uka, grant yoki boshqa.
- Boshlanish/tugash davri, qo‘llanadigan xizmat, o‘quvchi/shartnoma, tasdiqlovchi, sabab.
- Foiz 0–100; summa manfiy emas.
- Bir nechta chegirma yig‘ilish tartibi aniq tanlanadi; MVP uchun bir xizmatga bitta faol individual chegirma taklif etiladi.
- Yakuniy xizmat summasi 0dan past bo‘lmaydi.
- Chegirma faqat tariflar ekranida emas, hisob-faktura qatorida ham alohida ko‘rinadi.
- Chegirma tahriri eski hisobni o‘zgartirmaydi; zarur bo‘lsa bog‘langan tuzatish yozuvi yaratiladi.

### 16.4. Shartnoma

- Raqam, o‘quvchi, to‘lovchi vasiy, davr, xizmatlar, tarif, chegirma, umumiy maktab to‘lov kuni yoki tasdiqlangan istisno, qayta hisoblash siyosati.
- Holat: qoralama/tasdiqlangan/faol/to‘xtatilgan/tugatilgan/arxiv.
- Hujjat nusxasi va qo‘shimcha kelishuvlar biriktiriladi; raqam maktab bo‘yicha yagona.
- Faol shartnomaga ta’sir qiluvchi o‘zgarish versiya yoki qo‘shimcha kelishuv bilan saqlanadi.
- Shartnomani tugatish mavjud qarz va to‘lov tarixini yo‘qotmaydi.
- Ichki tasdiqlash elektron raqamli imzo yoki yuridik imzo o‘rnini bosmaydi.
- MVPda shartnoma rekvizitlari va fayl nusxasi yetarli; hujjat shablonidan avtomatik yaratish keyingi kelishuv.

## 17. Oylik hisob-fakturalar va qarzdorlik

### 17.1. Hisob chiqarish

- Har o‘quvchi/shartnoma uchun hisob davri, chiqarish sanasi, to‘lov muddati, xizmat qatorlari, chegirma va jami.
- Holat: QORALAMA, CHIQARILGAN, BEKOR_QILINGAN.
- To‘langanlik: to‘lanmagan/qisman to‘langan/to‘liq to‘langan; kechikish esa to‘lov muddati va qolgan qarzdan hisoblanadi.
- Chiqmagan qoralama qarzdorlikka kirmaydi.
- Bir shartnoma, davr va hisob turi bo‘yicha takroriy hisob chiqarish bloklanadi.
- MVPda buxgalter oy uchun ommaviy qoralama yaratadi, tekshiradi va chiqaradi.
- 2-bosqichda belgilangan kunda avtomatik yaratish; xatolar alohida navbatda va takroriy bajarishga chidamli.
- Hisob-faktura chiqargan paytdagi tarif, chegirma va xizmat tavsifi saqlanadi.
- To‘langan hisobni summani almashtirish bilan tahrirlash mumkin emas.
- Chiqargan hisobga o‘zgartirish tasdiqlangan qo‘shimcha hisob yoki kamaytirish yozuvi orqali amalga oshiriladi.

### 17.2. Oy o‘rtasida kirish/chiqish va kelmaslik

- Rahbariyat quyidagilardan birini belgilaydi: to‘liq oy, kalendar kunlari, o‘quv kunlari yoki individual tasdiqlangan summa.
- Kelmaganlik uchun chegirma avtomatik qo‘llanmaydi; faqat tasdiqlangan siyosat bo‘lsa ishlaydi.
- Kasallik/sababli kelmaslikning minimal muddati, hujjat talabi va qaysi xizmatga ta’siri sozlanadigan siyosatga kiradi.
- Hozircha qoidalar kelishilmagani uchun MVPda bunday istisnolar buxgalter tayyorlagan va direktor tasdiqlagan tuzatish orqali qilinadi.
- Foizli hisob-kitoblar yuqori aniqlikda, har bir yakuniy qator 0,01 UZSgacha matematik yaxlitlanadi — taklif. B9dagi “aniq saqlash” hisoblashdagi yaxlitlash qoidasini bekor qilmaydi.

### 17.3. Balans va qarz

- Hisob qoldig‘i = chiqarilgan hisob va tasdiqlangan tuzatishlar − amaldagi taqsimlangan to‘lovlar.
- O‘quvchi hisobi qarz va ishlatilmagan avansni alohida ko‘rsatadi; ular yashirin bitta son bilan almashtirilmaydi.
- To‘lov boshqa o‘quvchiga avtomatik o‘tmaydi; vasiyda ikki farzand bo‘lsa, alohida taqsimlash talab qilinadi.
- Qarzdorlik yoshi har bir hisobning to‘lov muddatidan aniqlanadi.
- Barcha standart to‘lovchilar uchun maktab sozlamasida bitta oylik to‘lov kuni 1–31 belgilanadi; boshlang‘ich odatiy qiymat 5. Shu oyning 5-sanasi oxirgi to‘lov kuni, kechikish 6-sanasi 00:00 dan, Asia/Tashkentda boshlanadi. Jurnalning 20:00 chegarasi to‘lovga qo‘llanmaydi.
- Bepul va chegirmali o‘quvchilar uchun istisno rahbariyat tomonidan aniq tasdiqlanadi. 100% bepul xizmat 0 summali hisob/haq asosini beradi va shu xizmatdan qarz yoki to‘lov eslatmasi hosil qilmaydi.
- Qisman chegirma qolgan summani o‘z-o‘zidan bekor qilmaydi. Taklif: qolgan summa uchun umumiy 5-sana, rahbariyat tasdiqlagan istisno bo‘lsa alohida muddat. Chegirmalining aniq istisno tartibi hali tasdiqlanmagan.
- Umumiy kunni o‘zgartirish kelgusi hisoblar uchun; chiqarilgan hisob muddatini o‘zgartirish alohida sabab/tasdiq bilan.
- To‘lov muddati oyda mavjud bo‘lmagan kunga tushsa, shu oyning oxirgi kuni olinadi.
- Davrni yopish chiqarilgan hisoblar va tekshirilgan to‘lovlar asosida; yopilgan davrga orqa sana bilan oddiy tahrir yo‘q.
- Boshlang‘ich qarz/avans importda alohida operatsiya va tasdiq bilan kiritiladi; soxta to‘lov yoki soxta dars yaratilmaydi.

## 18. To‘lov, taqsimlash, storno va refund

### 18.1. MVPdagi qo‘lda to‘lov

- Usullar: naqd, bank o‘tkazmasi, tashqi terminal/tasdiqlangan boshqa usul.
- Maydonlar: o‘quvchi, to‘lovchi, summa, sana/vaqt, usul, tashqi hujjat/reference, izoh, qabul qilgan xodim.
- Summa musbat; to‘lov statusi qoralama/tasdiqlangan/bekor qilingan.
- Bank bo‘yicha kelmagan yoki tasdiqlanmagan pul “tasdiqlangan” deb qayd etilmaydi.
- To‘lovni saqlash va uning hisobga taqsimlanishi bitta izchil operatsiyada bajariladi.
- To‘lovni ikki marta bosish yoki tarmoqdan keyingi qayta yuborish takroriy pul yozuvini yaratmaydi.
- Bir to‘lov bir necha hisobga, bir hisob bir necha to‘lovga bog‘lanishi mumkin.
- Taqsimlash summasi tasdiqlangan to‘lovning mavjud qoldig‘idan oshmaydi; hisobga ortiqcha taqsimlash bo‘lmaydi.
- Taqsimlanmagan qism avans sifatida qoladi.
- Eng eski qarzga avtomatik tavsiya berilishi mumkin, ammo MVPda buxgalter ko‘rib tasdiqlaydi.
- Har bir kvitansiyaning yagona raqami, rekvizit, summa, usul va holati bor; PDF.
- Ichki kvitansiya qonunda talab etilgan fiskal chek o‘rnini bosadi deb da’vo qilinmaydi; fiskal integratsiya alohida baholanadi.

### 18.2. Storno

- Noto‘g‘ri to‘lov uchun buxgalter sabab bilan so‘rov yuboradi, direktor tasdiqlaydi — taklif.
- Tasdiqdan keyin bog‘langan qarshi operatsiya va taqsimlashni qaytarish yozuvlari yaratiladi.
- Dastlabki to‘lov saqlanadi; amaldagi balans unga ikki marta tayanmaydi.
- Storno yangi pul qaytarilganini anglatmaydi.
- Keyin to‘g‘ri to‘lov alohida qayd etilib, oldingi xato bilan bog‘lanadi.
- Tasdiqlanmagan yoki allaqachon storno qilingan to‘lov qayta storno qilinmaydi.

### 18.3. Refund

- Buxgalter summa, asos, usul va bog‘langan to‘lov bilan so‘rov tayyorlaydi.
- Holat: so‘ralgan/tasdiqlangan/rad etilgan/bajarilmoqda/bajarilgan/muvaffaqiyatsiz.
- Pulni qaytarish faqat direktor tasdig‘idan so‘ng.
- Qisman qaytarish mumkin; barcha refundlar yig‘indisi amalda qaytarish mumkin bo‘lgan summadan oshmaydi.
- Pul haqiqatan qaytarilganini bank/provayder/reference yoki tasdiqlangan kassa hujjati bilan qayd etish kerak.
- Qaytarishning qarzga ta’siri bog‘langan hisob/tuzatish siyosati bo‘yicha amalga oshadi; hisob-faktura avtomatik yo‘qolmaydi.
- Direktor yoki buxgalter bir-birini almashtirib umumiy akkauntdan ishlamaydi.

### 18.4. Onlayn to‘lov — 2-bosqich, alohida ulash qarori

- Dastlab bitta provayder tanlanadi; Click/Payme/Uzumning hammasini bir vaqtda ulash majburiy emas.
- Ota-ona o‘z vakolatidagi farzand va hisobni tanlaydi.
- Muvaffaqiyat sahifasining o‘zi pul qabul qilinganining dalili emas.
- Tasdiqlangan provayder xabari yoki server tekshiruvi asosida to‘lov qayd qilinadi.
- Imzo/autentifikatsiya, summa, valyuta, hisob, tranzaksiya ID va holat tekshiriladi.
- Takroriy va noto‘g‘ri tartibda kelgan xabarlar xavfsiz qayta ishlanadi.
- Noma’lum tranzaksiya tekshirish navbatiga tushadi; bolaning qarzi taxmin asosida yopilmaydi.
- Merchant shartnomasi, provayder credentiallari va real pul bilan tekshiruv alohida prerequisite; test muhitida ulash muvaffaqiyati production tayyorligini anglatmaydi.

## 19. Maosh va kassa — 3-bosqich

### 19.1. Maosh

- Xodim uchun soatbay yoki oylik stavka, amal qilish davri, hisoblash siyosati.
- Rejalashtirilgan darsning o‘zi avtomatik haq to‘lanadigan ish emas.
- Soatbay haq tasdiqlangan o‘tilgan dars/ish vaqtiga bog‘lanadi; o‘rinbosar uchun haq haqiqiy o‘qituvchiga yoziladi.
- Bekor dars, o‘rinbosarlik, qo‘shimcha ish va ishlanmagan davr qoidalari rahbariyat tomonidan belgilanadi.
- Avans, bonus va ruxsat etilgan ushlanmalar alohida yozuv; intizom mezonlari xodim maoshiga qo‘llanmaydi.
- O‘quvchi uchun intizom jarimasi xodim uchun pul ushlanmasi emas.
- Vedomost: qoralama/hisoblangan/tasdiqlangan/to‘langan/yopilgan.
- Buxgalter hisoblaydi, direktor tasdiqlaydi; to‘lov hujjati va sana qayd qilinadi.
- O‘qituvchi faqat o‘z hisoblangan/to‘langan maoshi va tegishli tafsilotini ko‘radi.
- Soliq va mehnat qonunchiligi bo‘yicha to‘liq ish haqi hisobi alohida baholanadi; modulning dastlabki scopei ichki vedomost.

### 19.2. Kassa va xarajatlar

- Kassa/bank hisoblari, kirim/chiqim kategoriyasi, summa, sana, mas’ul, hujjat va izoh.
- O‘quvchi to‘lovi moliya modulidan bog‘lanadi; qo‘lda ikkinchi kirim yaratib tushumni ikki marta hisoblash mumkin emas.
- Ichki hisoblararo o‘tkazma bog‘langan chiqim/kirim bo‘lib, daromad hisoblanmaydi.
- Kunlik ochish/yopish, boshlang‘ich qoldiq, kutilgan qoldiq, haqiqiy qoldiq va tafovut.
- Tafovut izoh va rahbariyat tasdig‘i bilan; hisobni yashirin o‘zgartirishga yo‘l qo‘yilmaydi.
- Yopilgan kun/davrga o‘zgartirish yangi tuzatish operatsiyasi va audit bilan.
- Xarajat tasdiqlash chegaralari va limitlar rahbariyat sozlamasi; hujjatsiz istisno alohida sabab bilan.
- Bekor qilish storno orqali; tarix o‘chirilmaydi.

## 20. Aloqa, e’lonlar va bildirishnomalar

### 20.1. Tizim ichidagi bildirishnoma — MVP

- Jadval o‘zgarishi, yangi baho, kelmaganlik, hisob chiqarilishi va muhim hisob xavfsizligi hodisasi.
- O‘qilgan/o‘qilmagan, yaratilgan vaqt, tegishli obyektga ruxsatli havola.
- Hodisa saqlanganidan so‘ng bildirishnoma navbatga qo‘yiladi; yuborish xatosi dars/to‘lov yozuvini qayta yaratmaydi.
- Qayta urinishlar va yagona hodisa-kalit bilan takror yuborish nazorat qilinadi.
- Xabar yetkazildi/o‘qildi holatlari farqlanadi; “yuborildi” o‘qilgan degani emas.
- Xabarni ochishda joriy huquq qayta tekshiriladi; eski bildirishnoma bekor vasiylikni chetlab o‘tmaydi.

### 20.2. E’lon va yozishma — 2-bosqich

- E’lon: sarlavha, matn, fayl, muallif, auditoriya, e’lon sanasi, amal qilish muddati.
- Auditoriya: maktab/parallel/sinf/guruh/rol/alohida foydalanuvchi.
- Qoralama, e’lon qilingan va arxiv holatlari; muhim e’lon uchun o‘qiganlik tasdig‘i.
- Suhbat: qatnashchilar, xabarlar, fayllar, yuborish va o‘qish vaqti.
- Ota-ona farzandining o‘qituvchisi va ruxsatli ma’muriyat bilan yozishadi.
- O‘quvchi faqat o‘ziga biriktirilgan fan o‘qituvchisiga yozadi; boshqa o‘quvchilar bilan erkin chat scopega kirmaydi.
- Buxgalter faqat moliyaviy vakolatli ota-onaga tegishli to‘lov bo‘yicha xabar yuboradi.
- Sinf/guruh chatida boshqa bolalarning bahosi, qarzi yoki hujjati ommaga oshkor qilinmaydi.
- Xabarni tahrirlash/bekor qilish siyosati aniq ko‘rinadi; muhim moderatsiya izi saqlanadi.
- Moderatorning yozishmalarga kirish doirasi oldindan belgilangan permission bilan; “barcha chatlarni har kim ko‘ra oladi” rejimi yo‘q.
- Spamga qarshi tezlik va fayl limitlari; shikoyat yuborish va ruxsatli moderatsiya.
- Ishdan tashqari vaqt uchun jim bildirishnoma sozlamasi; tizim favqulodda aloqa o‘rnini bosmaydi.

### 20.3. Qarzdorlik eslatmasi — 2-bosqich

- Muddatdan 3 kun oldin, muddat kuni, 3 va 7 kun kechikkanda — dastlabki taklif.
- Faqat qolgan qarzi musbat va oluvchisi vakolatli hisoblar uchun.
- To‘langan/bekor hisobga eslatma yuborilmaydi.
- Bir vaqtda to‘lov tasdiqlansa yuborishdan oldin qoldiq qayta tekshiriladi.
- MVPda faqat tizim ichidagi qo‘lda/oddiy hisob xabarlari; SMSga tayanuvchi vazifa yo‘q.

### 20.4. Tashqi kanallar

- Telegram bot keyingi bosqichda alohida tasdiq bilan: akkauntni xavfsiz ulash kodi, til, obuna va uzish.
- Bot chatini ulash telefon yoki ismning o‘zi bilan tasdiqlanmaydi.
- SMS keyinchalik provayder tanlanib, tarif va yuborish siyosati tasdiqlangandan so‘ng ulanadi.
- Pullik kanal o‘chiq bo‘lsa tizimning asosiy jarayonlari ishlashda davom etadi.
- Provayder kalitlari UI, audit, eksport yoki manba kodga chiqmaydi.
- Shablonlar foydalanuvchi tiliga mos; tarjima bo‘lmasa UZga fallback.

## 21. Murojaatlar va ota-ona kabineti

### 21.1. Murojaatlar — 2-bosqich

- Turlar: sababli kelmaslik, ma’lumotnoma, ma’lumotni tuzatish, boshqa murojaat.
- Murojaat: farzand, turi, matn, tegishli sana/davr, fayl, yuboruvchi, mas’ul va holat.
- Holat: yuborilgan/ko‘rib chiqilmoqda/tasdiqlangan/rad etilgan/yopilgan.
- Qabul qiluvchi mas’ul yordamchi admin yoki sinf rahbariga tayinlanadi; yordamchining lavozimi avtomatik farqli permission bermaydi.
- Qaror, muallif, sana va izoh ota-onaga ko‘rinadi; rad etishda sabab majburiy.
- Tasdiqlangan sababli kelmaslik tegishli davomatni tuzatishga asos bo‘ladi; noma’lum darslar avtomatik “kelmadi”ga aylantirilmaydi.
- Ma’lumotnoma shablonlari va rasmiy imzo talabi alohida maktab tartibiga bog‘liq.
- Yig‘ilishga qatnashish: tadbir, ota-ona taklifi va qatnashaman/qatnasha olmayman javobi; 2-bosqich.

### 21.2. Ota-ona kabineti

- Farzand tanlash; bog‘lanmagan bola qidiruvda yoki havola orqali ochilmaydi.
- Har bir farzand uchun bugungi/haftalik jadval, davomat, fan baholari, chorak natijasi.
- 2-bosqichdan uy vazifasi, intizom va murojaatlar.
- Vakolatli vasiy uchun shartnoma, chiqarilgan hisoblar, qarz/avans, to‘lov va kvitansiya.
- MVPda to‘lov ma’lumotlarini ko‘rish; tizim orqali onlayn to‘lash 2-bosqichda.
- Ota-ona o‘z profilining ruxsatli kontaktlarini o‘zgartirishni so‘raydi; bolaning bahosi, sinfi, shartnoma narxi yoki vasiylik huquqini o‘zi tahrirlamaydi.
- Boshqa bolaning baholari, qarzi yoki shaxsiy kartasi sinf statistikasidan ham oshkor qilinmaydi.

## 22. O‘quvchi kabineti va faollik tizimi

### 22.1. O‘quvchi kabineti

- O‘z jadvali, fanlar, baholar, davomat va ruxsatli profil.
- 2-bosqichdan vazifa topshirish, material, intizom qaydlari va ruxsatli xabar.
- Oila moliyasi, shartnoma narxi, qarz va boshqa bolalarning shaxsiy ma’lumoti yo‘q.
- O‘quvchi akkaunti ochish barcha yoshda majburiy emas; maktab qaysi sinflarga akkaunt berishni belgilaydi.
- Akkauntsiz o‘quvchi uchun davomat, jurnal va ota-ona kabineti ishlaydi.

### 22.2. Faollik — 3-bosqich, o‘chiq holatdan boshlanadi

- XP, daraja va yutuqlar alohida modul.
- Qaysi hodisalar uchun XP berilishi, limit, takroriy olish va bekor qilish qoidalari tasdiqlanadi.
- XP akademik baho, intizom yoki pul bilan avtomatik birlashtirilmaydi.
- Ommaviy reyting dastlab o‘chiq; maktab yoqsa auditoriya va ko‘rinadigan ma’lumot oldindan belgilanadi.
- Qayta bajarilgan hodisa takroriy XP bermaydi.
- Hodisa bekor qilinsa tegishli XP tuzatish yozuvi orqali qaytariladi.
- Modulli o‘chirish o‘quv jarayonining asosiy funksiyalarini buzmaydi.

## 23. Nazorat panellari va hisobotlar

### 23.1. Rolga mos bosh sahifa

- Direktor: faol o‘quvchilar, bugungi davomat qamrovi, kelmaganlar, to‘ldirilmagan darslar, to‘lov muddati o‘tgan hisoblar, tasdiq kutayotgan moliyaviy so‘rovlar.
- Yordamchi adminlar: bir xil boshlang‘ich bosh sahifa — jadval istisnolari, guruhga taqsimlanmaganlar, jurnal qamrovi/yopilishi, murojaat/intizom va ruxsatli moliya ko‘rsatkichlari. Direktor cheklagan funksiyalarning kartalari yo‘qoladi. Batafsil audit ko‘rinmaydi.
- O‘qituvchi: bugungi darslar, to‘ldirilmagan jurnal, keyinchalik tekshirilmagan vazifalar.
- Buxgalter: hisob chiqarish holati, tushum, qarz, taqsimlanmagan avans, tasdiq kutayotgan storno/refund.
- Ota-ona: tanlangan farzandning yaqin darsi, yangi natija, vakolatli moliyaviy xulosa.
- O‘quvchi: bugungi jadval, keyinchalik yaqin vazifa muddatlari va yangi tekshirilgan ish.
- Har bir ko‘rsatkichning davri, filtri va oxirgi yangilangan vaqti ko‘rinadi.

### 23.2. MVP hisobotlari

- O‘quvchi kontingenti va tanlangan sanadagi sinf/guruh tarkibi.
- Qabul, chiqarish, sinf ko‘chirish va bitirish harakati.
- Davomat, kechikish, belgilash qamrovi va to‘ldirilmagan darslar.
- Fan baholari va chorak/yillik natija; baholash qamrovi.
- Hisoblar, tasdiqlangan to‘lovlar, qarzdorlik va avans.
- To‘lov usuli bo‘yicha tushum; refund va storno alohida.
- Direktor uchun audit filtri va eksport.
- Shaxsiy kvitansiya va bolaning ruxsatli natijasi.

### 23.3. Keyingi hisobotlar

- 2-bosqich: qabul konversiyasi, intizom, vazifa bajarilishi, eslatma yetkazilishi.
- 3-bosqich: maosh, kassa, xarajatlar, qarzdorlik yoshi 1–30/31–60/61–90/90 kundan ko‘p, batafsil boshqaruv tahlili.
- Qarzdorlik yoshi hisobot sanasi va to‘lov muddatiga asoslanadi; muddatga yetmagan qoldiq alohida.
- Tushum va hisoblangan daromad alohida: hisob chiqarilishi pul tushganini anglatmaydi.
- Bekor yozuvlar standart amaldagi hisobotdan chiqariladi; tarixiy holat filtri bilan ko‘rinadi.
- Hisobot formula, davr va statuslardan foydalanish qoidalari bilan hujjatlashtiriladi.

### 23.4. Eksport

- Ruxsatli ro‘yxatlar XLSX va mazmuniga mos PDFga chiqariladi.
- Eksport joriy filtr, sana va tanlangan ustunlar bilan; butun bazani yashirincha eksport qilmaydi.
- Faylda hisobot nomi, davri, yaratilgan vaqt va filtri bo‘ladi.
- Eksport huquq doirasidan tashqaridagi ustunlarni o‘z ichiga olmaydi.
- Katta eksport navbatda bajariladi; tayyor fayl faqat buyurtma bergan yoki ruxsatli shaxsga.
- Eksport vaqtida va yuklab olishda huquq qayta tekshiriladi.
- Excel formulasi sifatida talqin qilinadigan foydalanuvchi matni xavfsiz matn ko‘rinishida chiqariladi.
- Audit/moliya/shaxsiy ma’lumot eksporti qayd etiladi.

## 24. Import, fayllar va hujjatlar

### 24.1. Excel import — MVP

- O‘quvchilar, vasiy bog‘lanishlari va xodimlar uchun versiyalangan shablon. 2026-10-09 qo‘shimchasi: o‘qituvchilar va dars jadvali uchun ham alohida Excel shabloni; jadval importi mavjud sinf/guruh, fan, o‘qituvchi va xona bilan tekshiriladi, avval qoralama yaratiladi.
- Import fayli faqat `.xlsx`; boshqa format uchun foydalanuvchiga tushunarli ogohlantirish. UI va API bir xil cheklovni qo‘llaydi; kengaytma/MIME bilan birga haqiqiy OOXML mazmuni tekshiriladi. Makros, katak formulasi, tashqi manba va ichiga joylangan faol obyekt rad etiladi.
- Jarayon: shablon yuklash → faylni tekshirish → natijani oldindan ko‘rish → xatolarni tuzatish → tasdiqlash → yakuniy natija.
- Majburiy ustunlar, sana formati, sinf/fan mavjudligi va takroriy yozuvlar tekshiriladi.
- MVP uchun 5 000 qatorgacha — taklif; kattaroq hajm alohida kelishiladi.
- Importning o‘zi login/parolni ommaviy yaratmaydi; akkaunt berish alohida nazoratli amal.
- Xatoli qatorlar aniq satr/ustun/sabab bilan ko‘rsatiladi; yashirin tashlab ketish yo‘q.
- “Faqat to‘g‘ri qatorlar” rejimi bo‘lsa, foydalanuvchi alohida tasdiqlaydi va natijada qabul/rad soni ko‘rinadi.
- Bir import ishini qayta bajarish tasodifiy takroriy kartalarni yaratmaydi; import ID va qator natijalari saqlanadi.
- Mavjud kartaga o‘zgartirish alohida rejim va moslashtirish kaliti bilan; F.I.Sh.ning o‘zi unique kalit emas.
- Moliya boshlang‘ich qoldig‘i oddiy o‘quvchi importidan alohida, buxgalter va direktor nazoratida.
- Tafsilotlar, himoya va qabul sinovlari: [EXCEL-IMPORT.md](EXCEL-IMPORT.md). Ushbu qo‘shimcha importga tegishli; 24.2dagi boshqa hujjat/rasm yuklash turlarini bekor qilmaydi.

### 24.2. Fayllar — taklif etilgan limitlar

- Profil rasmi: JPEG/PNG/WebP, 5 MBgacha.
- Hujjat/vazifa: PDF, JPEG/PNG, DOCX/XLSX/PPTX, 20 MBgacha.
- Audio/video, arxiv, executable va makrosli Office fayllari MVPda qabul qilinmaydi.
- Fayl turi kengaytma bilangina emas, MIME va mazmun orqali tekshiriladi.
- Fayllar karantinda tekshiriladi; zararli yoki tekshirish tugamagan fayl yuklab olish uchun ochilmaydi.
- Virus tekshiruvi pullik obunani majbur qilmaydigan server yechimi bilan tashkil etilishi mumkin; haqiqiy tanlov texnik loyihalashda.
- Maxfiy fayl public katalogda turmaydi; ruxsat tekshirilgan endpoint yoki qisqa muddatli himoyalangan havola bilan beriladi.
- Rasm metadata orqali ortiqcha shaxsiy ma’lumot oshkor qilmasligi tekshiriladi.
- Fayl nomi bazadagi IDdan alohida; xavfli yo‘l va nomlar rad etiladi.
- Kvitansiya/shartnoma versiyasi almashtirilsa oldingi hujjat siyosatga mos tarixda saqlanadi.
- Keraksiz vaqtinchalik fayllar tozalanadi; bog‘langan hujjat tasodifan tozalanmaydi.
- Katta hajm va zararli fayl uchun foydalanuvchi tilida aniq xato; tekshirish holati ko‘rinadi.

## 25. Audit, nazorat va ma’lumot tarixi

### 25.1. Auditga yoziladigan amallar

- Login xavfsizlik hodisalari, akkaunt bloklash, parol tiklash, rol/profil/permission o‘zgarishi.
- O‘quvchi/vasiy bog‘lanishi, sinf/guruh a’zoligi va holati o‘zgarishi.
- Jadval e’lon qilish/o‘zgartirish, dars ko‘chirish/bekor qilish, o‘rinbosar.
- Davomat, baho, yakuniy jurnal, intizom mezoni va qaydi.
- Tarif/chegirma, shartnoma, hisob, to‘lov/taqsimlash, tasdiq, storno/refund, keyinchalik maosh/kassa.
- Muhim eksport/import, shaxsiy ma’lumotga ta’sirli konfiguratsiya.

### 25.2. Audit yozuvi

- Hodisa IDsi, server vaqti, muallif IDsi, amal paytidagi rol/lavozim nusxasi.
- Avtomatik hisob/online callback/fon vazifasida muallif turi SYSTEM, job yoki tashqi hodisa IDsi va boshlovchi foydalanuvchi mavjud bo‘lsa qayd etiladi; soxta direktor akkaunti muallif qilib qo‘yilmaydi.
- Amal turi, obyekt turi va IDsi, tegishli bola/fan/dars/sinf/guruh.
- Eski va yangi qiymatlarning xavfsiz nusxasi; sabab va tasdiqlovchi.
- Request/correlation ID, IP, qurilma/brauzer ma’lumoti mavjud bo‘lsa.
- IPdan haqiqiy joylashuv yoki shaxsning kimligi ishonchli aniqlangan deb hisoblanmaydi.
- Orqa sana/kech yozuv belgisi va hodisaning biznes sanasi.
- Parol, TOTP siri/kodlari, sessiya tokeni, provayder credentiallari va ortiqcha sezgir hujjat mazmuni auditga yozilmaydi.
- Biznes o‘zgarishi va tegishli audit yozuvi izchil saqlanadi; muhim audit yozilmasa operatsiya muvaffaqiyatli deb tugamaydi.

### 25.3. Himoya va ko‘rish

- Batafsil auditni faqat direktor ko‘radi va eksport qiladi.
- Yordamchi admin jurnalni UI/API/eksport orqali ocholmaydi.
- Operatsiyani bajargan shaxsga “saqlandi/tuzatildi” ko‘rinishi yoki hujjat statusi ko‘rsatilishi auditga umumiy kirish degani emas.
- Ilova DB akkauntida audit UPDATE/DELETE huquqi bo‘lmaydi; tegishli DB cheklovlari qo‘llanadi.
- Xesh zanjiri parallel yozuvlar uchun xavfsiz ketma-ketlik bilan shakllanadi; tekshirish vazifasi mavjud.
- Xesh zanjiri nusxasi yoki nazorat belgisi alohida himoyalangan joyda saqlanadi.
- DB infratuzilmasi egasining to‘liq kirishi alohida ishonch va boshqaruv doirasidir; ilovadagi append-only himoya uni mutlaq cheklamaydi.
- Audit saqlash muddati va arxiv rejasi yuridik/operatsion talabga mos tasdiqlanadi.
- Filtrlar: muallif, rol, bola, fan, sinf/guruh, amal, sana, kech yozuv, correlation ID.

### 25.4. Direktor maqomini himoyalash

- Bitta faol direktor mavjud; oddiy foydalanuvchi boshqaruvi uni bloklash/o‘chirish/rolini o‘zgartirishga yo‘l qo‘ymaydi.
- Direktor boshqa rolga o‘tkazilishdan oldin egalik yangi tasdiqlangan direktorga nazoratli topshiriladi.
- Egalik topshirish ikki direktorning bir vaqtning o‘zida faol bo‘lib qolishini oldini oladi.
- Egani tiklash/topshirish uchun maktab vakolatini hujjat bilan tekshirish, kuchli qayta tasdiqlash va alohida qayd talab qilinadi.
- Direktor ham auditni yoki moliyaviy tarixni izsiz o‘chira olmaydi.

## 26. Ma’lumotlar bazasi uchun konseptual talablar

Yuborilgan ERD boshlang‘ich model sifatida foydalaniladi. Quyidagi jadval to‘liq SQL/Prisma sxemasi o‘rnini bosmaydi; tasdiqdan keyin maydonlar, indekslar va migratsiyalar ishlab chiqiladi.

| Domen | Asosiy obyektlar |
|---|---|
| Tashkilot | School, SchoolSetting, SchoolBranding, SchoolBillingPolicy |
| Kirish va huquqlar | User, Role, Permission, RolePermission, AssistantPermissionDefault, UserPermissionOverride, Session, LoginHistory, TOTPRecovery |
| Shaxslar | Student, Guardian, StudentGuardian, Staff, StaffAssignment |
| O‘quv tuzilmasi | AcademicYear, Term, SchoolClass, ClassEnrollment, ClassTeacherAssignment, Subject, TeacherSubject, ClassSubject, Room, Holiday, TimeSlot |
| Guruhlar | GroupScheme, GroupSchemeClass, Group, GroupMember, GroupTeacherAssignment |
| Jadval/dars | ScheduleVersion, SharedTeachingBlock, ScheduleEntry, ScheduleException, Lesson, LessonParticipant |
| Jurnal | Attendance, AttendanceRevision, Assessment, AssessmentAttempt, Grade, GradeRevision, JournalClosure, GradingPolicyVersion, GradeCalculation, JournalEditGrant |
| Vazifalar | Homework, HomeworkRecipient, HomeworkSubmission, SubmissionReview, LearningMaterial |
| Intizom | PointCriterion, PointCriterionVersion, PointRecord, PointCancellationRequest |
| Qabul | Application, ApplicationActivity, FollowUpTask |
| Moliya | Service, TariffVersion, Contract, ContractVersion, Discount, ContractDiscount, ApprovalRequest, Invoice, InvoiceLine, InvoiceAdjustment, Payment, PaymentAllocation, AllocationReversal, FinancialEntry, Reversal, Refund, OpeningBalance |
| Maosh/kassa | SalaryPolicyVersion, WorkRecord, PayrollSheet, PayrollItem, CashAccount, CashTransaction, CashClosing, ExpenseCategory |
| Aloqa | Announcement, AnnouncementTarget, AnnouncementReceipt, Conversation, ConversationParticipant, Message, Meeting, MeetingResponse, Notification, NotificationDelivery, ChannelBinding |
| Murojaat/fayl | Request, RequestDecision, FileAsset, FileLink, ImportJob, ImportRowResult, ExportJob |
| Audit/faollik | AuditLog, AuditCheckpoint, XPEvent, Achievement, StudentAchievement |

### 26.1. Majburiy yaxlitlik

- User bitta rolga ega; bir nechta UserRole bog‘lanishi ishlatilmaydi.
- Yordamchi adminlarning yagona standart permission to‘plami va UserPermissionOverride orqali direktor bergan individual cheklov/tiklash yuritiladi; lavozimga bog‘liq avtomatik profil yo‘q.
- Profil User bilan ixtiyoriy birga-bir; akkauntsiz profil mumkin.
- FKlar maktab doirasidan tashqari obyektga bog‘lanishni rad etadi.
- Bir o‘quvchining sinf a’zolik davrlari ustma-ust tushmaydi.
- Bir sxemada o‘quvchining guruh a’zolik davrlari ustma-ust tushmaydi.
- A’zolikdagi tugash boshlanishdan keyin; NULL tugash ochiq davr.
- GroupMemberdagi schemeId takror saqlansa, u Group.schemeIdga mosligi bazada tekshiriladi.
- Dars/o‘quvchi davomati, jadval/sana darsi, hisob davri va provayder tranzaksiyasi tegishli unique cheklovlarga ega.
- Akademik baho 0–100; intizom bali musbat; moliyaviy yozuv turi va ishorasi mos.
- Maksimal decimal hajm oshsa operatsiya rad etiladi; summa kesib tashlanmaydi.
- Baho/ball/to‘lov muallifi o‘chirilgani uchun tarix CASCADE bilan yo‘qolmaydi.
- Moliyaviy bog‘lanishlar, amaldagi qoldiq va tarixiy qaydlar izchil; balans uchun yagona hisoblash manbasi belgilanadi.
- So‘rovlar uchun maktab, status, sana, sinf/guruh/o‘quvchi va tashqi reference bo‘yicha indekslar.

### 26.2. Parallel ishlash va migratsiya

- To‘lov/taqsimlash/refund, egalik o‘tkazish va a’zolik ko‘chirish tranzaksiyada bajariladi.
- Ikki parallel so‘rov qoldiqdan ortiq taqsimlash/refund yoki ikki direktor yaratmasligi kerak.
- Tahrirlangan obyekt version/updatedAt bilan tekshiriladi; eski nusxa ustidan yashirin yozish yo‘q.
- Ma’lumotlar bazasi cheklovlari faqat frontend validatsiyasiga tayanmaydi.
- Migratsiyalar versiyalanadi va namunaviy nusxada tekshiriladi; mavjud moliya/jurnal tarixini yo‘qotmaydi.
- Muayyan moliyaviy event yozuvlari immutable; amaldagi status/proyeksiya auditli boshqarilishi mumkin.
- Aloqa va avans kabi hisobot qoldiqlari ko‘chirma hisob bo‘lsa, asosiy tarixdan qayta hisoblash/reconciliation mavjud.

### 26.3. Maydonlar va validatsiya uchun boshlang‘ich shartnoma — taklif

| Obyekt | Majburiy biznes maydonlari | Asosiy validatsiya |
|---|---|---|
| User | login, role, status, lang | login yagona; profil yaratish uchun User majburiy emas |
| Student | firstName, lastName, ichki raqam, status | ichki raqam yagona; faol sinfga qabulda tug‘ilgan sana talab etiladi |
| Guardian | F.I.Sh., kamida bitta aloqa usuli | login bo‘lmasa ham bog‘lanish mumkin; telefon xalqaro formatda |
| StudentGuardian | studentId, guardianId, relation, startDate, kirish doirasi | davr mos; bir xil faol bog‘lanish takrorlanmaydi |
| Staff | F.I.Sh., position, status, ish boshlanish sanasi | ish tugashi boshlanishdan oldin emas |
| AcademicYear/Term | name, startDate, endDate, status | davr to‘g‘ri; Term o‘z yiliga sig‘adi |
| SchoolClass | academicYearId, grade, label, capacity | boshlang‘ich sinf bosqichi 1–11; sig‘im musbat; kengaytirish alohida |
| ClassEnrollment/GroupMember | studentId, nishon ID, startDate | sana intervali va tarixiy moslik; endDate ixtiyoriy |
| ScheduleEntry | fan, nishon, o‘qituvchi, xona, hafta kuni, vaqt, davr | hafta kuni 1–7; startTime < endTime; to‘qnashuv yo‘q |
| Lesson | fan, nishon, sana/vaqt, holat, qatnashchilar ro‘yxati | rejalashtirilgan va haqiqiy ma’lumot ajratiladi |
| Attendance | lessonId, studentId, status, markedBy | belgilangan vaqt serverdan; belgilashga ruxsatli qatnashchi |
| Grade | studentId, subjectId, academicYearId, type, value, manba muallifi yoki hisoblash ID | 0–100; yakuniy avtomatik turda formula versiyasi va tegishli Term/yil unique doirasi |
| JournalEditGrant | teacherId, lesson/assessment, date, actions, reason, expiresAt, grantedBy | qayta ochish vakolati; scope va tugash vaqti majburiy; bekor/muddati o‘tgan ruxsat ishlamaydi |
| SchoolBranding | schoolId, displayName, logo/shior/rang, version | faqat direktor tahriri; public javob minimal; nom/kontrast/fayl tekshiriladi |
| SchoolBillingPolicy | schoolId, monthlyDueDay, effectiveFrom, status | boshlang‘ich dueDay 5; 1–31; chiqarilgan hisoblarga o‘zicha retroaktiv o‘zgarish yo‘q |
| PointRecord | studentId, criterion nusxasi, kind, points, givenBy | musbat ball; mezon vakolati; sinf konteksti saqlanadi |
| Contract | number, studentId, payerId, period, policy, status | maktabdagi umumiy kun 1–31 yoki tasdiqlangan istisno; narx/chegirma tasdiqlangan |
| Invoice | contractId, period, dueDate, lines, status | qator yig‘indisi jami bilan teng; musbat/0 chiqish asosli |
| Payment | studentId, payer, amount, method, receivedAt, status, acceptedBy | amount > 0; takroriy tashqi tranzaksiya yo‘q |
| ApprovalRequest | turi, nishon, sabab, so‘rovchi, holat | muhim summa/qoida o‘zgarsa avvalgi tasdiq yaroqsiz, yangisi talab |
| FileAsset | owner/context, originalName, MIME, size, scanStatus | xususiy kirish, tur/hajm va zararli fayl tekshiruvi |

- Pul uchun boshlang‘ich saqlash formati Decimal(14,2); foydalanuvchi kiritgan ikki kasrdan ortiq pul qiymati yashirin kesilmaydi, format xatosi bilan qaytariladi.
- F.I.Sh. qismlari 1–100 belgi, hujjat/obyekt nomi 1–200, oddiy izoh 2 000gacha, vazifa/e’lon/murojaat matni 10 000gacha, chat xabari 4 000gacha — taklif.
- Tug‘ilgan sana kelajakda bo‘lishi mumkin emas; hujjat raqamlari turi bo‘yicha tekshiriladi, ortiqcha majburiy hujjat yig‘ilmaydi.
- Qoralama karta to‘liq bo‘lmasa saqlanishi mumkin; “faol”ga o‘tkazishda zarur maydonlar qayta tekshiriladi.
- Status/type oddiy erkin string emas, tasdiqlangan qiymatlar ro‘yxati bilan boshqariladi.
- Obyektning createdAt/updatedAt va muallif maydonlari serverda yuritiladi; browser yuborgan actorIdga ishonilmaydi.
- Bir bosqichning barcha APIlari uchun aniq maydon nomi, nullable/required, limit va xato kodlari texnik shartnomada yoziladi.

### 26.4. Nazorat uchun hisob-kitob misollari

- Oylik tarif 2 000 000 UZS va 10% chegirma: chiqarilgan hisob 1 800 000 UZS. 1 000 000 UZS to‘lovdan keyin qarz 800 000 UZS.
- Keyingi 1 000 000 UZS to‘lovdan 800 000 hisobga taqsimlanadi, 200 000 avans qoladi. Hisob qarzi 0; avans qarz sifatida ko‘rsatilmaydi.
- Oxirgi to‘lov xato bo‘lib, to‘liq storno tasdiqlansa, uning 800 000 taqsimlashi va 200 000 avansi ham qaytariladi: qarz yana 800 000, avans 0.
- Shu holatda boshqa haqiqiy to‘lovni tasodifan bekor qilish mumkin emas; qarshi yozuv aniq original to‘lovga bog‘lanadi.
- Ikki belgilangan darsda KELDI va SABABLI_KELMADI bo‘lsa, qatnashuv 50%, sababli kelmaslik 1. Uchinchi dars belgilanmagan bo‘lsa qamrov 2/3, belgilangan darslar qatnashuvi 50% bo‘lib qoladi.
- 80, 90 va bahosiz yozuvning oddiy o‘rtachasi 85; 80, 90 va haqiqiy 0 bahoning o‘rtachasi 56,666... . Yakuniy ko‘rsatish aniqligi tasdiqlanadigan yaxlitlash siyosatiga bog‘liq. O‘rtacha chorak formulasi tasdiqlanib, manbalar shu davrga tegishli bo‘lsa tizim undan yakuniy natija oladi; tasdiqsiz son faqat oraliq/taklif hisobidir.

## 27. Ekranlar va funksional navigatsiya

Bu bo‘lim ekranlarning vazifasini belgilaydi. Rang, shrift, menyu joylashuvi va vizual komponentlar dizayn bosqichida kelishiladi.

| Ekran guruhi | Tarkib | Bosqich |
|---|---|---|
| Kirish | Login/parol, birinchi parol almashtirish, direktor/buxgalter TOTP, sessiya muddati xabari | 1 |
| Bosh sahifa | Rolga mos kartalar va ish navbati | 1 |
| Foydalanuvchilar | Akkauntlar, status, shaxsiy permission, vaqtinchalik parol, sessiyalar | 1 |
| Yordamchi adminlar | Direktor uchun yaratish/bloklash, yagona standart va individual permission; standartga qaytarish | 1 |
| O‘quvchilar | Ro‘yxat, karta, vasiylar, hujjatlar, sinf/guruh tarixi | 1 |
| Xodimlar | Karta, fan/yuklama, biriktirishlar | 1 |
| O‘quv tuzilmasi | Yil/chorak, fan, sinf, xona, vaqt oralig‘i, kalendar | 1 |
| Guruhlar | Sxema, guruh, tarkib, ko‘chirish va taqsimlanmaganlar | 1 |
| Jadval | Sinf/guruh/o‘qituvchi/xona ko‘rinishi, qoralama, tekshiruv, e’lon | 1 |
| Davomat | Dars ro‘yxati, tez belgilash, tuzatish, kunlik nazorat | 1 |
| Jurnal | Fan/sinf/guruh, baholash ishlari, avtomatik chorak/yil, kunlik 20:00 yopish, vaqtli grant va chorak yopish | 1 |
| Moliya | Tarif, chegirma, shartnoma, hisob, to‘lov, qarz, avans, tasdiqlar | 1 |
| Audit | Direktor uchun izlash, filtr, yozuv tafsiloti, eksport | 1 |
| Import/eksport | Shablon, tekshirish, progress, natija | 1 |
| Bildirishnoma | Tizim ichidagi xabarlar va profil sozlamasi | 1 |
| Ota-ona/o‘quvchi kabineti | Tegishli shaxsiy o‘quv va ruxsatli moliya sahifalari | 1 |
| Vazifa/material | Yaratish, topshirish, tekshirish, kutubxona | 2 |
| Intizom | Mezon, jarima/rag‘bat, bekor qilish, sinf xulosasi | 2 |
| Qabul | Voronka, ariza, faoliyat, eslatma/vazifa | 2 |
| Aloqa/murojaatlar | E’lon, suhbat, murojaat, yig‘ilish javobi | 2 |
| Onlayn to‘lov | Provayder ulansa to‘lash va tranzaksiya nazorati | 2, shartli |
| Maosh/kassa | Vedomost, hisoblar, xarajat, kunlik yopish | 3 |
| Faollik | XP/yutuq sozlamasi va shaxsiy ko‘rinish | 3, shartli |
| Integratsiyalar | Telegram, keyinchalik SMS, davlat/uchinchi tomon | Tasdiqlangan bosqich |
| Maktab sozlamalari | Direktorning maktab nomi/shiori/logotip/rangi, umumiy siyosat va ruxsatli akademik sozlama | 1 |

### 27.1. Har bir ro‘yxat

- Qidiruv, mazmuniga mos filtr, saralash, sahifalash.
- Standart 25 qator, 10/25/50/100 variantlari — taklif.
- Filtr saqlanishi, tozalash, umumiy natija soni.
- Jadval ustunlari huquqqa mos; telefon ekranida muhim maydonlar tushunarli.
- Filtr ostida natija yo‘qligi “bazada hech qanday yozuv yo‘q” holatidan ajratiladi.
- Ommaviy amallar tanlangan yozuv soni va ta’sirini ko‘rsatadi; qatorlarga permission alohida tekshiriladi.
- Arxiv holati aniq filtr bilan; faol ro‘yxatga yashirin qo‘shilmaydi.

### 27.2. Har bir forma

- Majburiy maydon belgisi, format misoli, matn uzunligi va maydon yonidagi xato.
- Server va client validatsiyasi; server yakuniy manba.
- Saqlashda loading, takror bosishni cheklash, muvaffaqiyatli/xatoli natija.
- Saqlanmagan o‘zgarish bilan chiqishda ogohlantirish.
- Xavfli amal oldidan yozuv nomi, natija, sabab va tasdiq.
- Tarmoq uzilganda kiritilgan ma’lumot shu ochiq oynada imkon qadar qoladi; maxfiy forma localStoragega yashirin saqlanmaydi.
- Saqlash holati noma’lum bo‘lsa “saqlandi” deb da’vo qilinmaydi; tekshirish/qayta urinish mavjud.
- Bo‘sh holat, yuklanish, xato va ruxsat yo‘q holatlari alohida.
- Hisoblangan summa/taklif va tasdiqlangan qiymat ajratiladi.

### 27.3. Direktorning to‘liq navigatsiya menyusi

Quyidagi katalog — mahsulotning to‘liq menyusi. Bosqich “1” MVPni, “2” va “3” keyingi scope’larni anglatadi; bu sahifalar hozir dasturda yaratilgan degani emas. Direktor faol bosqichdagi barcha bandlarni ko‘radi.

| № | Asosiy menyu | Ichki sahifalar | Bosqich |
|---|---|---|---|
| 1 | Bosh sahifa | Nazorat paneli; kunlik ko‘rsatkich; bajarilmagan ishlar; tasdiq kutayotganlar | 1 |
| 2 | O‘quvchilar | O‘quvchilar ro‘yxati; karta; ota-onalar/vasiylar; sinf/guruh tarixi; qabul/chiqarish/bitirish; import | 1 |
| 3 | Xodimlar | O‘qituvchilar va boshqa xodimlar; karta; fan biriktirish; yuklama; ish vaqti; import | 1 |
| 4 | Sinflar | Sinflar va parallellar; sinf tarkibi; sinf rahbari; fan rejasi; keyingi yilga o‘tkazish | 1 |
| 5 | Guruhlar | Guruh sxemalari; ichki guruhlar; daraja guruhlari; 7–8–9 kabi aralash bosqichlar; a’zolik; taqsimlanmaganlar | 1 |
| 6 | Dars jadvali | Haftalik jadval; sinf/guruh/o‘qituvchi/xona ko‘rinishi; sinxron fan bloklari; qoralama/e’lon; o‘rinbosar/istisno; to‘qnashuvlar | 1 |
| 7 | Davomat | Dars davomatlari; kunlik nazorat; kelmagan/kechikkanlar; belgilanmaganlar; sababli tuzatish | 1 |
| 8 | Elektron jurnal | Fan/sinf/guruh jurnali; kunlik/nazorat baholari; avtomatik chorak/yil natijalari; mavzular; 20:00 yopilish; qayta ochish ruxsatlari; formula tafsiloti | 1 |
| 9 | Uy vazifalari va materiallar | Vazifalar; topshiriqlar; tekshirish holati; o‘quv materiallari | 2 |
| 10 | Intizom | Jarima mezonlari; rag‘bat mezonlari; jarima qaydlari; rag‘bat qaydlari; bekor qilish so‘rovlari; sinf/o‘quvchi xulosasi | 2 |
| 11 | Qabul | Arizalar voronkasi; suhbatlar; manbalar; mas’ul/vazifalar; qabulga o‘tkazish | 2 |
| 12 | Moliya | Tariflar; chegirma/bepul o‘quvchilar; shartnomalar; oylik hisoblar; to‘lovlar; qarzdorlik; avans; kvitansiya; storno/refund va tasdiqlar; onlayn tranzaksiya nazorati | 1; onlayn 2, shartli |
| 13 | Maosh va kassa | Ish hisoblari; stavkalar; maosh vedomosti; avans/bonus; kassa/bank; xarajat; kunlik yopish | 3 |
| 14 | Aloqa va murojaatlar | E’lonlar; yozishmalar; murojaatlar; yig‘ilish/tadbir takliflari; yuborish tarixi | 2; Telegram 3, shartli |
| 15 | Hisobotlar | Kontingent; davomat; o‘zlashtirish; moliya; import/eksport ishlarining tarixi; keyinchalik qabul/intizom/maosh/kassa | 1; tegishli hisobot 2–3 |
| 16 | Foydalanuvchilar va huquqlar | Akkauntlar; yordamchi adminlar; standart vakolat; individual kamaytirish/tiklash; parol reset; bloklash; sessiyalar | 1 |
| 17 | O‘zgarishlar jurnali | Audit ro‘yxati; yozuv tafsiloti; kech baholar; filtr; eksport | 1, faqat direktor |
| 18 | Maktab sozlamalari | Brend va ko‘rinish; nom/shior/logotip/rang; maktab rekvizitlari; o‘quv yili/chorak; fan/xona/vaqt/kalendar; umumiy 5-sana to‘lov siyosati; baholash siyosati; xavfsizlik; integratsiyalar | 1; integratsiya o‘z bosqichida |

**MVP direktor menyusi — 13 band:** Bosh sahifa, O‘quvchilar, Xodimlar, Sinflar, Guruhlar, Dars jadvali, Davomat, Elektron jurnal, Moliya, Hisobotlar, Foydalanuvchilar va huquqlar, O‘zgarishlar jurnali, Maktab sozlamalari.

- Keyingi bosqich sahifalari MVPda bo‘sh “tez orada” bandlari qilib ko‘rsatilmaydi; modul faollashganda menyu paydo bo‘ladi.
- Formula “Elektron jurnal”da natija izohi bilan ko‘rinadi; yagona tahrir sahifasi “Maktab sozlamalari → Baholash siyosati”. Ikki mustaqil formula sozlamasi yo‘q.
- Fan/xona/kalendar uchun jadvaldan tezkor havola bo‘lishi mumkin; asosiy ma’lumotnoma sahifasi bitta.
- Import tegishli O‘quvchilar/Xodimlar ekranida; eksport tegishli ro‘yxatda. Ishlar tarixi Hisobotlar orqali ruxsatli ko‘rinadi; bir amal ikki marta bajarilmaydi.
- XP/yutuq yoqilsa uning direktor sozlamasi Maktab sozlamalarida, natijasi tegishli hisobot/o‘quvchi kabinetida. Faqat shu uchun majburiy alohida yuqori menyu yo‘q.
- Filial/ko‘p maktab, davlat integratsiyasi va avtomatik jadval generatori hozir navigatsiyada faol deb ko‘rsatilmaydi.

### 27.4. Rolga qarab menyuning kamayishi

| Rol | Ko‘rinadigan bandlar va doira |
|---|---|
| Direktor | Faol bosqichdagi 18 bandning barchasi; direktorning eksklyuziv ichki sahifalari ham ochiq |
| Yordamchi admin | Bir xil standart menyu: direktor katalogidagi ruxsatli amallar, O‘zgarishlar jurnali bundan mustasno. Foydalanuvchilar bo‘limida oddiy akkauntlar; admin/huquq boshqaruvi yo‘q. Maktab sozlamalarida faqat ruxsatli akademik sahifalar; Brend/egalik/eksklyuziv moliyaviy tasdiq yo‘q. Direktor permissionni kamaytirsa tegishli band yoki ichki sahifa yo‘qoladi |
| O‘qituvchi | Bosh sahifa; O‘quvchilarim; Sinflarim va guruhlarim; Dars jadvalim; Davomat; Elektron jurnal; 2-bosqichda Uy vazifalari/materiallar, ruxsatli Intizom va Aloqa; Hisobotlarim; 3-bosqichda Maoshim. Faqat tayinlangan dars/sinf/guruh va o‘z maoshi |
| Buxgalter | Bosh sahifa; moliya uchun minimal O‘quvchilar/to‘lovchilar; Moliya; Moliyaviy hisobotlar; 2-bosqichda moliyaviy Aloqa; 3-bosqichda Maosh va kassa. Akademik jurnal/davomat/admin/audit/maktab brendi yo‘q |
| Ota-ona | Bosh sahifa; Farzandlarim; Jadval; Baholar; Davomat; vakolat berilgan To‘lovlar/shartnoma; 2-bosqichda Uy vazifalari, Intizom, Aloqa/murojaat. Farzand tanlash barcha tegishli ekran doirasini almashtiradi |
| O‘quvchi | Bosh sahifa; Jadvalim; Baholarim; Davomatim; 2-bosqichda Vazifalarim/materiallar, Intizom va ruxsatli Aloqa; 3-bosqichda yoqilsa Yutuqlarim. Moliya/ota-ona kartalari yo‘q |

- O‘qituvchi sinf rahbari bo‘lsa o‘z sinfi nazorat sahifalari qo‘shiladi; bu ikkinchi rol emas, muddatli biriktirish vakolati.
- Ota-ona moliyaviy kirish huquqiga ega bo‘lmasa To‘lovlar bandi ham yashiriladi.
- Maosh va kassaga ruxsatli yordamchi uchun standartda faqat ko‘rish amallari; direktor boshqa tegishli vakolatni berishi alohida siyosatga bo‘ysunadi.
- Bola/vasiy bog‘lanishi yoki o‘qituvchi biriktirilishi bekor bo‘lsa, eski ochiq sahifa va oldingi havola yangi huquq bilan qayta tekshiriladi.
- Barcha yordamchilarning lavozimi farqli bo‘lsa ham boshlang‘ich menyusi bir xil.
- “Maktab sozlamalari” bilan “Mening profilim” bir xil sahifa emas; shaxsiy til/parol barcha rollarga ochiq.

### 27.5. Navigatsiyaning umumiy xulqi

- Bitta markaziy menyu katalogi: barqaror menuId, tarjima kaliti, route, tartib, modul/bosqich, ko‘rish permissioni va doira.
- Menyu faqat foydalanuvchi haqiqatda ochishi mumkin bo‘lgan kamida bitta faol ichki sahifa bo‘lsa ko‘rsatiladi.
- Permission tekshiruvi action-level: bo‘limni ko‘rish create/edit/approve/export huquqini avtomatik bermaydi.
- Direktor yordamchi permissionini o‘zgartirganda faol sessiyalarda menyu yangilanadi; API joriy huquqni darhol tekshiradi.
- To‘g‘ridan-to‘g‘ri URL, saqlangan bookmark va eski bildirishnoma menyu cheklovini chetlab o‘tmaydi.
- Faol band, ochiq guruh, breadcrumb va sahifa nomi bir-biriga mos; qaytish filtri/sahifasi saqlanadi.
- UZ/RU/ENda nomlar tarjima qilinadi; menuId/route til almashganda tasodifan o‘zgarmaydi.
- Sidebar/header va telefon menyusi bir permission katalogidan; telefon orqali qo‘shimcha huquq ochilmaydi.
- Barcha rollarning yuqori panelida yagona maktab nomi/logosi, bildirishnoma, til tanlash va shaxsiy avatar mavjud.
- Avatar: Mening profilim, parol/xavfsizlik, sessiyalar, chiqish. “Chiqish” server sessiyasini ham bekor qiladi.
- O‘qilmagan son va bajarilmagan ish badge’lari faqat ko‘rish doirasidagi obyektlarni sanaydi.
- Saqlanmagan forma bilan boshqa bandga o‘tganda ma’lumotni yo‘qotishdan oldin ogohlantiriladi.
- Tezkor qidiruv/shortcut ham ruxsatli sahifa va obyektlar bilan cheklanadi.
- Ikonkalar, sidebar kengligi, ranglar, mobile ochilish va boshqa vizual detallar dizayn bosqichida kelishiladi.


## 28. Til, foydalanish qulayligi va dizayn jarayoni

### 28.1. Lokalizatsiya

- Barcha interfeys, validatsiya, xato, status, tasdiq va tizim shablonlari UZ/RU/EN.
- UZ — lotin; foydalanuvchi til tanlovi saqlanadi.
- UZ matnidagi apostrof variantlari qidiruv uchun normallashtiriladi; asl ism yozuvi saqlanadi.
- F.I.Sh. avtomatik tarjima/transliteratsiya qilinmaydi.
- Fan/mezon kabi ma’lumotnoma nomida UZ majburiy, RU/EN ixtiyoriy; tarjima yo‘q bo‘lsa UZ.
- Erkin izoh, chat, dars mavzusi va e’lon uch tilda kiritishga majbur qilinmaydi; muallif tilida saqlanadi.
- Yangi interfeys tili tarjima katalogi orqali qo‘shiladi; yangi yo‘nalish/format zarur bo‘lsa texnik moslashuv alohida talab qilinishi mumkin.
- Sana/raqam formatlari tilga mos; UZS va maktab vaqt zonasi o‘zgarmaydi.
- PDF eksportda o‘zbek apostrofi va kirill belgilarini qo‘llovchi shrift bo‘ladi.

### 28.2. Qulaylik

- 360 px telefon ekranidan katta monitorlargacha ishlash.
- Klaviatura bilan ishlash, ko‘rinadigan fokus, formalar uchun label, rangdan tashqari status belgisi.
- Asosiy jarayonlar WCAG 2.2 AAga mos kontrast va foydalanish imkoniyati bilan loyihalanadi.
- Tugmalar telefonda qulay bosiladi; jurnal uchun ixcham/scroll ko‘rinish tanlanadi.
- Katta ro‘yxat/jurnal uchun eksport yoki filtrlash bor; telefon foydalanuvchisi barcha ustunlarni bir vaqtning o‘zida ko‘rishga majbur emas.
- Moliya va o‘quv ma’lumotlari foydalanuvchi roliga mos tartibda ko‘rsatiladi.

### 28.3. TZdan keyingi dizayn kelishuvi

1. Brend, vizual yo‘nalish va o‘xshash mahsulotlardan namunalar.
2. Axborot tuzilmasi va rollar bo‘yicha foydalanuvchi yo‘llari.
3. Wireframe: kirish, bosh sahifa, karta, jadval, jurnal, to‘lov, ota-ona kabineti.
4. Rang/shrift, komponentlar, holatlar va responsive qoidalar.
5. Asosiy desktop va telefon prototiplari.
6. Dizaynni buyurtmachi bilan tasdiqlash va keyin amalga oshirish.
- Dizayn talabni kamaytirishi yoki permissionni o‘zgartirishi kerak bo‘lsa TZga alohida o‘zgarish kiritiladi.
- Hozirgi hujjat biror tayyor dizaynni tasdiqlamaydi.

## 29. Texnik arxitektura va integratsiya talablari

### 29.1. Tavsiya etiladigan tuzilma

- Dastlab modullarga ajratilgan monolit backend; mikroservislar majburiy emas.
- Relatsion baza uchun PostgreSQL tavsiya etiladi: a’zolik intervali, tranzaksiya va moliyaviy yaxlitlik uchun.
- Frontend/backend uchun TypeScript, React/Next.js va NestJS/Fastify variantlari ko‘rib chiqilishi mumkin.
- Prisma tanlansa, ORM bilan ifodalanmagan cheklovlar versiyalangan SQL migratsiya bilan saqlanadi.
- Fayl uchun private object storage, bildirishnoma/import/eksport uchun fon vazifalari.
- Aniq stack va versiyalar tasdiqdan keyin texnik qarorda qayd etiladi; bu hujjatdagi variantlar buyurtmachining tanlovi deb hisoblanmaydi.
- Queue/cache uchun Redis yoki boshqa yechim real ehtiyoj asosida; brokerning mavjudligi o‘zi readinessni isbotlamaydi.

### 29.2. API va operatsion talablar

- Versiyalangan API, server validatsiyasi, yagona xato kodi va correlation ID.
- API hujjati va muhim workflow shartnomalari.
- IDga taxminiy kirishdan himoya, sahifalash, filtrlash va limitlar.
- Moliyaviy va boshqa muhim yaratish amallarida idempotency kaliti.
- Jonli ko‘rsatkichlar uchun push yoki davriy yangilash mumkin; tanlangan usuldan qat’i nazar committed o‘zgarish odatda 10 soniya ichida ko‘rinishi — taklif.
- UI orqali bajarib bo‘lmaydigan ruxsatsiz amal API orqali ham rad etiladi.
- Fon vazifalarida retry/backoff, dead-letter yoki xato navbati, mas’ulga xabar.
- Hisob/bildirishnoma/import ishini qayta ishga tushirish takroriy yozuvlarni yaratmaydi.
- Health/readiness va monitoring endpointlari maxfiy ma’lumot bermaydi.
- Ichki infratuzilma va texnik loglarda ham bolalar ma’lumoti minimal saqlanadi.

### 29.3. Integratsiyalar

| Integratsiya | Boshlang‘ich holat | Shart |
|---|---|---|
| Excel/PDF | MVPda | Import/eksport validatsiyasi va permission |
| SMS | Hozir ulanmaydi | Provayder, xarajat, credential va siyosat tasdig‘i |
| Click/Payme/Uzum | 2-bosqichda shartli | Merchant shartnoma va sandbox/production tekshiruvi |
| Telegram | 3-bosqichda shartli | Bot va xavfsiz akkaunt ulash |
| E-imzo/fiskal chek | Alohida scope | Yuridik/texnik talab va provayder |
| Davlat/buxgalteriya tizimlari | 4-bosqich yoki alohida | Rasmiy API, kirish va ma’lumot kelishuvi |

## 30. Xavfsizlik va shaxsiy ma’lumotlar

- HTTPS majburiy, transport tekshiruvi o‘chirilmaydi.
- SQL injection, XSS, CSRF va fayl yo‘li hujumlaridan himoya.
- Barcha inputlar tekshiriladi; boy matn HTMLi tozalanadi.
- Parol/kalitlar manba kod, frontend bundle, chat yoki umumiy logga kiritilmaydi.
- Hosting credentiallari serverning himoyalangan konfiguratsiyasida saqlanadi.
- Production va test ma’lumotlari ajratiladi; demo ma’lumotlar sun’iy.
- Voyaga yetmaganlar ma’lumoti, hujjatlari va zarur tibbiy ma’lumoti uchun minimal kirish.
- Ruxsatli fayl havolasi taxmin qilinadigan public manzil bo‘lmaydi.
- TOTP siri va kerakli maxfiy maydonlar server kalitlari bilan himoyalanadi; kalitlar backupdan alohida boshqariladi.
- IP/qurilma ma’lumotining saqlash maqsadi va muddati maxfiylik siyosatida.
- Ma’lumot yig‘ish uchun qonuniy asos, vasiylik vakolati, saqlash joyi va muddati yuridik mutaxassis bilan tekshiriladi.
- O‘zbekiston shaxsiy ma’lumotlar qonunchiligi bo‘yicha talablar tekshirilmaguncha “to‘liq muvofiq” deb da’vo qilinmaydi.
- Ma’lumot tuzatish, eksport va qonuniy o‘chirish/anonimlashtirish mas’ul shaxs orqali boshqariladi.
- Xavfsizlik hodisasi uchun kirishni to‘xtatish, credentialni almashtirish, ta’sirni aniqlash va xabar berish tartibi bo‘ladi.
- Diagnostika uchun productiondagi haqiqiy bolaning barcha ma’lumotini umumiy test muhitiga ko‘chirish odatiy jarayon emas.
- Zarur bo‘lsa texnik xizmatning maxsus vaqtinchalik kirishi oldindan tasdiqlangan, cheklangan va qayd etilgan bo‘ladi; direktorning umumiy akkaunti berilmaydi.

## 31. Tezlik, ishonchlilik va xizmat ko‘rsatish mezonlari

Quyidagi miqdoriy mezonlar — boshlang‘ich taklif; hosting va test metodikasi bilan tasdiqlanadi.

### 31.1. Hisobiy hajm

- 500 faol o‘quvchi, 1 000gacha vasiy profili, 100gacha xodim profili.
- 300gacha bir vaqtda tizimdan foydalanuvchi; bu 300 parallel HTTP so‘rov degani emas.
- Sinov ma’lumotlari kamida 3 o‘quv yili, 500 o‘quvchi va haqiqiy workflowga o‘xshash dars/davomat/baho tarixini o‘z ichiga oladi.
- Fayl hajmi/kutilgan yillik o‘sish hosting tanlashda alohida hisoblanadi.

### 31.2. Tezlik

- Normal sharoitda asosiy ekranning foydali mazmuni p95 ≤ 3 soniya.
- Asosiy ro‘yxat/o‘qish APIlari p95 ≤ 1 soniya, saqlash APIlari p95 ≤ 2 soniya; tarmoq va tashqi provayder vaqti alohida.
- Katta import/eksport UI so‘rovini uzoq ushlab turmaydi; fon ish progressi va natijasi ko‘rinadi.
- Load test: 300 faol virtual foydalanuvchi, jami taxminan 20 so‘rov/soniya, 15 daqiqa.
- Aralash yuk tarkibi: 80% o‘qish, 15% oddiy yozish, 5% hisobot; test dataset va marshrutlar hisobotda qayd etiladi.
- Kutilmagan 5xx xatolari < 1%; ma’lumot yo‘qolishi/takroriy moliya yozuvi 0.
- Laptop/telefon tarmog‘i va test server resurslari ko‘rsatilmagan o‘lchov qabul dalili emas.

### 31.3. Uzluksizlik va backup

- Ish vaqti boshlang‘ich taklif: dushanba–shanba 07:00–20:00, Asia/Tashkent; maktab tasdiqlaydi.
- Ish vaqtidagi oylik mavjudlik kamida 99,5%.
- Hisob: kuzatiladigan ish vaqti ichidagi haqiqiy xizmat vaqti / kuzatiladigan ish vaqti. Ish vaqtidagi rejali uzilish ham hisobga kiradi.
- DB va kerakli fayllar kunlik backup; maxfiy nusxalar shifrlangan.
- RPO ≤ 24 soat, RTO ≤ 4 soat — taklif.
- Dastlabki retention: 30 kunlik kunlik nusxa va 12 oylik oylik nusxa; yuridik siyosatga mos qayta ko‘riladi.
- RPOni kamaytirish uchun PITR/transaction log saqlash xarajat va ehtiyoj bilan alohida belgilanadi.
- Backup productiondan mustaqil himoyalangan joyda; faqat shu diskdagi nusxa yetarli emas.
- Kamida har chorak tiklash mashqi; DB va fayl bog‘lanishi tekshiriladi.
- Monitoring: xato foizi, p95, disk, DB, backup muvaffaqiyati, navbatdagi xatolar, moliya reconciliation.
- Hosting joyi, xizmat ko‘rsatuvchi va hodisaga javob mas’uli ishga tushirishdan oldin belgilanadi.

### 31.4. Moslik

- Chrome, Safari, Edge va Firefoxning oxirgi 2 barqaror versiyasi.
- iOS Safari va Android Chrome.
- 360 px telefon ko‘rinishi hamda desktop asosiy ssenariylari.
- PWA 3-bosqichda; o‘rnatish imkoniyati oflayn moliya/jurnal mavjudligini anglatmaydi.

## 32. Ishlab chiqish bosqichlari va chegaralar

### 32.1. TZ va dizaynni tasdiqlash — ishlab chiqishdan oldin

- Ushbu hujjat va 35-bo‘limdagi qarorlar ko‘rib chiqiladi.
- Funksional scope va rollar tasdiqlanadi.
- Dizayn prototipi alohida tayyorlanib tasdiqlanadi.
- Stack, server, model, migratsiya, API va vazifa ro‘yxati kelishiladi.

### 32.2. 1-bosqich — kundalik ishlaydigan MVP

**Kiradi:**
- UZ/RU/EN, login/parol, sessiya va akkaunt boshqaruvi; direktor sozlaydigan yagona maktab brendi va permissionga mos navigatsiya.
- Direktor va buxgalter uchun majburiy TOTP, zaxira kod va tiklash tartibi.
- Direktor/yagona standartdagi yordamchi admin/o‘qituvchi/buxgalter/ota-ona/o‘quvchi; direktor yordamchilarning individual vakolatini kamaytirishi/tiklashi.
- O‘quvchi, vasiy va xodim kartasi; Excel import.
- O‘quv yili/chorak/sinf/fan/xona/kalendar.
- Ichki va turli bosqichlarni birlashtiruvchi daraja guruhlari, a’zolik tarixi, sinf-fan rejimi va sinxron fan vaqt bloklari.
- Qo‘lda jadval, to‘qnashuv tekshiruvi, e’lon, o‘rinbosar va istisnolar.
- Davomat, 100 ballik jurnal, tasdiqlanadigan formula orqali avtomatik chorak/yillik baho, kunlik 20:00 yopilish, ruxsatli qayta ochish va chorak yopish.
- Asosiy tarif/individual chegirma/shartnoma rekvizitlari.
- Oylik hisoblarni ommaviy qo‘lda yaratish, qo‘lda to‘lov, taqsimlash, avans, qarz, kvitansiya.
- Tasdiqli storno/refundni qo‘lda qayd qilish.
- Tizim ichidagi asosiy bildirishnoma, audit, bazaviy hisobot/eksport.
- Ota-ona/o‘quvchi ko‘rish kabinetlari.
- Backup/restore, xavfsizlik, pilot va asosiy monitoring.

**Kirmaydi:** SMS, onlayn acquiring, chat/e’lonlarning to‘liq moduli, uy vazifa topshirish, intizom ballari, qabul voronkasi, XP, maosh/kassa yopish, PWA, avtomatik jadval generatori.

### 32.3. 2-bosqich — jarayonlarni kengaytirish

- Uy vazifasi/material, intizom mezoni va ballari.
- Qabul voronkasi, murojaatlar, yig‘ilish javobi.
- Xabar/e’lon va tizim ichidagi avtomatik qarzdorlik eslatmalari.
- Oylik hisoblarning avtomatik yaratilishi.
- Bitta onlayn to‘lov provayderi, agar alohida tasdiq va ulash shartlari bajarilsa.
- SMS ushbu bosqichning majburiy qismi emas.

### 32.4. 3-bosqich

- Maosh, kassa/xarajat, kengaytirilgan hisobot.
- Telegram bot, agar tasdiqlansa.
- XP/yutuq va PWA, agar maktabga zarur bo‘lsa.

### 32.5. 4-bosqich — qayta baholanadigan kengayish

- Filial/ko‘p maktabli xizmat, rasmiy tashqi integratsiya, chuqur analitika.
- Bu funksiyalarni faqat hozirgi DBga qo‘shimcha jadval qo‘shish bilan tayyor bo‘ladi deb hisoblash mumkin emas.
- Tenant izolatsiyasi, hosting, billing, rol va litsenziya modeli uchun alohida TZ.

### 32.6. Pilot

- MVP uchun bitta maktabdagi cheklangan sinf/guruh bilan boshlanadi, keyin qamrov kengayadi.
- Yakuniy operatsion qabul uchun bir choraklik pilot tavsiya qilinadi.
- Keyingi bosqichlar ham avtomatik yana bir chorak kutishni talab qilmaydi; ularning pilot muddati scopega qarab kelishiladi.
- Pilotda qo‘llab-quvvatlash, xato qayd qilish, mas’ullar va boshlang‘ich ma’lumotlarni tuzatish tartibi bo‘ladi.
- Real moliya hisobini parallel yuritish/solishtirish davri maktab buxgalteri bilan belgilanadi.

## 33. Qabul mezonlari va tekshiruv ssenariylari

Har bir ssenariy tegishli bosqichda haqiqiy test hisoblari bilan bajariladi. Jadval testlar bajarilgani haqidagi hisobot emas.

| ID | Bosqich | Ssenariy | Kutiladigan natija |
|---|---|---|---|
| AC-01 | 1 | To‘g‘ri/xato login, ko‘p xato urinish | To‘g‘ri sessiya, yagona xato javobi, tezlik cheklovi |
| AC-02 | 1 | Vaqtinchalik parol, bloklash, parol reset | Majburiy almashtirish; bloklangan/eskirgan sessiya ishlamaydi |
| AC-03 | 1 | TOTP ulash, noto‘g‘ri/takror kod, zaxira kod | To‘g‘ri himoya; bir martalik kod qayta ishlamaydi |
| AC-04 | 1 | Yordamchi admin admin tayinlash/auditni API orqali ochadi | Server rad etadi; huquq oshmaydi |
| AC-05 | 1 | Direktorni oddiy delete/block/role change | Taqiq; faqat nazoratli egalik topshirish |
| AC-06 | 1 | Akkauntsiz o‘quvchi/vasiy importi | Karta yaratiladi, avtomatik umumiy parol berilmaydi |
| AC-07 | 1 | Ota-ona boshqa bola ID/fayl/eksportiga kiradi | Ma’lumot berilmaydi; qonuniy farzand ochiladi |
| AC-08 | 1 | Bitta ota-onaning ikki farzandi | Akademik va moliyaviy doiralar to‘g‘ri almashadi |
| AC-09 | 1 | Bir o‘quvchiga bir vaqtda ikki sinf | UI va parallel APIda rad etiladi |
| AC-10 | 1 | Bir sxemada ikki guruh / begona sinf a’zosi | Yaxlitlik cheklovi rad etadi |
| AC-11 | 1 | 7-A guruhda, 7-B butun sinfda shu fanni o‘qiydi | Har bir bola faqat tegishli asosiy darsni ko‘radi |
| AC-12 | 1 | Sinf/guruhni sana bilan almashtirish | Eski dars/baho/davomat saqlanadi; kelgusi ro‘yxat yangilanadi |
| AC-13 | 1 | Xona/o‘qituvchi/o‘quvchi vaqt to‘qnashuvi | Barcha uch tur tekshiriladi; haqiqiy parallel guruhga ruxsat |
| AC-14 | 1 | Dam olish, ko‘chirilgan dars, o‘rinbosar | Kalendar/jadval mos; huquq haqiqiy darsga tegishli |
| AC-15 | 1 | Jadvaldan dars yaratishni qayta bajarish | Takroriy dars hosil bo‘lmaydi |
| AC-16 | 1 | Davomat belgilanmagan/sababli/kechikkan | Statuslar alohida; foiz/qamrov to‘g‘ri |
| AC-17 | 1 | O‘qituvchi begona darsga, 20:00dan keyin yoki oldingi kunga yozadi | Rad; faqat direktor/vakolatli yordamchi yoki faol grant bilan tuzatish |
| AC-18 | 1 | Baho −1, 0, 100, 101 va bahosiz yozuv | Faqat 0–100 qabul; bahosiz 0ga aylanmaydi |
| AC-19 | 1 | Baho tuzatish/bekor qilish, kech yozuv | Eski qiymat va sabab saqlanadi; o‘rtacha mos |
| AC-20 | 1 | Formula bo‘yicha chorak/yillik baho va yopilgan jurnal | Formula/manbalar tekshiriladi; yakuniy son qo‘lda almashtirilmaydi; yopiq davr himoyalangan |
| AC-21 | 1 | Ikki xodim bir bahoni parallel o‘zgartiradi | Eskirgan versiya yashirin overwrite qilmaydi |
| AC-22 | 1 | Tarif/chegirma o‘zgartirish | Rahbariyat tasdig‘i; eski chiqarilgan hisob o‘zgarmaydi |
| AC-23 | 1 | Oylik hisobni takror yaratish | Takroriy hisob yo‘q; qoralama qarzga kirmaydi |
| AC-24 | 1 | Qisman to‘lov, bir nechta hisob va avans | Taqsimlash va qolgan qarz/avans aniq |
| AC-25 | 1 | Ikki farzand, bir to‘lovchi | Taqsimlashdan tashqari pul bolalararo o‘tmaydi |
| AC-26 | 1 | To‘lov tugmasi ikki marta / tarmoq retry | Bitta to‘lov va izchil kvitansiya |
| AC-27 | 1 | Storno/refund tasdiqsiz yoki ortiqcha summa | Rad; tasdiqlangan to‘g‘ri operatsiya tarixli bajariladi |
| AC-28 | 1 | Parallel taqsimlash/refund | Mavjud puldan ortiq operatsiya bo‘lmaydi |
| AC-29 | 1 | To‘lov muddati, bekor hisob, boshlang‘ich qoldiq | Qarz va yoshi to‘g‘ri; soxta payment yaratilmaydi |
| AC-30 | 1 | Audit UPDATE/DELETEni ilova DB akkauntida urinish | Rad; xesh tekshiruvi noqonuniy farqni aniqlaydi |
| AC-31 | 1 | UZ/RU/EN, kirill/PDF, apostrof qidiruvi | Barcha tizim matnlari va eksport tushunarli ishlaydi |
| AC-32 | 1 | Xatoli/takror import, moliya importi | Satrlarga xato; nazoratli qayta bajarish; tasdiq doirasi |
| AC-33 | 1 | Noto‘g‘ri fayl/kattalik/karantindagi fayl | Yuklash yoki olish cheklanadi; aniq holat |
| AC-34 | 1 | Bildirishnoma xatosi va qayta urinish | Asosiy yozuv saqlanadi; dublikat xabar/operatsiya yo‘q |
| AC-35 | 1 | Backupdan alohida muhitga tiklash | DB/fayl/bog‘lanish/permission va qoldiq tekshiriladi |
| AC-36 | 1 | Yuk testi va brauzer/telefon ssenariylari | 31-bo‘lim metodikasi bo‘yicha natija va resurslar qayd etiladi |
| AC-37 | 2 | Vazifa topshirish, kechikish, qayta topshirish | Urinishlar saqlanadi; baho jurnalga bir marta bog‘lanadi |
| AC-38 | 2 | Mezon o‘zgarishi, ball bekor qilish | Eski ball o‘zgarmaydi; faol yig‘indi yangilanadi |
| AC-39 | 2 | Arizani ikki marta qabul qilish | Bitta bog‘langan qabul; voronka tarixi saqlanadi |
| AC-40 | 2 | Ruxsatsiz chat/murojaat/farqiy vasiy kirishi | Doira cheklovi bajariladi; qaror izohi ko‘rinadi |
| AC-41 | 2 | Qarzdorlik xabari oldidan qarz to‘lanadi | To‘langan hisobga eslatma yuborilmaydi |
| AC-42 | 2, shartli | Soxta/takror/kech provayder callback | Tekshiruvdan o‘tmagan pul hisobga olinmaydi; dublikat yo‘q |
| AC-43 | 3 | O‘rinbosar va bekor darsning maoshi | Tasdiqlangan haqiqiy ish siyosati asosida hisob |
| AC-44 | 3 | Kassa yopish/ichki o‘tkazma/storno | Qoldiq to‘g‘ri; tushum ikki marta hisoblanmaydi |
| AC-45 | 3, shartli | Telegram ulash/uzish, bekor vasiylik | Begona akkaunt ulanmaydi; kirish o‘zgarganda xabar to‘xtaydi |
| AC-46 | 3, shartli | Takroriy XP hodisasi/bekor hodisa | XP dublikat bo‘lmaydi; qaytarish qaydi bor |
| AC-47 | 1 | 7-A/8-A/9-A o‘quvchilarini bir ingliz tili guruhiga qo‘shish | Sinflari saqlanadi; guruh uchun bitta dars; har bola uchun bitta davomat/baho |
| AC-48 | 1 | Aralash bosqichlar fan bloki va vaqt mos kelmasligi | E’lon qilish tekshiruvi xatoni ko‘rsatadi; bolaga ikki asosiy dars yaratilmaydi |
| AC-49 | 1 | 19:59:59 / 20:00:00, ochiq forma, browser soati o‘zgargan | Server chegara asosida rad/qabul; eski formadan yozish taqiqni chetlab o‘tmaydi |
| AC-50 | 1 | Ertasi kun joriy dars va oldingi sana | Faqat joriy dars odatdagi tartibda ochiq; oldingi sana o‘zicha ochilmaydi |
| AC-51 | 1 | Direktor/yordamchi grant ochadi, tugaydi, bekor qilinadi | Faqat nishon o‘qituvchi/dars/amal ochiq; expired/revoked ruxsat rad |
| AC-52 | 1 | Yordamchidan qayta ochish permissioni olib tashlanadi | Menyu/tugma yo‘qoladi; eski sahifa/API grant yaratolmaydi |
| AC-53 | 1 | Tasdiqlangan teng o‘rtacha siyosatida kunlik 80/90, nazorat 70 | Chorak 80; kategoriyalar o‘rtachasini o‘rtachalash bilan 77,5 olinmaydi |
| AC-54 | 1 | Choraklar 80/90/70/100; missing/bekor baho | Teng chorak siyosatida yil 85; missing 0 emas, belgilangan yetarlilik holati ko‘rinadi |
| AC-55 | 1 | Direktor nomni ELITA akademik maktabiga, rang/logo/shiorni o‘zgartiradi | Barcha rol va login joriy brendni oladi; bir browser bilan cheklanmaydi |
| AC-56 | 1 | Yordamchi brendni API orqali o‘zgartiradi; kontrastsiz rang/xavfli logo | Ruxsatsiz tahrir rad; rang/fayl xavfsizligi ishlaydi; oldingi PDF qayta yozilmaydi |
| AC-57 | 1 | Standart to‘lov kuni 5; bepul va individual chegirmali holat | 5-sana oxirgi kun, 6-sana kechikish; 0 hisobga eslatma yo‘q; istisno auditli |
| AC-58 | 1 | Rollar menyusi, modullar bosqichi, permission o‘zgarishi, to‘g‘ridan URL | Faqat faol/ruxsatli bandlar; direktorga MVPda 13 band; yashirish va API doirasi mos |

### 33.1. Umumiy qabul

- Tegishli bosqichning majburiy ssenariylari bajarilgan va natijasi hujjatlashtirilgan.
- Ruxsatsiz bola ma’lumoti, noto‘g‘ri moliya, ma’lumot yo‘qolishi yoki kirish himoyasi bo‘yicha ochiq jiddiy xato qolmagan.
- Qabul qilingan kichik xatolar va cheklovlar yozma ro‘yxatda.
- Yangi deploymentdan keyingi smoke-test kirish, rol, dars/jurnal, to‘lov va qoldiqni tekshiradi.
- Testlarda passed/failed/skipped/unrun ajratiladi; 0 test muvaffaqiyat dalili emas.
- Faqat xizmat porti ochilgani yoki build o‘tgani funksional qabul uchun yetarli emas.
- Real foydalanuvchiga o‘tish mas’ullar, backup va boshlang‘ich ma’lumot tasdig‘idan keyin.
- Buyurtmachi qabul bayonnomasi yoki yozma tasdiq beradi.

## 34. Topshiriladigan materiallar va joriy etish

### 34.1. Har bosqich yakunida

- Manba kod va repositorydagi versiya.
- O‘rnatish, yangilash, rollback va start ko‘rsatmalari.
- Versiyalangan DB sxema/migratsiyalar, konseptual va to‘liq ERD.
- API hujjati, role/permission jadvali.
- Administrator, o‘qituvchi, buxgalter va ota-ona uchun qisqa yo‘riqnoma.
- Test hisobotlari va ma’lum cheklovlar.
- Xizmat parametrlariga mos environment variable nomlari; maxfiy qiymatlar hujjatda bo‘lmaydi.
- Backup/restore va favqulodda tiklash qo‘llanmasi.
- Ishlatilgan litsenziyalar va tashqi provayderlar ro‘yxati.
- Sun’iy demo ma’lumot va test akkauntlarini alohida yaratish tartibi.

### 34.2. Ishga tushirish tartibi

1. Hosting hududi, texnik xizmat mas’uli va maxfiylik siyosatini tasdiqlash.
2. Production/test muhitlarni ajratish, domen/HTTPS, backup va monitoring.
3. Direktor akkaunti va xavfsiz credential topshirish.
4. O‘quv yili, sinf/fan, xodim, o‘quvchi va vasiy importi.
5. Sinf/guruh a’zoligi va jadvalni tekshirish.
6. Tarif, chegirma, shartnoma va boshlang‘ich qarz/avansni direktor/buxgalter bilan solishtirish.
7. Akkauntlarni chiqarish, xodimlar va ota-onalar yo‘riqnomasi.
8. Cheklangan pilot va qabul ssenariylari.
9. Bosqichma-bosqich butun maktabga yoyish.
10. Pilot natijasi, xatolar va qabul.
- Yangilashdan oldin backup, migratsiya tekshiruvi va rollback rejasi.
- Rollback yangi moliyaviy operatsiyalarni yo‘qotmasligi kerak; schema/data rollback feasibility oldindan baholanadi.
- Real pul provayderlari demo/test rejimiga chalkash ulanmaydi.

### 34.3. Mas’uliyatlar

| Tomon | Mas’uliyat |
|---|---|
| Buyurtmachi/direktor | Biznes qoidasi, tarif/chegirma, vakolat, qabul va maktab ma’lumotlari |
| Maktab mas’ullari | Boshlang‘ich ma’lumot to‘g‘riligi, sinf/guruh/jadval, foydalanuvchini tasdiqlash |
| Buxgalter | Boshlang‘ich qoldiq, bank/kassa solishtirish, moliyaviy amallar |
| Ishlab chiquvchi | Tasdiqlangan funksiyalar, xavfsiz implementatsiya, test va texnik hujjat |
| Texnik xizmat ko‘rsatuvchi | Hosting, monitoring, backup, yangilash va hodisaga javob |
| Yuridik maslahatchi | Saqlash joyi, shaxsiy ma’lumot, shartnoma/fiskal/mehnat talablarini aniqlash |

Tashqi xizmat xarajatlari va muntazam texnik xizmat shartlari ushbu TZdan alohida kelishiladi.

## 35. Kelishilgan qarorlar va ochiq tafsilotlar

K-bandlar va quyida “kelishilgan” deb belgilangan qarorlar 2026-10-08 javoblariga mos. “Ochiq” yoki “taklif” deb yozilgan tafsilotlar avtomatik tasdiqlangan hisoblanmaydi. Quyidagi savollar hujjatning qolgan qismini bekor qilmaydi.

| ID | Qaror | Ushbu qoralamadagi taklif |
|---|---|---|
| D-01 | Yordamchi adminlar vakolati — kelishilgan | Barcha yordamchilar boshlang‘ichda teng; direktor individual kamaytiradi/tiklaydi |
| D-02 | Rahbariyatning moliyaviy yakuniy tasdig‘i | Direktor; buxgalter taklif tayyorlaydi |
| D-03 | TOTP — kelishilgan | Direktor/buxgalter uchun MVPdan majburiy; yordamchi adminlarga tavsiya saqlanadi |
| D-04 | Bahoning aniqligi | 0–100 butun son; 0 bahosiz holatdan farqli |
| D-05 | Chorak/yillik baho — kelishilgan | MVPdan avtomatik formula; direktor/vakolatli yordamchi jurnalni yopadi/qayta ochadi |
| D-06 | Formula tafsiloti — dastlabki taklif berilgan | Chorak: barcha kunlik/nazorat baholari o‘rtachasi; yil: choraklar o‘rtachasi. Yaxlitlash/minimal son/qayta topshirish va yakuniy tasdiq keyin |
| D-07 | Davomat/baho oynasi — kelishilgan | Dars sanasining 20:00igacha; keyin direktor/yordamchi, qayta ochish doirasi va tugash vaqti bilan |
| D-08 | Bir nechta chegirma | MVPda bir xizmatga bitta faol individual chegirma |
| D-09 | Umumiy to‘lov muddati — asosiy qoida kelishilgan | Odatda har oyning 5-sanasi; rahbariyat sozlaydi. Bepul/chegirmali istisno va qolgan summaning individual muddati rahbariyat qarorida |
| D-10 | Oy o‘rtasi va kelmaslik hisobi — kelishilgan | Rahbariyat har bir istisno summasini alohida tasdiqlaydi; avtomatik prorata yo‘q |
| D-11 | Summani yaxlitlash | Hisob qatori 0,01 UZSgacha; butun so‘m kerak bo‘lsa o‘zgartiriladi |
| D-12 | Storno/refund | Ikkalasi direktor tasdig‘i bilan, buxgalter bajaradi |
| D-13 | Qarzdor bolaning akademik kabineti | Qarz sababli avtomatik yopilmaydi |
| D-14 | Turli bosqichlar bir guruhda — kelishilgan | 7–8–9 kabi sinflar bilim darajasiga mos guruhlarda bir vaqtdagi asosiy fan darsini o‘qiydi |
| D-15 | O‘quvchi akkaunti | Qaysi sinflardan berilishi maktab tomonidan belgilanadi |
| D-16 | Intizom ballari | Faqat mezondan, joriy yil jami; pul/bahoga avtomatik ta’sir yo‘q |
| D-17 | Faollik/reyting | 3-bosqichda zarur bo‘lsa; ommaviy reyting dastlab o‘chiq |
| D-18 | To‘lov provayderi/Telegram/SMS | MVPda yo‘q; keyingi ulash qarori alohida |
| D-19 | O‘quv yilidagi ta’til oylarining to‘lovi | Tasdiqlanmagan; shartnoma va billing siyosatida aniq ko‘rsatiladi |
| D-20 | Ma’lumotnoma va PDF shablonlari | Maktab rekvizit/shablon beradi; yuridik imzo talabi alohida |
| D-21 | Hosting va xizmat mas’uli | Saqlash joyi qonunchilik bilan tekshirilgach tanlanadi |
| D-22 | Ish vaqti/SLA/backup | 31-bo‘limdagi taklif; maktab va hosting mas’uli tasdiqlaydi |
| D-23 | Fayl/import va sessiya limitlari | 5/24/27-bo‘limdagi takliflar |
| D-24 | Shaxsiy ma’lumot/audit saqlash muddati | Yuridik siyosat bilan belgilanadi |
| D-25 | MVP hajmi va pilot | 32.2dagi scope, bir chorak pilot tavsiyasi |
| D-26 | Vizual dizayn | Yorug‘ va sodda uslub tanlangan; ekran prototiplari keyingi kelishuv. Direktor nom/shior/logotip/rangni sozlaydi |
| D-27 | Texnologik stack | 29-bo‘lim tavsiya; texnik qaror hali yakuniy emas |
| D-28 | Bir rol cheklovining amaliy oqibati | O‘qituvchi akkauntida ota-ona kabineti yo‘q; qo‘shimcha rol qo‘shilmaydi |
| D-29 | Maktab brendi — kelishilgan | Direktor nom/shior/logotip/rangni sozlaydi; barcha rollarda bir xil, boshqa rollar tahrirlamaydi |
| D-30 | Umumiy navigatsiya — tasdiqlangan | 27.3–27.5dagi 18 bandli katalog va MVPdagi 13 band buyurtmachiga ma’qul; boshqa rollarda permissionga qarab kamayadi |
| D-31 | Qayta ochish muddati — tafsilot taklifi | Dars/sana/o‘qituvchi/amal va expiresAt bilan grant; odatiy/maximal davomiylik alohida kelishiladi |

### 35.1. Dastlabki TZ talablarining qamrovi

| Dastlabki talab | Ushbu hujjatdagi bo‘lim |
|---|---|
| A1, A15 — akkaunt va yordamchi admin | 4–5, 25.4 |
| A2–A5 — tuzilma, kartalar, jadval | 6–10 |
| A6 — qabul | 15 |
| A7–A9 — nazorat, aloqa, hisobot | 20, 23 |
| A10, A16 — audit | 25 |
| A11 — backup/eksport | 23.4, 31.3, 34 |
| A12–A14 — sinf/guruh rejimlari | 8–10 |
| A17–A19 — intizom | 14 |
| T1–T3, T5, T7, T9 — o‘qituvchi o‘quv jarayoni | 7–12, 23 |
| T4 — vazifalar | 13 |
| T6 — aloqa | 20 |
| T8 — ish soati/maosh | 19 |
| T10 — intizom | 14 |
| P1–P7 — ota-ona | 7.2, 17–18, 20–21 |
| S1–S6 — o‘quvchi | 12–13, 20, 22 |
| B1–B4, B8–B9 — moliya | 16–18 |
| B5–B7 — maosh/kassa/hisobot | 19, 23 |
| Umumiy xavfsizlik, til, fayl va sifat | 24–31, 33–34 |

### 35.2. Tasdiqlash qaydi

- Buyurtmachi: ushbu suhbatdagi loyiha buyurtmachisi; shaxsiy/yuridik ism taxmin qilinmagan.
- Tasdiqlangan hujjat versiyasi: TZ v1.1 va NAVIGATSIYA-v1.1.
- Tasdiq dalili: “Menga maqul” javobi, 2026-10-08, Asia/Tashkent.
- Qamrov: ushbu versiyadagi funksional talablar va menyu katalogi keyingi dizayn bosqichi uchun ma’qullangan.
- Ochiq qarorlar: baholash formulasining yakuniy tafsilotlari va hujjatda ochiq/shartli deb ko‘rsatilgan biznes, hosting, texnik va yuridik bandlar tasdiq bilan o‘z-o‘zidan to‘ldirilmaydi.
- Dizayn: yorug‘ va sodda umumiy uslub buyurtmachi tomonidan tanlangan; DIZAYN-v0.1.md yo‘nalish sifatida yozilgan. Vizual prototiplar hali tasdiqlanmagan.

**Keyingi ish:** tasdiqlangan talablar va navigatsiya asosida dizayn yo‘nalishi va asosiy ekran prototiplari kelishiladi. Baholash formulasining ochiq tafsilotlari shu jarayonda alohida yakunlanadi. Ilovani ishlab chiqish kelishilgan dizayn asosida boshlanadi.
