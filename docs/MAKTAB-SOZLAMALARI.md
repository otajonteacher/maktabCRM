# Maktab sozlamalari: kelishilgan tartib

Umumiy ma’lumotlar (Brend), O‘quv yillari, Choraklar, Fanlar va Xonalar foydalanuvchi yuborgan beshta namuna asosida tuzildi. Aloqa, Rekvizitlar va Mintaqaviy tablari oxirgi kelishuvga ko‘ra olib tashlangan. Mavjud tayyorlik tekshiruvlari, dars vaqti tartibi va baholash siyosatiga havolalar saqlanadi. Jadval va shakllar haqiqiy API ma’lumotlarini ko‘rsatadi; jonli kirish/kvitansiya ko‘rinishi namuna deb belgilanadi.

## Brend

- Maktab nomi: majburiy, 80 belgi. Qisqa nom: 20 belgi, to‘liq nomdan dastlabki taklif; qo‘lda o‘zgartirish mumkin. Shior: ixtiyoriy, 70 belgi.
- Kvadrat va keng logo: har biri 1 MiB, ko‘pi bilan 4096×4096 va 16 million piksel. PNG/JPEG/WebP va cheklangan chizmalardan iborat SVG qabul qilinadi. Skript, tashqi resurs, entity/DOCTYPE, havola va murakkab faol SVG rad etiladi. Haqiqiy format tekshiriladi, workerda qayta kodlanib, metama’lumotsiz PNG saqlanadi. Worker va parallel yuklash chegaralari bor.
- Favicon kvadrat logodan 64×64 PNG bo‘ladi; logo yo‘q bo‘lsa faqat server yaratgan monogramma SVG ishlatiladi. Logolar ochiq fayl katalogiga yozilmaydi.
- Brend, tugmalar, logo orqa foni, menyu foni va aktiv element ranglari alohida saqlanadi. Brend/logodan rang olish tugmalar yoki logo fonini o‘zgartirmaydi. Standart menyu foni `#14213D`, aktiv element `#FCA311`; ikkalasi tayyor palitrada bor. To‘q/Och tanlovi faqat menyu fonini standart to‘q/oq rangga o‘tkazadi; boshqa ranglar saqlanadi. Har bir fonda yozuv kontrasti alohida hisoblanadi.
- `202610230003_class_delete_brand_colors` migratsiyasi mavjud tugma rangini brenddan, sozlangan direktor menyusidagi logo fonini aktiv element rangidan ko‘chiradi. Nom, logo baytlari, sinflar va tarix o‘zgarmaydi. Eski API mijozlari yangi `buttonColor` va `logoBackground` maydonlarini yubormasa, saqlangan qiymatlar saqlanadi. API va baza faqat `#RRGGBB` qabul qiladi. Umumiy tugma komponentlari barcha kabinetlarda yangi rangni oladi; o‘chirish kabi xavfli amallarning alohida ogohlantiruvchi rangi saqlanadi.
- HEX rang, tayyor palitra, logodan rang olish, To‘q/Och menyu, o‘qilishi uchun avtomatik yozuv rangi. Jonli ko‘rinish saqlashgacha boshqa foydalanuvchilarga ta’sir qilmaydi.
- Saqlangan nom, shior, logo va rang kirish sahifasi va direktor menyusiga ulanadi. Ichki to‘lov kvitansiyasi saqlangan keng/kvadrat logo, rang va shiorni ishlatadi. Boshqa rollarning mavjud kabinetlari ushbu vazifada qayta dizayn qilinmaydi.
- `/branding` va `/branding/logo` kirish sahifasi/favikon uchun ataylab ochiq, faqat yagona maktabning nomi va brend ma’lumotlarini beradi. Bu yo‘llarda maktab IDsi tanlanmaydi. Xodim, o‘quvchi, aloqa, rekvizit, sessiya, parol, hisob ma’lumotlari yoki boshqa fayllar berilmaydi. Javoblar `no-store`, rasmlar `nosniff`.

## O‘quv yili va chorak

- Yil nomi sanalardan taklif qilinadi. Boshlanish tugashdan oldin; yillar kesishmaydi; bitta faol yil.
- Mavjud **Qoralama → Faol → Yakunlangan → Arxivlangan** ketma-ketligi saqlanadi. Yangi yilni faollashtirish eski yilni jimgina arxivlamaydi: avval choraklar va fan/o‘qituvchi rejalari mavjud yakunlash tekshiruvlari orqali tugatiladi. Ishlatilgan yil o‘chirilmaydi.
- Yil va chorak jadvalida alohida Ko‘rish (faqat o‘qish), Tahrirlash va O‘chirish ikonlari bor. O‘chirish faqat ishlatilmagan, yakunlanmagan yozuv uchun: nom bilan tasdiq, sabab, versiya, direktor/sessiya/CSRF tekshiruvlari va atomar audit talab qilinadi. Bog‘langan joriy yoki tarixiy ma’lumot bo‘lsa, bazadagi RESTRICT/NO ACTION cheklovlari ham o‘chirishni rad etadi; hech qanday bog‘lanish uzilmaydi. Yakunlangan/arxivlangan yil yoki yakunlangan chorak bazada ham o‘chirilmaydi.
- Yangi chorakda birinchi bo‘sh tartib va `1-chorak`, `2-chorak` kabi nom taklif qilinadi. Saqlash, yilni almashtirish yoki o‘chirishdan keyin taklif yangilanadi; qo‘lda yozilgan nom tartib almashtirganda saqlanadi.
- Chorak tartibi 1–4, bir yilda takrorlanmaydi, sanalar yil ichida, o‘zaro kesishmaydi. Ta’til paytida joriy chorak bo‘lmasligi mumkin.
- Choraklar jadvalidagi “Jurnalni yakunlash” va “Bo‘sh chorakni yakunlash” takroriy havolalari olib tashlangan. Oddiy yakunlash Elektron jurnal → To‘ldirish nazoratida qoladi. Dars, imtihon va jurnal yozuvi umuman yo‘q chorakni sabab bilan yakunlovchi mavjud himoyalangan API saqlanadi. Ma’lumoti bor chorak faqat elektron jurnalning odatiy tekshiruvlari orqali yakunlanadi.
- Yangi sozlamalarda yaratilgan choraklar `autoCalendar=true`: rejalashtirilgan / joriy / yopilgan ko‘rinishi **Asia/Tashkent** sanasidan hisoblanadi. Eski qo‘lda boshqarilgan choraklar o‘z holatini saqlaydi; migratsiya ularni yashirincha ochmaydi yoki yakunlamaydi.
- Sana tugashi bilan odatiy baho/davomat yozish yopiladi. Sananing tugashi jurnal natijalarini yakunlash/finalizatsiya qilishdan alohida. Yakunlangan natijalar va formula manbalari o‘zgarishsiz saqlanadi.
- Yangi chorak jurnalini qayta ochish: faqat direktor, sabab, aynan shu chorak, kelajakdagi tugash vaqti (ko‘pi bilan 24 soat), versiya va audit. Muddat tugaganda ruxsat yopiladi. Darsga berilgan vakolat va **20:00** cheklovi o‘z kuchida; chorakni ochish barcha ustozlarga cheksiz yozish ruxsati bermaydi. Yopilgan yil ochilmaydi.

## Fanlar va xonalar

Fan holati: Faol / Rejada / Arxivlangan. Haftalik soatlar Fan rejasida qoladi. Kod nomdan bir marta avtomatik yaratiladi:

| Nom | Kod |
| --- | --- |
| Matematika | `matem` |
| Ona tili | `ona_til` |
| Jahon tarixi va madaniyati | `jah_tar` |
| O‘qish / Ўқиш | `oqish` |

Bir so‘zdan 5 harf, birinchi ikki so‘zdan 3+3 harf; qisqa so‘z boricha olinadi. Kirill lotinga o‘giriladi, apostroflar olib tashlanadi. Takrorlansa 2, 3… qo‘shiladi. Taklif rezerv emas: yakuniy kod saqlash paytida tanlanadi.

Xona: nom, avtomatik kod, musbat butun sig‘im, Dars / Kompyuter / Laboratoriya / Sport / Boshqa turi, joriy faol yilga tegishli ixtiyoriy sinf, Faol / Ta’mirda / Rejada holati. Eski arxiv holati ham saqlanadi.

| Nom | Kod |
| --- | --- |
| 101-xona | `room101` |
| 7-D sinf xonasi | `room7d` |
| Sport zal | `sport_zal` |

Faol bo‘lmagan xonaga yangi jadval tuzib bo‘lmaydi. Sig‘im yetishmasa saqlash aniq sabab bilan rad etiladi. Ishlatilayotgan xona/fan holatini o‘zgartirish avval mavjud bog‘lanishlar va kelajak darslarini tekshiradi. O‘tgan yillardagi sinf-xona tarixi avtomatik uzilmaydi. Bir xonaga avval bir nechta sinf biriktirilgan bo‘lsa, bu bog‘lanishlar Sinflar bo‘limida boshqariladi. Ishlatilgan katalog yozuvi o‘chirilmaydi; ishlatilmagan yozuv kod va sabab bilan tasdiqlanib o‘chirilishi mumkin.

## Fan va xona Excel importi

Fan va xona jadvalida Ko‘rish, Tahrirlash va O‘chirish ikonlari to‘g‘ridan-to‘g‘ri ko‘rinadi. Ishlatilgan yozuvni o‘chirish himoyasi saqlanadi. “Excel’dan import” bosilganda shu sahifa pastidagi import paneli ochilib, unga skroll qilinadi. Fayl tanlash yoki tashlash, shablon olish, qatorlarni oldindan ko‘rish, xatolarni `.xlsx` qilib olish, bekor qilish va tasdiqlash ishlaydi. Qatorlar 25 tadan sahifalanadi; panel telefon ekraniga moslashadi.

| Fan shabloni | Qoidasi |
| --- | --- |
| Fan nomi | majburiy, 100 belgigacha |
| Holati | faol / rejada / arxivlangan; bo‘sh bo‘lsa faol |

| Xona shabloni | Qoidasi |
| --- | --- |
| Xona nomi | majburiy, 100 belgigacha |
| Xona sig‘imi | ixtiyoriy, 1–5000 orasidagi butun son; **bo‘sh bo‘lsa 24** |
| Xona turi | dars xona / kompyuter xona / laboratoriya / sport xonasi / boshqa |
| Biriktirilgan sinf | ixtiyoriy, faol o‘quv yilidagi faol sinf kodi; bo‘sh qolishi mumkin |
| Holati | faol / tamirda / rejada / arxivlangan; bo‘sh bo‘lsa faol |

Kod ustuni yo‘q: server kodni avvalgi qoidalar bilan yaratadi, band bo‘lsa 2, 3… qo‘shadi. Nom registr, apostrof va kirill/lotin bo‘yicha normallashtiriladi; shu nom bazada yoki faylda avval uchrasa mavjud deb o‘tkaziladi. Mavjud yozuvga hech qanday holat, sig‘im yoki sinf o‘zgarishi qo‘llanmaydi.

Katalog importi foydalanuvchi bergan dizaynga muvofiq **faqat yangi va to‘g‘ri qatorlarni** qo‘shadi; mavjud va xatoli qatorlar qo‘shilmaydi. Tasdiqlash tugmasida qo‘shiladigan aniq son chiqadi. Bu istisno o‘quvchi, o‘qituvchi, guruh va jadval importining avvalgi “hamma qator to‘g‘ri bo‘lsin” qoidasini o‘zgartirmaydi. Xatoli kataklar hech qachon biznes bazasiga yozilmaydi.

Sinf biriktirish faqat faol xonaga, sinf sig‘imidan kam bo‘lmagan sig‘im bilan bajariladi. Sinf avval boshqa xonaga biriktirilgan yoki bir faylda ikki yangi xonaga berilgan bo‘lsa qator xato bo‘ladi; mavjud/historik bog‘lanish yashirincha almashtirilmaydi. Faol yil bo‘lmasa sinfsiz xonalar importi ishlaydi, sinf berilgan qator xato bo‘ladi.

Import faqat direktor uchun: `/imports/catalog/subjects/*` va `/imports/catalog/rooms/*`. Faqat server shablonidagi `.xlsx`, 5 MiB va 5000 qatorgacha. Mavjud qat’iy ZIP/XML parseri (5 soniya/128 MiB), formula/makros/tashqi havola/yashirin tarkib cheklovlari saqlanadi. Barcha kataklar matn; sig‘im soni ham shablonning matn formatidagi katagiga yoziladi. Xato eksporti ham aniq matn kataklaridan tuziladi.

Preview AES-GCM bilan alohida katalog kontekstida shifrlanadi va actor/sessiya/maktab/turga bog‘lanadi; 30 daqiqa amal qiladi. Original fayl saqlanmaydi, buffer tozalanadi. Bekor qilish/yakunlashda preview o‘chiriladi; eskirgan ishlar tozalanadi. Bir xodimga bitta, umumiy ikki tekshiruv, 15 daqiqada beshta upload chegarasi boshqa importlar bilan birga ishlaydi. Katalogdagi 20 000 dan ortiq yozuv yoki 10 000 dan ortiq faol sinf uchun bu importning nazoratli hajm chegarasi bor.

Tasdiqlash serverda saqlangan qatorlarni qayta tekshiradi. Kod bandligi, mavjud nom, faol yil yoki sinf versiyasi o‘zgarsa yangi preview talab qilinadi. Bir importni takror tasdiqlash idempotent; boshqa preview bilan ayni yozuvni qayta yaratish rad etiladi. Yangi katalog yozuvlari, ixtiyoriy sinf biriktirishlari, import holati va zarur audit bitta tranzaksiyada saqlanadi. Auditda import sonlari va yaratilgan yozuv/bog‘lanish IDlari bor; to‘liq Excel va raw kataklar yo‘q.

## Moslik va xavfsizlik

- Eski kodlar, IDlar, baholar, sinf va jadval tarixi o‘zgartirilmaydi. Avvalgi kattaroq brend matnlari migratsiyada kesilmaydi; keyingi saqlashda yangi chegaralarga moslashtiriladi.
- Yangi `/settings/*` yozish DTOlari qo‘lda kod, maktab/egalik/rol maydonlarini qabul qilmaydi. Oldingi `/academic/*` katalog yaratish APIlari mavjud integratsiyalar uchun saqlangan, lekin kodni tahrirlash ikkala API va baza huquqlarida ham yopilgan. Kodning katta/kichik harf bilan takrorlanishi bazada ham taqiqlangan; o‘qituvchi importi harf registrini moslashtiradi.
- Yozishdan oldin direktor, maktab va sessiya qayta tekshiriladi, CSRF talab qilinadi. Parallel sozlamalar maktab yozuvi bilan ketma-ketlashtiriladi. Versiyalar eskirgan shaklni qayta saqlashdan himoya qiladi.
- Saqlash va audit atomar. Logo baytlari auditga kirmaydi, faqat nomlar/rang/holat va logo borligi qayd qilinadi. Auditni tahrirlash yoki o‘chirish huquqi qo‘shilmaydi.

## Yangilash (Windows CMD)

PR merge qilingach, dastur ishlayotgan terminalda Ctrl+C, so‘ng:

```cmd
git checkout main
git pull --ff-only origin main
npm ci
npm run db:migrate
npm run dev
```

Brauzerda Ctrl+F5. `db:migrate` yangi ustun, indeks va himoyalarni qo‘shadi; reset/seed bajarilmaydi. Ushbu vazifa uchun ilovaning mavjud bazasini tozalash kerak emas.
