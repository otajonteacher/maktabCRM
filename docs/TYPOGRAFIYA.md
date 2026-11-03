# Ixcham dashboard o‘lchamlari

2026-11-03 dagi loyiha egasi topshirig‘i avvalgi 24/20/18 px kelishuvini almashtiradi. Mavjud ranglar va Inter oilasi saqlanadi; yangi rang palitrasi yoki shrift paketi qo‘shilmaydi.

| Element                                           | O‘lcham                             |
| ------------------------------------------------- | ----------------------------------- |
| Sahifa / modal / karta sarlavhasi                 | 26 / 20 / 15 px, 800                |
| Asosiy matn / forma matni / label                 | 13 / 14 / 13 px                     |
| Jadval matni / yordamchi matn / ustun nomi        | 12.5 / 11 / 11 px                   |
| Holat tegi                                        | 11.5 px, 700; padding 3 × 9 px      |
| Statistik karta / raqami                          | 76 px (chegara 84) / 26 px          |
| Tugma: sahifa / karta / kichik                    | 40 / 34 / 32 px                     |
| Forma / ixcham maydon / filtr                     | 42 / 38 / 34 px                     |
| Oddiy qator / ikki qatorli chegara / ustun qatori | 44 / 56 / 32 px                     |
| Matritsa / jurnal / davomat / dars katagi         | 50 / 30 / 36 / 72 px                |
| Yon menyu / yuqori panel                          | 248 / 56 px                         |
| Kontent chegarasi / sahifa paddingi               | 1200 / 24 px; 1280 dan pastda 16 px |
| Karta paddingi / burchagi / modal burchagi        | 18 / 16 / 18 px                     |

## Tuzilishi

`apps/web/src/app/design-tokens.css` — o‘lchamlarning yagona manbasi. Eski `--font-*` nomlari shu tokenlarga yo‘naltirilgan. `--size-*` tokenlari maxsus eski widgetlarning aniq o‘lchamlarini saqlaydi; asosiy semantik tokenlar umumiy komponentlar o‘lchamini belgilaydi. Kontent matni `vw` yoki ekran kengligiga qarab kattalashmaydi. Media breakpointlar CSS o‘zgaruvchisini qabul qilmagani sabab literal px qoladi. Print uslublari, foizlar va SVG/diagramma koordinatalari ekran o‘lcham tokenlaridan alohida.

`components/compact-ui.tsx` umumiy PageHeader, StatCard, Card, Button, Input/Select, Tabs, Table/kataklar, Tag, Pagination, Modal, SidebarItem va ScheduleGrid komponentlarini beradi. Ular mavjud HTML, atribut, ref va hodisa ishlovchilarini saqlaydi. `compact.css` ularning ekran o‘lchamlarini belgilaydi; sahifa uslubi rang va o‘ziga xos joylashuv uchun ishlatiladi. Tugmalarda `size="page" | "card" | "small"`, jadvallarda `kind="default" | "matrix" | "journal" | "attendance"` ishlatiladi. Tab, kalendar, katak va drag/drop tugmalari `plain` orqali odatiy action tugmasidan ajratiladi.

Keng jadval o‘z kartasida suriladi; birinchi identifikator ustuni yopishqoq, checkbox bo‘lsa undan keyingi ustun ham saqlanadi. Mavjud scroll ref va boshqaruvlar saqlanadi. Yopishqoq ustun foni jadvalning mavjud fonidan olinadi. Mobil qurilmada kartaga aylanadigan jadvallar tabiiy balandlik oladi; qatorlar ustma-ust kelmaydi. Qisqartirilgan oddiy katak matni `title` orqali to‘liq ko‘rinadi; qator profili va tafsilot amallari saqlanadi.

Filtrlar va tablar asosiy ro‘yxatga ko‘proq joy qoldiradigan qatorlarga jamlandi. Natijalarning grafik va qo‘lda baholash panellari “Tahlil va qo‘lda baholash” ochiladigan bo‘limida; yuqoridagi baholash tugmasi uni ochadi. Statistika va baholash ma’lumotlari saqlanadi. Umumiy imtihon ro‘yxati dastlab 8 qator chiqaradi.

## Tekshiruv

`scripts/browser/compact-layout.cjs` Playwright sahifasini qabul qilib, sarlavha, karta, sidebar, topbar, qator balandligi, 1366×768 dagi birinchi 8 qator, mobil kartalar kesishishi va sahifa gorizontal overflowini o‘lchaydi. U shaxsiy matn va maydon qiymatlarini hisobotga yozmaydi. Brauzer sinovlari faqat sun’iy API javoblari bilan o‘tkaziladi.

Odatiy `npm run build` (Prisma generate, API TypeScript, Next.js Turbopack production), ikkala workspace typecheck, o‘zgartirilgan umumiy fayllar Prettier tekshiruvi va `git diff --check` bajarildi.

15 ta sun’iy brauzer ssenariysi xodimlar, o‘quvchilar, ota-onalar, sinf/daraja guruhlari va katalogi, fan/o‘qituvchi biriktirish, dars jadvali, davomat va sababli yo‘qliklar, elektron jurnal/baholash, savollar banki va imtihonlar/natijalarni qamraydi. Filtr, saqlash, kechikish daqiqasi, qo‘lda baholash, versiya bilan qayta baholash, eksport/print, import ko‘rib chiqish, xato/retry hamda direktor/o‘qituvchi/yordamchi/ota-ona/o‘quvchi ko‘rinishlari tekshirildi. API xavfsizlik sinovlari bu tekshiruvga kirmaydi.

10 ta asosiy ko‘rinish 1366×768, 1093×614, 911×512 va 390×844 oynalarda (40 holat), qo‘shimcha device-scale-factor 1.5 bilan o‘lchandi. Bu 1366×768 ekran uchun 125%/150% masshtabga yaqin CSS ish maydonlarini ham qamraydi. Sahifa gorizontal overflowi, mobil kartalar kesishishi va 11 px dan kichik ko‘rinadigan matn aniqlanmadi. 1366×768 da sakkiz yoki undan ko‘p yozuvi bor xodimlar, o‘quvchilar, ota-onalar, guruhlar, matritsalar, jurnal, bank va natijalar ro‘yxatining birinchi 8 qatori sig‘ishi tekshirildi. O‘lchovlarda sinf matritsasi va fan biriktirishga kamida 8 ta sun’iy sinf berildi; production ma’lumot qo‘shilmadi.

Davomatning belgilash, maktab bo‘yicha va oylik ko‘rinishlari ham alohida tekshirildi: har uchalasida birinchi 8 qator sig‘di, oylik va maktab jadvalining kataklari 36 px bo‘ldi. Dars tanlash yig‘iladigan panelda; sana va tablar bir qatorda, kechikish daqiqasi va izoh yonma-yon. Bu boshqaruvlar va ruxsatlar saqlangan holda ro‘yxatga joy qoldiradi. Windows/OS masshtabi native Windows muhitida tekshirilmagan; Chromium oynasi va device-scale-factor orqali ekvivalent holatlar tekshiriladi.

## Maxfiylik va xavfsizlik

API, serverdagi ruxsatlar, autentifikatsiya, CSRF, audit, eksport mazmuni, import tekshiruvi va ma’lumotlar bazasi o‘zgarmaydi. AST solishtirishida o‘zgargan TSX fayllarning `api`, `post`, `staffDownload` so‘rov ifodalari avvalgi holat bilan bir xil. CSS/TSX rang literal qiymatlari ham avvalgi holat bilan solishtiriladi. UI sinovlarida xato javobi, rolga qarab cheklangan ko‘rinish va tahrir/eksport amallari tekshiriladi; bu server xavfsizlik sinovlarini almashtirmaydi. Kosmetik ish uchun to‘liq server integratsion testlari qayta ishga tushirilmaydi. Migratsiya va dependency o‘zgarishi yo‘q; `main`ga merge foydalanuvchiga qoldiriladi.
