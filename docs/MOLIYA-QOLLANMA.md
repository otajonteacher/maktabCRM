# Moliya bo‘limi qo‘llanmasi

## Dastlabki sozlash

1. Direktor **Moliya → Tariflar va chegirmalar** menyusida xizmat yaratsin: masalan, `TUITION` — “Asosiy o‘qish”.
2. Xizmatga oylik tarif va qaysi oydan ishlashini kiritsin. Masalan, 2026-09 dan 2 000 000 UZS. Narx o‘zgarsa yangi tarif versiyasi yaratiladi; shu oyning o‘zida ham tuzatish mumkin. Chiqarilgan hisoblar qayta yozilmaydi, eski narxdagi qoralama esa qayta tayyorlanishi kerak.
3. Umumiy oxirgi to‘lov kunini tekshirsin. Standart — 5-kun. Oy qisqa bo‘lsa, oyning oxirgi kuni olinadi. Keyingi kun 00:00 dan, **Asia/Tashkent** vaqtida, to‘lanmagan qism muddati o‘tgan qarzdir.
4. Zarur buxgalter akkauntlarini yaratsin. Buxgalter va direktor kirishda TOTP sozlaydi. Yordamchining ko‘rish, kundalik yozish va eksport huquqlari alohida beriladi; yakuniy tasdiqlash huquqi berilmaydi.
5. O‘quvchi vasiylari orasida faol, moliyaviy ruxsati tasdiqlangan to‘lovchi bo‘lishi kerak. Vasiylikning o‘zi avtomatik moliyaviy kirish bermaydi.

## Shartnoma va oylik hisob

**Shartnomalar va hisoblar → Shartnoma yaratish**: o‘quvchi, o‘quv yili, to‘lovchi, xizmatlar va **to‘lanadigan oylar**ni tanlang. Yozgi oylar avtomatik qo‘shilmaydi. Direktor individual to‘lov kunini ham belgilashi mumkin.

Bir o‘quvchining bir xizmat/oyiga ikkita faol shartnoma bo‘lishi mumkin emas. Shartnomani tugatish eski qarz va to‘lovlarni o‘chirmaydi. Tahrirlash yangi versiya yaratadi; chiqarilgan hisobni o‘zgartirish uchun alohida asosli tuzatish kerak.

**Shartnomalar** ichida kerakli hisob oyini tanlang, o‘sha oy to‘lanadigan shartnomalarni belgilang va qoralama tayyorlang. API bir amalda 100 tagacha shartnomani qabul qiladi; ekran sahifasida 50 tagacha yozuv turadi. Katta ro‘yxatda keyingi sahifalarni ham ishlang.

**Hisoblar** ichida oy, o‘quvchi, xizmat summasi, chegirma va to‘lov muddatini tekshiring. Qoralamalar chiqarilmaguncha qarzga kirmaydi. Tekshirilgan qoralamalarni belgilang va **hisoblarni chiqaring**. Tarif/siyosat o‘zgargani uchun qoralama eskirsa, avval uni yangidan tayyorlang. Keraksiz qoralamani direktor tasdig‘i bilan bekor qilish mumkin.

## Individual chegirma

O‘quvchi hisobidagi shartnomadan **Chegirma** ochiladi. Foiz yoki aniq summa, boshlanish va oxirgi oy, sabab yoziladi. Oxirgi oy ham chegirmaga kiradi. 100% chegirma bepul xizmatga teng; manfiy hisob yaratilmaydi.

Bir shartnoma/xizmatda bir vaqtning o‘zida bitta faol chegirma bo‘ladi. Amaldagi chegirmani tahrirlash yoki tugatish ham direktor tasdig‘ini talab qiladi. Chegirma chiqarilgan hisobni yashirincha o‘zgartirmaydi; kerak bo‘lsa hisob summasi alohida tuzatiladi.

## To‘lov va avans

**To‘lov qabul qilish**da o‘quvchi, haqiqiy kelgan summa, to‘lovchi, sana va usulni yozing. Bank/terminalda hujjat/reference kerak. To‘lov hozircha qo‘lda qayd etiladi; platforma bankdan pul yechmaydi yoki o‘tkazmaydi.

**Eng eski qarzga tavsiya** tugmasi ko‘rsatilgan qarzli hisoblarga summa taklif qiladi. Taqsimotni tekshirib saqlang. Tanlangan hisoblar va taqsimlanmagan qoldiq birga ko‘rinadi. Taqsimlanmagan pul **avans** bo‘lib qoladi. Keyin o‘quvchi hisobidan avansni chiqarilgan hisobga taqsimlash mumkin. Faqat ko‘rsatilgan dastlabki 50 hisob uchun tavsiya beriladi; eski hisoblar keyingi sahifalarda ochiladi.

Pul kelib tushgani tekshirilmagan bo‘lsa “tasdiqlangan to‘lov” belgisini olib, qoralama saqlang. Qoralama tushumga kirmaydi va kvitansiya bermaydi. Keyin uni tasdiqlang yoki bekor qiling. Qoralama tasdiqlangach pul avansga tushadi; zarur taqsimotni alohida bajaring.

Javob kelmasa interfeys yangi pul amallarini bloklaydi. **Ayni so‘rovni qayta yuborish** orqali o‘sha kalit/mazmun bilan tekshiring. Yangi to‘lov yaratish yoki sahifani majburan yopish dublikat xavfini oshiradi. Tasdiq kelmaguncha “saqlandi” deb hisoblamang.

Ichki PDF kvitansiya himoyalangan API orqali olinadi. Bekor/qaytarilgan to‘lov kvitansiyasi tegishli holatni ko‘rsatadi. **Bu fiskal chek emas.**

### Misol

2 000 000 UZS tarifga 10% chegirma → 1 800 000 UZS hisob.

| Amal | Qarz | Avans |
|---|---:|---:|
| Hisob chiqarildi | 1 800 000 | 0 |
| 1 000 000 to‘landi va taqsimlandi | 800 000 | 0 |
| Yana 1 000 000 to‘landi, 800 000 taqsimlandi | 0 | 200 000 |
| Oxirgi to‘lov xato yozuv deb bekor qilindi | 800 000 | 0 |

## Tuzatish, bekor qilish va qaytarish

- **Hisobni tuzatish:** kamaytirish/oshirish summasi va sabab. Ortiqcha to‘langan qism avansga qaytadi. Dastlabki hisob saqlanadi.
- **Hisobni bekor qilish:** qarz olib tashlanadi, taqsimlangan pul avansga qaytadi. Bu pulni mijozga qaytarish emas.
- **Xato to‘lovni bekor qilish:** asl to‘lovga bog‘langan qarshi yozuv. Yopilgan qarz qayta ochilishi mumkin. Haqiqiy pul qaytarildi degani emas. Oldin pul qaytarilgan to‘lovni bu usulda bekor qilib bo‘lmaydi.
- **Pul qaytarish:** alohida summa va sababli so‘rov → direktor tasdig‘i → pul amalda qaytarilgach usul va hujjat/reference bilan bajarilishini qayd etish. Tasdiqning o‘zi pul qaytganini bildirmaydi. To‘langan qarzga taqsimlangan pul qaytarilsa, qarz qayta ochiladi. Kerakli hisob kamaytirishini alohida tasdiqlang.

Buxgalter/yordamchi taklif yuboradi; yakuniy tasdiqni **faqat direktor** beradi. Bajarishda joriy qoldiq qayta tekshiriladi. Bir nechta tasdiq bo‘lsa ham asl manbaning qaytariladigan summasidan oshib ketib bo‘lmaydi.

## Dastlabki qoldiq va davr yakuni

Eski tizimdan o‘tishda har bir o‘quvchi uchun boshlang‘ich qarz va avansni boshqa moliyaviy yozuvlardan **oldin**, bir marta kiriting. Bu soxta yangi tushum sifatida hisoblanmaydi.

Direktor oyni yopishdan oldin qoralama hisoblarni hal qiladi va qoldiqlarni tekshiradi. Yopish paytida davr oxirigacha qarz/avans, jami sof tushum va operatsiyalar soni nusxasi saqlanadi. Yopilgan davrga yoki undan oldingi sanaga pul yozish bloklanadi. Tuzatish uchun avval eng keyingi yopiq davrdan boshlab sabab bilan qayta oching, so‘ng qayta yoping.

Umumiy ko‘rinishda **oy hisoblari va oy sof tushumi** tanlangan oyga, **jami qarz va avans** esa joriy qoldiqqa tegishli. Yopilgan davr nusxasi hisobotda alohida ko‘rinadi. Qarz akademik jurnal va davomatni bloklamaydi.

## Hozirgi qamrov

Raqamli shartnoma shartlari va versiyalari saqlanadi. Imzolangan shartnoma faylini yuklash, onlayn to‘lov provayderi, fiskal chek va tashqi buxgalteriya integratsiyasi ushbu versiyada yo‘q. Hisob eksporti ruxsatli **joriy sahifa — 50 tagacha o‘quvchi** uchun XLSX beradi; butun maktab eksporti deb ko‘rsatilmaydi.
