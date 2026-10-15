# Guruhlarga 5 000 o‘quvchini biriktirish unumdorligi

2026-10-15. Vazifa avvalgi o‘quvchi yaratish importidan alohida:
bu oqim mavjud o‘quvchilarni sxemadagi guruhlarga biriktiradi.
Interfeys va 5 ustunli Excel v2 shartnomasi o‘zgartirilmagan.

## O‘lchangan sabablar

Faqat lokal, alohida TEST bazasi va sun’iy ma’lumot ishlatildi.

- Dastlabki hajm sinovida confirm **8 960 ms**, shundan Prisma
  `groupMember.createMany` **8 049 ms** bo‘ldi. Oldingi tekshiruvlarda
  ayni oqim P2028/10 soniyalik limit bilan rad etilgan.
- Rollback bilan `EXPLAIN ANALYZE`: 5 000 INSERT migrator rolida
  **2 609 ms**. Bu API vaqti emas; so‘rov tayyorlash, upload, preview,
  confirm validatsiyasi va auditni o‘z ichiga olmaydi.
- Xuddi shunday parametrli JSON INSERT runtime rolida **3 991 ms**,
  shundan `group_member_version` **1 554 ms / 5 000 chaqiruv**.
  Migrator bilan o‘lchov **2 571 ms**, versiya triggeri **853 ms**.
  Har bir a’zolik uchun bir xil guruh qayta UPDATE qilinardi.
- Faqat parametrlarni paketlash yetarli bo‘lmadi: keyingi API sinovida
  **13 644 ms / P2028** kuzatildi. Bu natija yashirilmadi; qolgan
  takroriy versiya yangilashlari ham kamaytirildi.

## O‘zgarishlar

`GroupService.insertMembers` server tekshirgan ID va davrlarni bitta
parametrli JSON INSERT bilan yuboradi. Maktab IDsi JSONdan olinmaydi;
alohida server parametri sifatida qo‘llanadi. Bitta SQL statement
sig‘im va jadval tekshiruvlariga barcha yangi qatorlarni birga ko‘rsatadi.
`unchanged` qatorlar yozilmaydi. Bo‘sh paket INSERT bajarmaydi.

Validatsiyadagi bugungi sana bir marta hisoblanadi. Guruh kodlari
versiyalarni so‘rashdan oldin takrorsiz qilinadi; `checkedHash` uchun
guruhlar avvalgidek ID bo‘yicha saralanadi. Manbalar, F.I.Sh., davrlar,
o‘qituvchi qamrovi va hash confirm tranzaksiyasida qayta tekshiriladi.

018 migratsiya faqat guruh a’zoligining **versiya yangilash triggerini**
almashtiradi. INSERT va UPDATE transition table orqali har bir maktab/guruh
uchun o‘zgargan qatorlar sanaladi; guruh versiyasiga aynan shu son qo‘shiladi.
Masalan, 500 yangi a’zo versiyani avvalgidek 500 ga oshiradi, biroq bitta
UPDATE bilan. Yopilgan a’zolik UPDATElari ham shu tartibda hisoblanadi.
Nol qatorlik statement hech bir guruh versiyasini o‘zgartirmaydi.
O‘qituvchi biriktirishning eski versiya triggeri saqlangan.

## Umumiy tekshiruvda aniqlangan o‘quvchi hisoblagichi xarajati

Birinchi umumiy tekshiruvda 309 ta funksional/xavfsizlik testi va
5 000 o‘qituvchi hajm sinovi o‘tdi. Biroq avval tuzatilgan 5 000 yangi
o‘quvchini yaratish confirmi 500 bilan rad etilib, runner to‘xtadi.
Alohida diagnostik qayta tekshiruv o‘tdi, lekin confirm **8 082 ms**,
shundan `import_student_batch` **5 520 ms** bo‘ldi. Bu hali yetarli
vaqt zaxirasi bermasdi; natija muvaffaqiyat sifatida yashirilmadi.

019 migratsiya mavjud `student_number_guard`ning hisoblagich ishini
kamaytiradi. Ishonchli import uchun raqam oralig‘i avval ajratilganda,
har bir qator endi counterga yana INSERT va UPDATE urinmaydi: bitta
indeksli mavjudlik tekshiruvidan o‘tadi. Tarixiy raqamni migrator tiklasa,
counter faqat kerak bo‘lsa yuqoriga siljiydi. Birinchi/parallel qo‘lda
yaratishda bitta atomar UPSERT mavjud NUMERIC counterni davom ettiradi.
Student ID/raqam/maktab immutability, counter diapazoni, rolni tekshiruvchi
alohida invoker trigger, batch funksiyaning receipt/actor/session/template
tekshiruvlari va barcha ACLlar saqlangan; eski migratsiyalar o‘zgartirilmagan.

Raqamlar bo‘yicha mavjud **15/15** test o‘tdi: 528 tarixiy/inaktiv
profil, maxsus raqamlar, 30 parallel INSERT, qo‘lda/import umumiy counteri,
yozib yuborilgan raqam/tamperingni rad etish, dublikat/replay, 2^53 dan katta
aniq NUMERIC arifmetikasi, yetishmagan receipt/begona kontekst va rollback.

018–019 bilan ketma-ket alohida yangi jarayonlarda uchta hajm sinovi
o‘tdi: 5 000 yangi o‘quvchi/vasiy + 200 qabul confirmi **3 876 ms**,
5 000 guruh biriktirish confirmi **1 910 ms**, 720 darsli chorak nusxalash.
Vaqtlar faqat lokal fixture o‘lchovi; test yoki server limitlari oshirilmadi.

## Saqlangan himoyalar

- Direktor, sessiya, revocation, CSRF/Origin, maktab/import ownership,
  expiry, AES-GCM preview va manba/hash tekshiruvlari saqlangan.
- 10 soniyalik atomar tranzaksiya, 5 soniyalik/128 MB parser,
  fayl/arxiv/qator cheklovlari va test runner timeoutlari oshirilmagan.
- `group_member_validate`, `scheme_child_member`, foreign keylar,
  overlap exclusion, statement sig‘im guardi va jadval to‘qnashuvi
  tekshiruvi saqlangan. Himoya guardlari chetlab o‘tilmagan.
- Yangi versiya funksiyasi SECURITY INVOKER; `search_path=pg_catalog`,
  yoziladigan jadval `public."TeachingGroup"` bilan aniq ko‘rsatilgan.
  PUBLIC uchun EXECUTE bekor qilingan. Yangi runtime grant yoki
  SECURITY DEFINER kirish nuqtasi qo‘shilmagan.
- Guruh versiyalari, biriktirishlar, import yakuni va counts-only audit
  avvalgi bitta tranzaksiyada. Xatoda barcha o‘zgarishlar qaytariladi.
- Asl fayl, kontaktlar, SQL payload va sessiya qiymatlari oddiy log/auditga
  qo‘shilmagan. Profiling helperlari Gitga kiritilmaydi.

## Maqsadli tekshiruvlar

Versiya tuzatishidan keyingi 5 000 qatorli hajm sinovi o‘tdi:
diagnostik confirm tranzaksiyasi **2 155 ms**, INSERT **1 459 ms**.
Bu lokal natija, har qanday production server uchun kafolat emas.

Yangi uchta integratsion test va mavjud statement sig‘imi testi — **4/4**:

1. Ko‘p guruhda manba/enrollment/davrlar, aniq per-row versiya deltalari,
   idempotent confirm va qayta import, o‘zgarmagan a’zoliklar, counts-only audit;
   ommaviy yopish UPDATElari va nol qatorlik UPDATE versiyalari.
2. Validatsiyadan keyin paketning keyingi qatoriga noto‘g‘ri enrollment
   berilganda hech qanday qisman a’zolik/versiya/audit qolmasligi,
   xavfsiz xato va to‘g‘ri qayta urinish.
3. API validatsiyasidan keyin sig‘im kamaytirilganda DB guardi butun
   paketni rad etishi; sig‘imning o‘zi ham rollback bo‘lishi.
4. Ilovani chetlab to‘g‘ridan-to‘g‘ri runtime batch ham ortiqcha sig‘imni
   yoza olmasligi va guruh versiyalari o‘zgarmasligi.

Lokal DEV migratsiyasidan oldin/keyin mavjud maktab/yil/sinf, o‘quvchi,
kontakt/vasiy, guruh/a’zolik/o‘qituvchi/reja, jadval/chorak, import/preview,
raqam hisoblagichi/receipt va audit yozuvlari to‘liq maydonlarning
hash/soni bilan solishtirildi: **o‘zgarmagan**. Bu production deploy
yoki haqiqiy maktab bazasi bilan sinov o‘tkazildi degani emas.
Bu solishtirish 018 uchun ham, keyin 019 uchun ham o‘tkazildi. TEST va
DEV kataloglarida invoker/owner/search_path/ACL, ikkita statement triggeri
hamda saqlangan manba/sig‘im/jadval/o‘qituvchi triggerlari tekshirildi.
Student input guardi, raqam/counterga berilmagan runtime huquqlari,
batch funksiyasi va migrator rolining ajratilishi ham qayta tekshirildi.

## Yakuniy umumiy tekshiruv

- `npm test`: **313/313**, 5 ketma-ket bosqich; hech bir test bajarilmay
  qolmagan. Asosiy functional/security bosqichi 309 ta, qolgan 4 tasi
  har biri yangi jarayondagi o‘qituvchi/o‘quvchi/guruh/chorak hajm sinovlari.
- Shu yakuniy yugurishda o‘quvchi confirmi **3 129 ms**, guruh confirmi
  **3 744 ms**. Tayyorlash, upload va confirm bilan butun test vaqti
  confirm tranzaksiyasi/HTTP vaqtiga teng ko‘rsatkich emas.
- `npm test` ichidagi Prisma generate va API build o‘tdi;
  `npm run build -w @maktabcrm/web` ham o‘tdi.
- `npm run typecheck --workspaces`: API va web **o‘tdi**.
- `npm audit --audit-level=high`: **0 zaiflik**; paket/lockfile o‘zgarmagan.
- `git diff --check`: o‘tdi. Interfeys kodi o‘zgarmagan; yangi interaktiv
  brauzer sinovi bajarilmadi.

Oldingi muvaffaqiyatsiz urinishlar yuqorida tarixiy diagnostika sifatida
qoldirilgan; yakuniy muvaffaqiyat shu oxirgi to‘liq yugurishga tegishli.

## Qo‘llash

Review/merge va mavjud zaxira/deploy tartibidan so‘ng
`npm run db:migrate` bilan 018–019 migratsiyalarini qo‘llang. So‘ng yangi API
build/start yoki lokal `npm run dev` ishlatiladi. Excel shablonini
almashtirish talab qilinmaydi. Production deploy bu vazifada bajarilmaydi.
