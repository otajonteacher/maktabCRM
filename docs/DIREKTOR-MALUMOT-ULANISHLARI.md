# Direktor: bazadagi ma’lumotlarning interfeysga ulanishi

2026-11-16. Qamrov — direktor vertikal menyusidagi 50 ta manzil, bosh sahifaning to‘rtta tabi va ularning amaldagi o‘qish manbalari. Ishlab turgan maktab bazasi ko‘chirilmagan; tekshiruvlar alohida lokal bazalarda sun’iy yozuvlar bilan bajariladi.

## Topilgan va tuzatilgan uzilishlar

| Qism | Oldingi holat | Ulangan manba va natija |
| --- | --- | --- |
| Bosh sahifa → Moliya → Ish haqi | Hisob tayyor bo‘lsa ham `—`, “qulfli bo‘lim” yozuvi | `FinancePayroll`: shu oy jami, haqiqiy holat, to‘langan va tasdiqlanib to‘lanmagan summa. Xodimlarning alohida ish haqi qatorlari dashboardga qaytarilmaydi. |
| Bosh sahifa → Moliya → Xarajatlar | “Hisob hali yaratilmagan” | `FinanceCashEntry` + `FinanceExpense`: shu oy haqiqatan to‘langan xarajatlar toifalar kesimida. Qoralama/tasdiqlangan, lekin to‘lanmagan so‘rov chiqimga kirmaydi. |
| Oylik moliya grafigi | “Tushum va xarajat” nomi bilan faqat tushum ko‘rsatilgan | Sof tushum va to‘langan xarajat + ish haqi alohida ustunlar. Ichki hisoblararo transfer xarajat emas. Pul serverda Decimal bilan hisoblanadi. |
| Tasdiqlash hisoblagichi | Faqat eski `FinanceApproval` yozuvlari | Xarajat va ish haqi so‘rovlari ham kutilayotgan qaror/bajarishga qo‘shiladi. |
| Bosh sahifa → Kadrlar | Yo‘qlik va almashtirishlar yaratilgan bo‘lsa ham barcha sonlar `—` | `TeacherAbsence` + `ScheduleLesson` + `BellSlot` + `LessonSubstitution`: hafta boshidan bugungacha ustozlar, ta’sirlangan, hal qilingan va hal qilinmagan darslar. Bayram, bekor qilish va o‘qituvchi roziligi hisobga olinadi. |
| KPI reytingi | Eng oxirgi kiritilgan yozuv davri tanlangan; qayta tasdiqlash ustozni takrorlashi mumkin; chorak nomi oy sifatida formatlangan | Davr chorak sanasi bilan tanlanadi; ustozning shu chorakdagi oxirgi amaldagi nusxasi olinadi. Chorak nomi o‘z holicha ko‘rsatiladi. Eski oylik natijalar yangi chorak natijasi bo‘lmaganda saqlanadi. |
| O‘zlashtirish hisobotlari va reyting | Umumiy maktab siyosati (`subjectId=null`) ayrim eski hisoblarda tanlanmagan; nazorat/yakuniy komponent bo‘lmasa kundalik natijalar ham bo‘sh | Jurnaldagi umumiy siyosat ustuvorligi, qayta topshirish va yo‘qlik qoidalari qo‘llanadi. Joriy kundalik o‘rtacha `CURRENT`dan olinadi; chorak yakuni/statusi alohida qoladi. Reytingda kamida 5 ta hisobga olinadigan baho talabi saqlanadi. |
| Bugungi davomat kartasi | Faqat ochilgan darslar, barcha dars-o‘quvchi yozuvlari qo‘shilgan; ochilmagan darsdagi bo‘sh davomat ko‘rinmagan | Davomat sahifasi va 7 kunlik grafik ishlatadigan `dayData`/`dailySummary`: har o‘quvchining birinchi darsi. O‘qishda dars yoki davomat yaratilmaydi. |
| Tizim → Xabarlar | Eski tahrir nusxalari takrorlanishi, o‘qilmaganlar inboxdan farq qilishi mumkin | Joriy sessiyaning Bulletin RLS konteksti va `BulletinPost.currentId` bilan amaldagi nusxa; eski haqiqiy xabarlar ham saqlanadi. O‘qilmaganlar inboxning ayni ruxsat, afzallik, muddat va qabul qiluvchi qoidasi bilan hisoblanadi. Karta tegishli xabarning o‘ziga ochiladi. |
| Tizim → Sessiyalar | Qurilma va IP bazada bor, ammo “yig‘ilmaydi” yozuvi | Saqlangan qurilma va faqat niqoblangan IP. Joriy sessiya dastlabki to‘rtta ichida; haqiqiy idle siyosati saqlanadi. Token/hash qaytarilmaydi. |
| Tizim → Xavfsizlik ogohlantirishlari | Bazadagi ogohlantirishlarga bosh sahifadan ko‘rinish yo‘q | `SecurityAlert`: yangi/tekshirilayotganlar soni va oxirgi uchta qisqa xulosa; dalillar yoki IP xeshi yo‘q. Oddiy direktor sessiyasi bilan RLS konteksti o‘rnatiladi; himoya chetlab o‘tilmaydi. |
| Sozlamalar → SMS | Mavjud sozlamalarga qaramay qulflangan menyu | `/dashboard/messages?tab=settings`: mavjud Axborotnoma sozlamalari, limit va ulanish holati ochiladi. Faqat vakolatli foydalanuvchi; kalitlar brauzerga chiqarilmaydi. |

## Barcha menyular bo‘yicha manbalar xaritasi

| Menyu / sahifalar | Amaldagi modul va asosiy DB yozuvlari |
| --- | --- |
| Bosh sahifa: o‘quv, kadrlar, moliya, tizim | `/dashboard/summary`, `widgets`, `ranking`, `points`, `/audit/recent`; yuqoridagi agregatlar |
| O‘quvchilar: ro‘yxat, ketganlar, bitiruvchilar | StudentManager → o‘quvchi katalogi: `Student`, `ClassEnrollment`, `StudentGuardian`; holat va yil filtrlari |
| Ota-onalar | ParentDirectory → ota-ona katalogi: `Guardian`, `StudentGuardian`, kabinet holati |
| Jarima/rag‘bat: ikki mezon va ikki yozuv sahifasi | StudentPointsManager → discipline: `StudentPointCriterion`, `StudentPoint`, vazifa/qarorlar |
| Sinflar | ClassManager → school classes: `SchoolClass`, `ClassEnrollment`, rahbar/smena/xona |
| Sinf guruhlari | ClassGroupWorkspace → `ClassTeachingPlan`, `GroupScheme`, `TeachingGroup`, `GroupMember`, tarix |
| Daraja guruhlari | LevelGroupWorkspace → `GroupLevel`, `TeachingGroup`, `GroupMember`, tavsiya va o‘tkazish tarixi |
| Guruhlar ro‘yxati | GroupDirectory → `group-directory`: amaldagi guruh, a’zolik, o‘qituvchi, yuklama |
| Fan/o‘qituvchi biriktirish | TimetableAssignments → teaching assignments: fan, ustoz, fan rejasi va davr |
| Asosiy jadval va vaqtlar | TimetableManager / TimetableTimes → draft/publication, `ScheduleLesson`, `BellSchedule`, `BellSlot` |
| Dars almashtirish | Substitutions → `TeacherAbsence`, `LessonSubstitution`, bildirishnomalar |
| Davomat | Attendance → jurnalning yagona `JournalParticipant` yozuvlari, `AttendanceSeal`, sababli yo‘qlik va ta’til |
| Elektron jurnal va baholash siyosati | JournalManager / GradingSettings → `JournalLesson`, `JournalMark`, `JournalAssessment`, `GradingPolicy`, `JournalTermState` |
| Imtihonlar, savollar banki, natijalar | ExamStudio → `Exam`, `ExamQuestion`, variant, qatnashchi, urinish va qarorlar |
| Xodimlar | StaffManager / StaffHub → `StaffProfile`, fanlar, lavozim, akkaunt, haqiqiy yuklama, tarix |
| KPI: mezon, baholash, natija | KpiManager → kpi studio: shablon, davr, qatnashchi, rubrika, avtomatik manba, `KpiFinal`, e’tiroz |
| Moliya: holat, hisoblar, to‘lovlar, xarajat/ish haqi, tarif/chegirma, tasdiqlar | FinanceStudio → finance desk / finance: shartnoma, hisob, operatsiya, taqsimlash, hamyon, chiqim, ish haqi, qarorlar |
| Hisobotlar: o‘quvchi, davomat, o‘zlashtirish, dars/jurnal, moliya | ReportsStudio → report studio: 27 tabning qamrovli agregatlari; yopilgan davrlar uchun arxiv nusxalari |
| Xabarlar, e’lonlar, kelgan xabarlar | BulletinStudio / BulletinInbox → post, tahrir, qabul qiluvchi, shablon, qoida, sozlama va yuborish navbati |
| Foydalanuvchi, xodim hisobi, huquq, sessiya, audit | SecurityStudio → security studio: rol/grant, sessiya, qurilma, alert, o‘zgarmas audit |
| Maktab brendi, yil, chorak, fan, xona | SchoolSettings / SettingsCatalog → `School`, `AcademicYear`, `Term`, `Subject`, `Room` |

Menyu tashqarisidagi mavjud yordamchi sahifalar (dars vaqtlari, import, fayl/eksport, karta va modal) tegishli modulning API/ruxsatlariga tayanadi. Ishlayotgan ro‘yxatlar o‘rniga takroriy bazalar yoki sun’iy asosiy raqamlar qo‘shilmagan.

## Mavjud ma’lumotga bog‘liq chegaralar

- Xodimning ishga kelgan vaqti/kechikishini o‘lchaydigan alohida manba yo‘q. O‘quvchi kechikishi ustoz kechikishi sifatida ko‘rsatilmaydi; KPI `LATENESS` va kelajakdagi so‘rov manbasi faol hisobga qo‘shilmaydi.
- SMS provayderi tayyorligi server konfiguratsiyasiga bog‘liq. Sozlamalarni ochishning o‘zi yangi provayder yoki Telegram botini ulash hisoblanmaydi. Bazada tayyor bo‘lmagan tashqi ulanish uchun “ulandi” yozilmaydi.
- Baholanmagan, boshlanmagan yoki yopilmagan davr natijasi yakuniy natija deb berilmaydi. Mavjud kundalik balllar va haqiqiy nol ko‘rinadi; bo‘sh baho o‘rtachaga nol sifatida kirmaydi.
- O‘zgarish yangi migratsiya, dependency yoki ishlab turgan ma’lumotlarni qayta yaratishni talab qilmaydi. Yopilgan chorak nusxasi, baho/to‘lov yozish, CSRF va eksport himoyalari o‘zgartirilmagan.

## Tekshiruv dalili

Bog‘langan oqimlarga oid dastlabki 45 ta haqiqiy API/DB tekshiruvi o‘tdi. Bu jumladan umumiy vaznli siyosat, tayyor bo‘lmagan chorakda kundalik o‘rtacha va reyting, ikki darsdagi turli davomat, to‘langan xarajat, tasdiqlangan/to‘langan ish haqi, KPI davrlari, bekor qilingan almashtirish, niqoblangan sessiya va maxfiy maydonlarni chiqarib yubormaslik tekshiruvlari.

Production web + haqiqiy lokal API + alohida sun’iy maktab bazasida direktorning 50 menyu manzili va 390 px ekrandagi 4 holat — jami 54 holat o‘tdi. Barcha sahifalarda sarlavha yuklandi; runtime xatosi, kutilmagan API xatosi, ko‘rinadigan xato yoki tashqi gorizontal overflow kuzatilmadi. Moliyaviy qayta tasdiq haqiqiy TOTP oqimi bilan bajarildi; himoya o‘chirilmagan.

Oxirgi Bulletin RLS va HR karta tuzatishidan keyin ta’sirlangan qismlar yana 9 holatda, bosh sahifaning to‘rtta tabi va e’lonning o‘z oynasi/sozlama/alert havolalari bilan tekshirildi. So‘nggi grafik izohi uchun 1366/768/390 px kenglikda moliya kartalari va ranglar alohida o‘tdi. Sinovda maktab va brauzer soati boshqarilgan; 84 kundalik ball, 100 000 to‘langan xarajat, 510 000 tasdiqlangan/to‘lanmagan ish haqi va 1 ochiq zamena ko‘rsatkichlari haqiqiy lokal API javobidan ekranga chiqishi tekshirildi.

Yakuniy `npm test`: **1222 ta alohida test 13 ketma-ket bosqichda o‘tdi**, yakunda o‘tkazib yuborilgan test qolmadi. API/web TypeScript va production build o‘tdi; `npm audit --audit-level=high` 0 zaiflik qaytardi. `git diff --check` toza. Production maktab bazasining konkret yozuvlari ushbu lokal tekshiruvda ko‘rilmagan.
