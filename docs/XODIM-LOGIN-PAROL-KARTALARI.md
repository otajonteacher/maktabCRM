# Xodimlar uchun avtomatik login/parol va PDF kartalar

2026-11-21 dagi foydalanuvchi tasdiqlagan tartib: direktor xodimlarni tanlaydi, **Login yaratish**ni bosadi, tizim login va vaqtinchalik parolni avtomatik yaratadi. Tayyor kartalar PDF qilib yuklab olinadi va xodimlarga shaxsan tarqatiladi. Xodimlar uchun taklif havolasi yaratilmaydi.

## Foydalanish

`Xodimlar` ro‘yxatida bitta yoki bir nechta xodimni tanlab **Login yaratish**ni bosing. Xodim profilidagi va Hisoblar tabidagi yaratish ham shu oqimdan foydalanadi. Oynada ism/familiya/kod bo‘yicha qidirish, sahifalar orasida tanlovni saqlash va bir amalda 100 tagacha xodimni tanlash mumkin. Tanlangan xodimlar uchun **Login yaratish** bir bosishda ishlaydi: server tanlov va amaldagi holatni tekshiradi, login/parolni yaratib kartalar oynasini ochadi. Qo‘shimcha sabab yoki autentifikator oynasi chiqmaydi.

Login ism va familiyadan `dilnoza.karimova` shaklida olinadi; o‘zbek/kirill harflari mavjud transliteratsiya qoidasi bilan moslanadi. Telefon raqami yoki xodim kodi login asosi bo‘lmaydi. Band loginning birinchi bo‘sh raqamli varianti tanlanadi. Har bir xodimga mustaqil tasodifiy `xxxx-xxxx` vaqtinchalik parol yaratiladi; chalkash belgilar ishlatilmaydi. Login/parolni yoki rolni mijoz erkin yubora olmaydi. Rol amaldagi kadrlar profilidan olinadi: o‘qituvchi, O‘IBDO‘, MMIBDO‘, buxgalter, kassir yoki boshqa xodim. O‘IBDO‘ga avtomatik hisob yaratish vakolati berilmaydi.

Tayyor oynada parollar dastlab yashirin. **Parollarni ko‘rsatish**, bitta kartani **Nusxalash** va **Kartalarni PDF yuklash** mavjud. PDF A4da kesiladigan kartalar: F.I.Sh., lavozim, login, vaqtinchalik parol, maktab nomi/logosi va kirish manzili. QR faqat login manziliga olib boradi; parol yoki token QR/URLga kiritilmaydi. Fayl ochiq katalogga saqlanmaydi. PDF qo‘shimcha qayta tasdiq va sabab oynasisiz bir bosishda olinadi; direktor vakolati, paketga egalik, eksport ruxsati, limit, suv belgisi va audit tekshiriladi. Ro‘yxatda xodimlarni tanlab **Login kartalari PDF**ni bosish amaldagi kartalarni bitta faylga yig‘adi. Login/parol vektor shrift bilan, punktir kontursiz va kattaroq o‘lchamda chiqadi.

## Mavjud hisoblar va oldingi takliflar

Ishlayotgan hisob qayta yaratilmaydi va uning paroli almashtirilmaydi. Faolsiz, ishdan ketgan, ish boshlash sanasi kelmagan yoki muddati tugagan profil o‘tkaziladi. Oldin aynan shu hisob versiyasiga yaratilgan, hali qabul qilinmagan xodim taklifi bo‘lsa, oynada **eski taklif login/parolga o‘tadi** deb ko‘rsatiladi. Tasdiqda shu mavjud hisob uchun yangi vaqtinchalik parol beriladi, eski havola va sessiyalar bekor qilinadi; ikkinchi hisob yaratilmaydi. Qabul qilingan taklif yoki shaxsiy parolga o‘tgan hisob bu yo‘l bilan tiklanmaydi.

Xodim birinchi kirishda shaxsiy parolini o‘rnatadi. Shaxsiy parolning mavjud talabi, login urinishlari cheklovi, vaqtinchalik parolning 7 kunlik kirish muddati va tegishli rollarning autentifikatori saqlanadi. Xodim shaxsiy parolini almashtirgach tarqatish kartasi qayta berilmaydi. Unutilgan parol xodim profilidagi mavjud direktor tasdiqli **Parolni tiklash** orqali tiklanadi.

## Qisqa tarqatish oynasi

Yangi kartalar paketining nusxasi faqat uni yaratgan direktorning o‘sha amaldagi sessiyasi va hisob xavfsizlik versiyasiga bog‘langan. 10 daqiqada tugaydi va fon ishchisi muddati o‘tgan paketni tozalaydi. Vaqtinchalik tarqatish nusxasi AES-GCM bilan shifrlanadi; hisobda Argon2id xesh saqlanadi. Shaxsiy parol qayta ochiladigan shaklda saqlanmaydi. Kartalar localStorage, URL, oddiy log, SMS navbati yoki auditga yozilmaydi. Paketni boshqa sessiya/rol/egasi, eski hisob versiyasi yoki eski paket turi orqali olish rad etiladi. Parol o‘zgarsa yoki hisob bloklansa eski karta paketdan chiqariladi.

Bir xil so‘rov kaliti takror yuborilganda avvalgi natija qaytariladi; yangi parol yoki ikkinchi hisob yaratilmaydi. Tanlov/versiya o‘zgarsa qayta tekshirish kerak. Hisob, biriktirish, rol vakolatlari, havolani bekor qilish, paket va zarur audit bitta tranzaksiyada saqlanadi. Audit xatosida qisman yaratilgan hisob qolmaydi.

## Hisoblar XLSX importi

Xavfsizlik studiyasidagi hisob importi ham mavjud kadr yozuvlarini tekshiradi va shu avtomatik login/parol xizmatidan foydalanadi. Importdan rol/parol berilmaydi, mavjud hisoblar o‘tkaziladi. Natija shaxsiy takliflar fayli o‘rniga **Login/parol kartalari PDF** bo‘ladi. Import va kartalar o‘sha direktor sessiyasiga bog‘langan; karta muddati tugagan bo‘lsa eski vaqtinchalik parolni qayta o‘qib bermaydi. Oddiy kadrlar importining o‘zi hisob yaratmaydi.

## API va yangilash

Direktor uchun yangi yo‘llar: `GET /staff-logins`, `POST /staff-logins/preview`, `POST /staff-logins/create`, `GET /staff-logins/packages/:id` va `GET /staff-logins/packages/:id/pdf` va `POST /staff-logins/cards/pdf`. Xodim `STAFF` taklifini eski API orqali yaratish 410 bilan yopilgan; ota-ona/o‘quvchi takliflari o‘zgarmaydi. Eski keng `/staff/hub/accounts`, `/staff/hub/packages`, `/staff-access` yo‘llari qayta ochilmagan.

Yangi sxema yoki migratsiya kerak emas; mavjud `StaffCredentialPackage` shifrlangan paket jadvali ishlatiladi. Odatdagi API/web build va qayta ishga tushirish yetarli. Mavjud foydalanuvchi parollari deploy paytida o‘zgarmaydi.
