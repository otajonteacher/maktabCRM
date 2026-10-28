# Asosiy dars jadvali

`Dars jadvali → Asosiy dars jadvali` sahifasi haftalik shablonni boshqaradi.
Sinf, o‘qituvchi, xona va butun maktabning bir kunlik ko‘rinishi bitta qoralamani
ko‘rsatadi. Namunaviy rasmlardagi hisoblagichlar haqiqiy maktab qiymatlari bilan
almashtiriladi; ko‘rsatilgan sinf va fanlar bazadan olinadi.

## Tayyorlash va ishlash

1. Faol yil, choraklar, sinflar, fan rejasi, malakali o‘qituvchi va xonalarni tayyorlang.
2. **Dars vaqtlari** sahifasida ikki smena vaqtlarini hisoblang yoki qo‘lda kiriting.
   Birinchi smena va to‘liq kun sinflari bir xil vaqtlarni ishlatadi. Tanaffus
   keyingi dars boshlanishidan hisoblanadi; katta tanaffus sariq bilan ajratiladi.
   Saqlashda kuchga kirish sanasi, sabab va barcha kunlarga bir xil qo‘llash tasdig‘i kerak.
3. O‘ngdagi **Fan rejasi (haftalik soat)** panelida fan nomini bosib, soatini belgilang.
   Avvalgi bazada bu maydon bo‘lmagan: migratsiya **0 = belgilanmagan** saqlaydi,
   taxminiy 3/5 soat yoki namunadagi raqamlarni bazaga kiritmaydi. Guruh bloki
   uchun barcha manba sinflarning haftalik soati birga belgilanadi.
4. Bo‘sh katakdagi **+**, fan blokini yoki darsni sudrash, yoxud kartani ochish
   orqali dars joylashtiring. Dialogda kun/dars raqami va har bir guruh xonasi bor.
   O‘qituvchi fan rejasi yoki guruhdagi amaldagi biriktiruvdan olinadi.
5. **Saqlash** qoralamani saqlaydi. Saqlanmagan o‘zgarishlar alohida sanaladi;
   sahifani tark etishda yo‘qolishdan ogohlantirish bor. Qoralama kabinetlarga chiqmaydi.
6. **Nashr etish** joriy sinf yoki butun maktab uchun ishlaydi. Daraja guruhi
   orqali bog‘langan sinflar avtomatik birga qamrab olinadi. Kuchga kirish sanasi
   va sabab majburiy. Kerakli soat to‘liq bo‘lmasa yoki konflikt bo‘lsa, nashr to‘xtaydi.
7. **Chop etish** orqali brauzerda chop eting yoki PDF sifatida saqlang.
   **Excel eksport** saqlangan qoralama/nashrni holat belgisi bilan chiqaradi.

**Batafsil vositalar** eski import, kunlar/sinflar uchun alohida tanaffus profillari,
chorakdan nusxa olish va tarixiy qoidalarni ko‘rish uchun saqlangan. Umumiy ikki
smenali tahrir alohida sinf profilini yashirin almashtirmaydi: shunday profil
bo‘lsa, avval uni batafsil vositalarda moslash talab qilinadi.

## Avtomatik tuzish

- Butun maktab, tanlangan sinflar yoki faqat bo‘sh joylar tanlanadi.
- Chorak yoki butun yil tanlanadi. Butun yil nashri mavjud choraklarga bo‘linadi;
  yangi darslar choraksiz qoida sifatida yaratilmaydi.
- Kunlik limit, bir fan kuniga ko‘pi bilan ikki marta va qo‘lda joylanganlarni
  saqlash tanlanadi. Guruhlarni bir vaqtda o‘qitish, xona turi/sig‘imi va belgilangan
  dam kunlari yumshatilmaydi. Oynalarni kamaytirish va murakkab fanlarni 2–4-darsga
  qo‘yish afzallik sifatida hisoblanadi.
- Qidiruv cheklangan bir necha urinish bilan ishlaydi; matematik eng yaxshi
  yechimni kafolatlamaydi. Joy topilmagan darsning sababi ko‘rsatiladi; soat yoki
  konflikt ko‘rsatkichlari muvaffaqiyat uchun soxtalashtirilmaydi.
- Natija oldindan ko‘riladi va **Qoralamaga qo‘llash** bilan qabul qilinadi.
  Avtomatik hisoblashning o‘zi nashr yoki amaldagi jadvalni o‘zgartirmaydi.

## Qoidalar va tarix

Sinf guruhi va daraja guruhi bitta blok: har ichki guruhda o‘z o‘qituvchisi va
xonasi bor, barcha manba sinflarda haqiqiy vaqt bir xil. Bir o‘qituvchi yoki xona
blokning ikki guruhida takrorlanmaydi. Informatika/dasturlash uchun kompyuter
xonasi, jismoniy tarbiya uchun sport xonasi talab qilinadi. Boshqa fanlarga ham
xona turi va o‘qituvchiga dam kunlari sozlanadi.

Saqlashda darslar, soatlar, manbalar, o‘qituvchi, xona va kesishadigan haqiqiy
daqiqalar serverda tekshiriladi. Nashr paytida barchasi qayta tekshiriladi;
tanlovdan tashqarida qoladigan amaldagi darslar bilan konflikt ham rad etiladi.
PostgreSQLning mavjud FK/tarix/to‘qnashuv cheklovlari saqlangan. Yangi xona,
dam kuni va belgilangan haftalik soatning yuqori chegarasi eski import/qo‘lda
dars qo‘shish yo‘llarida ham tekshiriladi.

Nashrda oldingi qoidalar tanlangan sanadan yakunlanadi, yangi qoidalar qo‘shiladi.
Oldingi `ScheduleLesson`, jurnal yozuvlari va nashr nusxasi o‘chirilmaydi.
Qoralama versiyasi va amaldagi jadval izi solishtiriladi: boshqa xodim o‘zgartirgan
bo‘lsa, ko‘r-ko‘rona ustiga yozish o‘rniga yangilash talab qilinadi.

Nashr, eski davrni yopish va audit bitta tranzaksiyada. Audit yoki boshqa
tekshiruv xatosida hammasi ortga qaytadi. Takroriy/parallel nashr yangi dublikat
yaratmaydi. Saqlangan nashr tarixini runtime foydalanuvchisi o‘zgartira/o‘chira olmaydi.

## Vakolat va maxfiylik

| Rol | Ruxsat |
| --- | --- |
| Direktor / administrator | Qoralama, soat, qoida, avtomatik tuzish, vaqtlar, nashr, eksport |
| Amaldagi vakolatli zavuch | `ASSISTANT` akkaunti amaldagi `OIBDO` yoki `MMIBDO` profiliga bog‘langan bo‘lsa shu boshqaruv |
| O‘qituvchi | Faqat o‘zining nashr etilgan darslari; boshqaruv qoralamasi yo‘q |
| Ota-ona | Faqat amaldagi bog‘langan farzand sinfi va uning guruh darslari |
| O‘quvchi | Faqat o‘z sinfi va biriktirilgan guruh darslari |
| Buxgalter / boshqa yordamchi | Jadval boshqaruvi berilmaydi |

Huquq DTO va hisoblashdan oldin tekshiriladi, tranzaksiyada joriy sessiya,
maktab va vakolat yana tekshiriladi. Zavuch ta’tilga chiqsa huquqi darhol yopiladi.
Qoralama, qidiruv yoki dars ma’lumotlari `localStorage`ga yozilmaydi. Calendar
javoblari telefon, tug‘ilgan sana, parol yoki sessiya qiymatlarini qaytarmaydi.
Ota-ona boshqa farzand IDsi bilan o‘z qamrovini kengaytira olmaydi.

## Yangilash

Dasturni to‘xtatib, PR merge qilingandan keyin:

```bash
git switch main
git pull origin main
npm run db:migrate
npm run dev
```

Dependency o‘zgarmagan; `npm ci` talab qilinmaydi. Migratsiya yangi qoralama,
nashr tarixi, qoida jadvallari va haftalik soat maydonini yaratadi. Haqiqiy maktab
bazasida bu muhitdan migratsiya bajarilmaydi.

**Dars almashtirish (Zamena)** bu bosqichda yaratilmagan: menyuda keyingi bosqich
sifatida belgilangan. Bir kunlik almashtirishni asosiy haftalik qoidani o‘zgartirish
bilan aralashtirmang.
