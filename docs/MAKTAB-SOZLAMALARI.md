# Maktab sozlamalari: kelishilgan tartib

Umumiy ma’lumotlar (Brend), O‘quv yillari, Choraklar, Fanlar va Xonalar foydalanuvchi yuborgan beshta namuna asosida tuzildi. Aloqa, Rekvizitlar va Mintaqaviy tablari oxirgi kelishuvga ko‘ra olib tashlangan. Mavjud tayyorlik tekshiruvlari, dars vaqti tartibi va baholash siyosatiga havolalar saqlanadi. Jadval va shakllar haqiqiy API ma’lumotlarini ko‘rsatadi; jonli kirish/kvitansiya ko‘rinishi namuna deb belgilanadi.

## Brend

- Maktab nomi: majburiy, 80 belgi. Qisqa nom: 20 belgi, to‘liq nomdan dastlabki taklif; qo‘lda o‘zgartirish mumkin. Shior: ixtiyoriy, 70 belgi.
- Kvadrat va keng logo: har biri 1 MiB, ko‘pi bilan 4096×4096 va 16 million piksel. PNG/JPEG/WebP va cheklangan chizmalardan iborat SVG qabul qilinadi. Skript, tashqi resurs, entity/DOCTYPE, havola va murakkab faol SVG rad etiladi. Haqiqiy format tekshiriladi, workerda qayta kodlanib, metama’lumotsiz PNG saqlanadi. Worker va parallel yuklash chegaralari bor.
- Favicon kvadrat logodan 64×64 PNG bo‘ladi; logo yo‘q bo‘lsa faqat server yaratgan monogramma SVG ishlatiladi. Logolar ochiq fayl katalogiga yozilmaydi.
- Brend/tugma, menyu foni va aktiv element ranglari mustaqil saqlanadi. Standart menyu foni `#14213D`, aktiv element `#FCA311`; ikkalasi tayyor palitrada bor. To‘q/Och tanlovi faqat fonni standart to‘q/oq rangga o‘tkazadi; keyin istalgan HEX bilan almashtirish mumkin, aktiv rang saqlanadi. Har bir fonda yozuv kontrasti alohida hisoblanadi.
- HEX rang, tayyor palitra, logodan rang olish, To‘q/Och menyu, o‘qilishi uchun avtomatik yozuv rangi. Jonli ko‘rinish saqlashgacha boshqa foydalanuvchilarga ta’sir qilmaydi.
- Saqlangan nom, shior, logo va rang kirish sahifasi va direktor menyusiga ulanadi. Ichki to‘lov kvitansiyasi saqlangan keng/kvadrat logo, rang va shiorni ishlatadi. Boshqa rollarning mavjud kabinetlari ushbu vazifada qayta dizayn qilinmaydi.
- `/branding` va `/branding/logo` kirish sahifasi/favikon uchun ataylab ochiq, faqat yagona maktabning nomi va brend ma’lumotlarini beradi. Bu yo‘llarda maktab IDsi tanlanmaydi. Xodim, o‘quvchi, aloqa, rekvizit, sessiya, parol, hisob ma’lumotlari yoki boshqa fayllar berilmaydi. Javoblar `no-store`, rasmlar `nosniff`.

## O‘quv yili va chorak

- Yil nomi sanalardan taklif qilinadi. Boshlanish tugashdan oldin; yillar kesishmaydi; bitta faol yil.
- Mavjud **Qoralama → Faol → Yakunlangan → Arxivlangan** ketma-ketligi saqlanadi. Yangi yilni faollashtirish eski yilni jimgina arxivlamaydi: avval choraklar va fan/o‘qituvchi rejalari mavjud yakunlash tekshiruvlari orqali tugatiladi. Ishlatilgan yil o‘chirilmaydi.
- Yil va chorak jadvalida alohida Ko‘rish (faqat o‘qish), Tahrirlash va O‘chirish ikonlari bor. O‘chirish faqat ishlatilmagan, yakunlanmagan yozuv uchun: nom bilan tasdiq, sabab, versiya, direktor/sessiya/CSRF tekshiruvlari va atomar audit talab qilinadi. Bog‘langan joriy yoki tarixiy ma’lumot bo‘lsa, bazadagi RESTRICT/NO ACTION cheklovlari ham o‘chirishni rad etadi; hech qanday bog‘lanish uzilmaydi. Yakunlangan/arxivlangan yil yoki yakunlangan chorak bazada ham o‘chirilmaydi.
- Yangi chorakda birinchi bo‘sh tartib va `1-chorak`, `2-chorak` kabi nom taklif qilinadi. Saqlash, yilni almashtirish yoki o‘chirishdan keyin taklif yangilanadi; qo‘lda yozilgan nom tartib almashtirganda saqlanadi.
- Chorak tartibi 1–4, bir yilda takrorlanmaydi, sanalar yil ichida, o‘zaro kesishmaydi. Ta’til paytida joriy chorak bo‘lmasligi mumkin.
- Dars, imtihon va jurnal yozuvi umuman yo‘q chorak alohida sabab bilan yakunlanadi. Ma’lumoti bor chorak faqat elektron jurnalning odatiy tekshiruvlari orqali yakunlanadi.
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
