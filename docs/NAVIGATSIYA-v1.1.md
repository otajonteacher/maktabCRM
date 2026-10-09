# MaktabCRM — rollar bo‘yicha navigatsiya

**Versiya:** v1.1, 2026-10-08.

**Holat:** 2026-10-08 buyurtmachi navigatsiya ro‘yxatini ma’qulladi; vizual dizayn keyingi bosqichda kelishiladi.

**Asosiy hujjat:** [TZ v1.1](TZ-v1.1.md), 27.3–27.5-bo‘limlar.

**Qisqa mazmun:** direktor uchun to‘liq katalog 18 band, MVPda 13 band. Boshqa rollarda bandlar permission va faol modulga qarab kamayadi. Shaxsiy profil/til/bildirishnoma yuqori panelda; Maktab sozlamalari alohida.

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
