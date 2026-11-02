# Yagona shrift standarti

2026-11-02 dagi kelishuv: sahifa sarlavhasi 24 px, modal sarlavhasi 20 px, bo‘lim/karta sarlavhasi 18 px. Mavjud 12 px jadvallar kattalashtirilmaydi. Jadval sarlavhalari qalin bo‘ladi.

| Vazifa | O‘lcham | CSS o‘zgaruvchisi |
| --- | --- | --- |
| Sahifa sarlavhasi | 24 px | `--font-page-title` |
| Modal sarlavhasi | 20 px | `--font-dialog-title` |
| Bo‘lim/karta sarlavhasi | 18 px | `--font-section-title` |
| Ichki kichik sarlavha | 16 px | `--font-subheading` |
| Asosiy matn va boshqaruv elementlari | 14 px | `--font-body` |
| Asosiy menyu | 14 px | `--font-body` |
| Ichki menyu va sahifa yo‘li | 13 px | `--font-nav` |
| Yordamchi matn va mavjud ixcham jadvallar | 12 px | `--font-small` |
| Statistik katta raqamlar | 32 px | `--font-stat` |
| Telefon ekranidagi kiritish maydonlari | 16 px | `--font-mobile-input` |

Shrift oilasi — mavjud Inter Variable. Sarlavhalar va jadval ustunlari 700 qalinlikda. Oddiy matnning qator oralig‘i 1,5, sarlavhalarda 1,25–1,4. 700 px gacha ekranda kiritish/tanlash maydonlari 16 px bo‘lib, mobil brauzerning fokusdagi avtomatik kattalashtirishini oldini oladi. Tugmalarning bosish maydoni matndan alohida saqlanadi.

O‘zgaruvchilar `apps/web/src/app/typography.css`da belgilanadi va root layout orqali barcha sahifalarga ulanadi. Komponent uslublari shu o‘zgaruvchilarga murojaat qiladi. `h1/h2/h3`ning ekran qoidalari kontent, login va modal hududlariga qo‘llanadi; yon menyuning yordamchi guruh nomlari karta sarlavhasi sifatida kattalashtirilmaydi. Haqiqiy modal sarlavhasi `data-ui-title="dialog"` bilan belgilanadi; modal ichidagi boshqa bo‘lim sarlavhalari 18 px qoladi.

Jadvallar o‘zining 12 yoki 14 px asosiy o‘lchamini saqlaydi. Katak matni, tugma/havola, ism va raqamlar jadvaldan o‘lcham oladi; ustun sarlavhasi qalinligi bilan ajraladi. Yordamchi `small` yozuvlari alohida 12 px bo‘lishi mumkin. Ekran kengayganda imtihon matnlari avtomatik kattalashmaydi; avvalgi `--u`/`--d` masshtablari qolgan joylashuv va diagramma o‘lchamlari uchun ishlaydi.

Imtihon ro‘yxati, bank va natijalar qatorlaridagi bo‘shliq 12 px, balandligi matnga mos avtomatik. Tugmalar va kartalar kichikroq matnga mos ixchamlashtirilgan. Bank jadvalining minimal kengligi 900 px, natijalar ro‘yxatiniki 950 px, o‘quvchilar natijasi jadvaliniki 850 px qilib belgilangan. Natijalar ustunlari 14 px sarlavhalar sig‘adigan qilib qayta taqsimlangan. Ustunlar soni, uzun matn, belgilangan kenglik va ekran o‘lchami sababli ayrim jadvallarda yon skroll saqlanadi; shrift o‘zgarishi barcha skrollni yo‘qotish kafolati emas.

Mavjud chop etish qoidalari alohida saqlanadi. Serverdagi Excel/PDF formatlari, API, ruxsatlar, audit va ma’lumotlar bazasi o‘zgarmaydi. Ushbu yangilanishda migratsiya va dependency o‘zgarishi yo‘q.

## Tekshiruv

Web production build (`--webpack`), ikkala workspace typecheck, yangi umumiy CSS faylining Prettier tekshiruvi va `git diff --check` o‘tdi. CSS tahlili 15 ta mavjud uslub faylida shriftlardan tashqari eski deklaratsiyalar saqlanganini tekshirdi; imtihon jadvali kengliklari va qo‘shilgan ixcham bo‘shliq qoidalari bundan alohida. Brauzer sinovlari sun’iy API javoblari bilan bajariladi; ular server integratsion sinovlarining o‘rnini bosmaydi. Xodim, o‘quvchi, ota-ona va boshqa maxfiy ma’lumotlar tekshiruvga ko‘chirilmaydi.

Chromium’da sun’iy API bilan xodimlar (25/50/75/100 sahifalash, import va modal), o‘quvchilar (390–1920 px), ota-onalar va login, ichki/daraja guruhlari, guruhlar katalogi, fan/o‘qituvchi biriktirish, almashtirish, davomat va sababli yo‘qliklar, elektron jurnal/baholash siyosati, maktab sozlamalari, savollar banki va imtihonlar/natijalar tekshirildi. Muhim ko‘rinishlarda 24/20/18 px sarlavhalar, 12/14 px kataklar va 700 qalinlikdagi ustun sarlavhalari `getComputedStyle` bilan tekshirildi. Ro‘yxatlar, filtrlar, modal ochish/saqlash, eksport/chop etish, rolga qarab cheklangan ko‘rinishlar va mobil sahifa sig‘ishi ko‘rib chiqildi.

API va ma’lumotlar oqimiga o‘zgarish kiritilmagani sabab to‘liq server integratsion testlari qayta ishga tushirilmadi. GitHub API bu muhitda cheklangan; masofadagi CI holati tasdiqlanmagan. `main`ga merge foydalanuvchiga qoldiriladi.

Yakuniy Webpack builddagi 15 ta brauzer ssenariysi muvaffaqiyatli o‘tdi; JavaScript xatosi yoki kutilmagan API so‘rovi aniqlanmadi. Dars jadvalida mavjud darsni ko‘chirish/saqlash, nashr oynasi, to‘rtta ko‘rinish, ikki smena vaqtlarini hisoblash/saqlash hamda mobil dars tafsilotlari oynasi ham tekshirildi.

Loyihaning odatiy `npm run build` buyrug‘i ham muvaffaqiyatli yakunlandi: Prisma generate, API build va Next.js Turbopack production build. Mahalliy sandbox yordamchi jarayonlarni bloklagani uchun bu build ruxsatli tashqi bajarishda tekshirildi; TLS/proksi himoyalari o‘chirilmagan.

Turbopack buildning CSS yuklanish tartibi natijalar, xodimlar va fan/o‘qituvchi biriktirish ssenariylarida qayta tasdiqlandi; uchalasi ham o‘tdi.
