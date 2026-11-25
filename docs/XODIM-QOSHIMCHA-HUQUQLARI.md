# Rol va xodimga qo‘shimcha huquqlar

Direktor `Xavfsizlik va Huquqlar → Huquqlar → Ruxsatlar` bo‘limida ikki xil sozlamani boshqaradi:

- **Rol standarti** shu rolning barcha amaldagi va keyingi xodimlariga qo‘llanadi. O‘rnatilgan dastlabki huquqlar o‘z-o‘zidan almashtirilmaydi.
- **Xodimlarga qo‘shimcha huquq** bitta xodim, tanlanganlar yoki rol/qidiruv filtridagi barcha faol xodimlarga qo‘shiladi. Matritsada direktor standartdan kelgan amalni ham faqat tanlangan xodim uchun o‘chirishi mumkin. «Rol standartiga qaytarish» shu modulning shaxsiy o‘zgarishlarini bekor qiladi.

Qo‘shimchalar login hisobiga emas, maktabning `StaffProfile` yozuviga bog‘lanadi. Hisobi hali ochilmagan xodim ham tanlanadi; keyin shu yozuvga hisob ochilganda qo‘shimcha huquqlar ishlaydi. Keyinchalik ishga kirgan xodim oldingi «barchasi» amaliga avtomatik qo‘shilmaydi.

## Qo‘llash va tasdiqlash

Direktor o‘ngdagi ro‘yxatdan xodimlarni tanlaydi va chapdagi matritsada kerakli kataklarni o‘zgartiradi. «Aralash» turli huquqlarni bildiradi. Saqlash faqat tahrirlangan kataklarni qo‘llaydi. Server tanlanganlarning to‘liq ro‘yxatini muzlatadi; interfeys soni va dastlabki o‘nta ismni ko‘rsatadi. Tasdiqlash ayni direktor va sessiyaga bog‘langan. Xodim, rol yoki qo‘shimcha huquq o‘zgarsa, eski ko‘rish bilan yozish rad etiladi.

Shaxsiy huquqlar, jumladan moliya va eksport, direktor izoh yozib, shu amalga bog‘langan autentifikator kodi bilan tasdiqlagach darhol qo‘llanadi. Oldin navbatga tushgan shaxsiy so‘rovni uni yuborgan direktor **Ruxsat so‘rovlari** bo‘limidan izoh va yangi 2FA tasdig‘i bilan yakunlaydi. Eski so‘rovning muddati va xodim ma’lumotlari qayta tekshiriladi. Yangi oldindan ko‘rish 10 daqiqa amal qiladi. Rol bo‘yicha umumiy yuqori xavfli o‘zgarishlar amaldagi ikki shaxs tasdig‘idan o‘tadi.

Bir amal 2000 xodimgacha chegaralangan. Bu xavfsiz so‘rov hajmi chegarasi; kundalik eksport chegarasiga aloqasi yo‘q. Takroriy tasdiqlash qayta qo‘llanmaydi. Huquqlar, majburiy audit, tasdiq holati va oluvchilarning sessiyalarini bekor qilish bitta tranzaksiyada bajariladi. Xodim qayta kirganda yangi menyu va huquqlar ko‘rinadi.

## Serverdagi qoidalar

Qo‘shimcha operatsion modullar: o‘quvchilar, ota-onalar, baholar, davomat, jarima/rag‘bat, imtihonlar, moliya, xodimlar, hisobotlar va axborotnoma. Har bir amal API tomonidan qayta tekshiriladi. Faqat ko‘rish huquqi yozish, tasdiqlash yoki eksportga yetmaydi. Shaxsiy qo‘shimchalar maktab qamrovida; moliyada `FINANCE` ham mavjud. Rolning oldingi biriktirilgan/o‘ziniki qamrovlari saqlanadi.

Foydalanuvchining haqiqiy roli o‘zgarmaydi. Xavfsizlik siyosati, huquqlar boshqaruvi, xodim login/parollarini tarqatish va direktorning yakuniy vakolatlari shu qo‘shimchalar orqali berilmaydi. Kadrlar yaratish huquqi boshqaruv rolini o‘ziga yoki boshqaga berish huquqi emas. Importdan boshqaruv lavozimi kiritish ham cheklangan.

Maxfiy maydonlarning mavjud sozlamalari saqlanadi. Moliya sahifasini ochish ish haqini ochmaydi; ish haqi ro‘yxati, tasdiqlari, buyruqlari va importlari alohida himoyalanadi. JSON va tegishli fayl eksportlarida kontaktlar/maydonlar niqoblanadi. Moliya qo‘shilsa, hisob uchun MFA talabi ham hisoblanadi. To‘lovlar, qaytarish, hujjat versiyalari, audit, jurnal va imtihon tarixining oldingi yaxlitlik qoidalari saqlanadi.

## Migratsiya

`202611220001_employee_delegations` yangi `SecurityEmployeeGrant` va `SecurityGrantBatch` jadvallarini hamda mavjud SQL nazoratlarining aniq ruxsatga tayangan kengaytmasini qo‘shadi. Productionga chiqarishda odatdagi zaxira nusxa va migratsiya tartibidan foydalaniladi. Mavjud standart huquqlar bu migratsiya bilan ommaviy kengaytirilmaydi. `SecurityGrant.operationalDelegation` dastlab `false`: eski rol matritsasi qo‘shimcha domen vakolati sifatida qayta talqin qilinmaydi. Direktor yangi matritsani tasdiqlaganda belgi server tomonidan yoziladi.

Shaxsiy cheklovlar `202611240001_employee_permission_matrix` migratsiyasida qo‘shilgan. Mavjud shaxsiy qo‘shimchalar yangi matritsada saqlanadi. O‘chirilgan amal shaxsiy va standart huquqlardan ustun turadi. Modulni ko‘rish o‘chirilsa, shu moduldagi boshqa amallar ham yopiladi.
