import {financeImports,financeKinds,financeVersion,financeSheets,FinanceImportKind} from "./finance-import-schema";
import { ZipFile } from "yazl";
import { worksheet, workbookStyles, workbookParts } from "./xlsx-workbook";
import { fromBuffer, Entry } from "yauzl";
import { SaxesParser } from "saxes";
import { crc32 } from "node:zlib";
import { resolve as resolvePath } from "node:path";
import {
  isMainThread,
  parentPort,
  Worker,
  workerData,
} from "node:worker_threads";
export const PUPIL_IMPORT_MAX_ROWS=1000;
export const PUPIL_TEMPLATE_VERSION='maktabcrm:pupils:v1';
export const PUPIL_HEADERS=['Familiya','Ism','Otasining ismi','Jinsi','Tug‘ilgan sana','Sinf','Qarindoshligi','Vasiy familiyasi','Vasiy ismi','Vasiy otasining ismi','Vasiy telefoni','Telegram','Email','Qabul sanasi','Holati','Ketgan sana','Izoh'];
export const STAFF_TEMPLATE_VERSION='maktabcrm:staff:v2';
export const STAFF_HEADERS=['Ism','Familiya','Otasining ismi','Telefon raqam','Xodim turi','Ishni boshlash sanasi','Fan kodlari','Holati','Ketgan sanasi','Tug‘ilgan sana'];
export const TEMPLATE_VERSION = "maktabcrm:teachers:v1";
export const HEADERS = [
  "xodim_raqami",
  "familiya",
  "ism",
  "ota_ismi",
  "telefon",
  "ish_boshlash_sana",
  "fan_kodlari",
];
export const STUDENT_TEMPLATE_VERSION = "maktabcrm:students:v3";
export const STUDENT_HEADERS = [
  "oquvchi_raqami",
  "familiya",
  "ism",
  "ota_ismi",
  "tugilgan_sana",
  "jins",
  "sinf_kodi",
  "qabul_sana",
  "vasiy_familiya",
  "vasiy_ism",
  "vasiy_ota_ismi",
  "vasiy_qarindoshligi",
  "vasiy_telefon",
  "vasiy_qoshimcha_telefon",
  "vasiy_email",
  "vasiy_telegram",
];
export const GROUP_TEMPLATE_VERSION = "maktabcrm:groups:v2";
export const GROUP_HEADERS = [
  "oquvchi_raqami",
  "familiya",
  "ism",
  "otasining_ismi",
  "guruh_kodi",
];
export const SCHEDULE_HEADERS = [
  "Dars",
  "Dushanba",
  "Seshanba",
  "Chorshanba",
  "Payshanba",
  "Juma",
  "Shanba",
];
export const SCHEDULE_TEMPLATE_VERSION = "maktabcrm:schedule:v1";
export const CATALOG_HEADERS = {classes:["Sinf bosqichi","Sinf belgisi","Sig‘imi (24)","Smena","Xona kodi","O‘qituvchi kodi","Ta’lim tili","Holati"],subjects:["Fan nomi","Holati"],rooms:["Xona nomi","Xona sig‘imi","Xona turi","Biriktirilgan sinf","Holati"]};
export const catalogVersion = (kind:"subjects"|"rooms"|"classes")=>"maktabcrm:"+kind+":v1";
export const ASSIGNMENT_HEADERS=["Sinf kodi","Fan kodi","O‘qituvchi kodi","Haftalik soat","Boshlanish sanasi","Tugash sanasi","Ikkinchi o‘qituvchi kodi","Ikkinchi o‘qituvchi soati"];
export const EXAM_BANK_HEADERS=["Fan kodi","Sinf","Mavzu","Tur","Savol","A","B","C","D","E","F","To‘g‘ri javob","Qiyinlik","Ball","Tushuntirish"];
type ImportKind =
 | "security-accounts"
 | `finance-${Lowercase<FinanceImportKind>}`
 | "discipline-criteria"
 | "discipline-records"
 | "exam-questions"
  | "assignments"
  | "level-results"
  | "staff"
  | "pupils"
  | "classes"
  | "subjects"
  | "rooms"
  | "teachers"
  | "students"
  | "groups"
  | "schedule5"
  | "schedule6";
function schema(kind: ImportKind) {
  if(kind==="security-accounts")return {headers:["Xodim kodi","F.I.O.","Telefon","Lavozim"],version:"maktabcrm:security-accounts:v1"};
  if(kind.startsWith("finance-")){const k=kind.slice(8).toUpperCase() as FinanceImportKind;if(!financeKinds.includes(k))throw Error("Unknown finance schema");return{headers:financeImports[k].headers,version:financeVersion(k)}}
  if(kind==='discipline-criteria')return {headers:["Nomi","Toifa","Ball","Ball turi","Og‘irlik","Kimga","Kim beradi","Izoh majburiy","Holat"],version:"maktabcrm:discipline-criteria:v1"};
  if(kind==='discipline-records')return {headers:["O‘quvchi kodi","Mezon kodi","Ball","Sana","Izoh"],version:"maktabcrm:discipline-records:v1"};
  if(kind==='exam-questions')return {headers:EXAM_BANK_HEADERS,version:"maktabcrm:exam-questions:v1"};
  if(kind==='assignments')return {headers:ASSIGNMENT_HEADERS,version:"maktabcrm:assignments:v1"};
  if(kind==="level-results")return {headers:["O‘quvchi kodi","Daraja","Ball"],version:"maktabcrm:level-results:v1"};
  if(kind==="pupils")return {headers:PUPIL_HEADERS,version:PUPIL_TEMPLATE_VERSION};
  if(kind==="staff")return {headers:STAFF_HEADERS,version:STAFF_TEMPLATE_VERSION};
  if(kind==="subjects"||kind==="rooms"||kind==="classes")return {headers:CATALOG_HEADERS[kind],version:catalogVersion(kind)};
  if (kind === "teachers")
    return { headers: HEADERS, version: TEMPLATE_VERSION };
  if (kind === "students")
    return { headers: STUDENT_HEADERS, version: STUDENT_TEMPLATE_VERSION };
  if (kind === "groups")
    return { headers: GROUP_HEADERS, version: GROUP_TEMPLATE_VERSION };
  if (kind === "schedule5" || kind === "schedule6")
    return {
      headers: SCHEDULE_HEADERS.slice(0, kind === "schedule5" ? 6 : 7),
      version: SCHEDULE_TEMPLATE_VERSION + ":" + (kind === "schedule5" ? 5 : 6),
    };
  throw Error("Unknown import schema");
}
export const XLSX_LIMIT = 5 * 1024 * 1024;
const SS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL = "http://schemas.openxmlformats.org/package/2006/relationships";
const OFFICE =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";
const TYPES = "http://schemas.openxmlformats.org/package/2006/content-types";
const MC = "http://schemas.openxmlformats.org/markup-compatibility/2006";
const AC = "http://schemas.microsoft.com/office/spreadsheetml/2010/11/ac";
const XR = "http://schemas.microsoft.com/office/spreadsheetml/2014/revision";
const X14 = "http://schemas.microsoft.com/office/spreadsheetml/2009/9/main";
const X15 = "http://schemas.microsoft.com/office/spreadsheetml/2010/11/main";
const DML = "http://schemas.openxmlformats.org/drawingml/2006/main";
const THM = "http://schemas.microsoft.com/office/thememl/2012/main";
const ALLOWED_PART =
  /^(?:\[Content_Types\]\.xml|_rels\/\.rels|docProps\/(?:core|app)\.xml|xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|styles\.xml|sharedStrings\.xml|theme\/theme1\.xml|worksheets\/sheet[1-3]\.xml))$/;
export function templateParts(
  rows: string[][] = [],
  kind: ImportKind = "teachers",
  examSubjects: {code:string;name:string}[] = [],
): Record<string, string> {
  const { headers, version } = schema(kind);
  if(kind==='exam-questions')return workbookParts([{name:'Yoriqnoma',xml:worksheet([[version],['Malumotlar varag‘ini to‘ldiring. 500 qatorgacha. Fan kodi ilovadagi kod bilan bir xil bo‘lsin.'],['Tur: CHOICE, MULTI, BOOLEAN, SHORT, WRITTEN. Javob: A (bitta), A,C (ko‘p), A/B (to‘g‘ri/noto‘g‘ri), matn (qisqa).'],['Qiyinlik: EASY, MEDIUM, HARD. Sinf 1–11, ball 1–1000. Savollar qoralama bo‘lib tushadi.'],['Har qator alohida savol. Fan kodi + Sinf + Mavzu uning bankdagi joyini belgilaydi; bitta faylda turli mavzular bo‘lishi mumkin.'],['Mavjud mavzu nomini bir xil yozing. Yangi mavzu tekshiruvda belgilanadi va saqlaganda savol bilan birga yaratiladi.'],['Faqat Malumotlar import qilinadi. Namuna varag‘ini ko‘rib, kerakli qatorlarni Malumotlar varag‘iga ko‘chiring.'],['Sizga ruxsatli faol fanlar:'],...examSubjects.map(f=>[f.code+' — '+f.name])],[110])},{name:'Malumotlar',xml:worksheet([headers,...rows],headers.map(()=>25))},{name:'Namuna',xml:worksheet([headers,[examSubjects[0]?.code || 'MATH','5','Kasrlar','CHOICE','Qaysi kasr eng katta?','2/3','3/5','5/8','Hammasi teng','','','A','EASY','1','Umumiy maxrajga keltiring.'],[examSubjects[0]?.code || 'MATH','5','Tenglamalar','SHORT_NUMBER','x + 7 = 12. x ni toping.','','','','','','','5','MEDIUM','2','Ikkala tomondan 7 ni ayiring.']],headers.map(()=>25))}],1);
  if(kind==='assignments')return workbookParts([
 {name:'Yoriqnoma',xml:worksheet([[version],['Faqat Malumotlar varag‘i. 200 qatorgacha; barcha kataklar matn. Formula, makros va tashqi bog‘lanishlar taqiqlangan.'],['Mavjud sinf, fan va xodim kodlari. Sana YYYY-MM-DD. Haftalik soat birinchi o‘qituvchining soati; ikkinchi ixtiyoriy. Jami 1–30.'],['Amaldagi biriktirishlar almashtirilishidan oldin natijani ko‘rib, alohida tasdiqlang. Guruhlar o‘z bo‘limida boshqariladi.']],[110])},
 {name:'Malumotlar',xml:worksheet([headers,...rows],headers.map(()=>26))},
 {name:'Namuna',xml:worksheet([headers,['5A','matem','ustoz001','3','2026-11-01','2027-05-30','ustoz002','2']],headers.map(()=>26))}
 ],1);
  if(kind==='level-results')return workbookParts([
    {name:'Yoriqnoma',xml:worksheet([[version],['O‘quvchi kodi va daraja (nomi yoki tartib raqami) YOKI 0–100 ball kiriting. Ikkalasi kiritilsa mos bo‘lishi shart.'],['Faqat Malumotlar varag‘i import qilinadi. 5000 qatorgacha. Formulalar va tashqi bog‘lanishlar taqiqlangan.']],[110])},
    {name:'Malumotlar',xml:worksheet([headers,...rows],[26,32,16])},
    {name:'Namuna',xml:worksheet([headers,['stud0001','1',''],['stud0002','','75']],[26,32,16])}
  ],1);
  if(kind==='pupils')return workbookParts([
    {name:'Yoriqnoma',xml:worksheet([[version],['Faol yil sinflariga: familiya, ism, jinsi, tug‘ilgan sana, sinf kodi, qarindoshligi, vasiy familiyasi, ismi va telefoni majburiy.'],['Kod avtomatik stud0001…; qabul sanasi bo‘sh bo‘lsa bugun, holati bo‘sh bo‘lsa faol. Holatlar: faol / sinovda / ketgan. Ketgan sana majburiy; qatnashmaydigan birinchi kun.'],['Otasining ismi bo‘sh yoki yo‘q bo‘lsa mavjud emas. Sana YYYY-MM-DD yoki DD.MM.YYYY matn.'],['Jinsi: o‘g‘il / qiz. Qarindoshligi: ota / ona / vasiy. Telegram: @username yoki https://t.me/username.'],['Ism, familiya, tug‘ilgan sana va vasiy telefoni mos bo‘lsa mavjud karta o‘tkaziladi. Noaniq moslik xato, avtomatik birlashtirilmaydi.'],['To‘g‘ri yangi qatorlar saqlanadi. Mavjudlar va xatolar o‘tkaziladi. 1000 qatorgacha, faqat tekshirilgan XLSX, formulalar taqiqlangan.']],[120])},
    {name:'Malumotlar',xml:worksheet([headers,...rows],headers.map(()=>25))},
    {name:'Namuna',xml:worksheet([headers,['Suniy','Namuna','','o‘g‘il','14.03.2016','1A','ota','Suniy','Vasiy','','+998900000001','','','','faol','',''],['Suniy','Namuna2','','qiz','20.02.2016','1A','ona','Suniy','Vasiy2','','+998900000002','','','','sinovda','','']],headers.map(()=>25))}
  ],1);
  if(kind==='staff')return workbookParts([
    {name:'Yoriqnoma',xml:worksheet([[version],['Ism, familiya, telefon va xodim turi majburiy. Kod avtomatik: ustoz001, ustoz002…'],['Otasining ismi bo‘sh bo‘lsa Mavjud emas. Sana bo‘sh bo‘lsa bugun; YYYY-MM-DD yoki DD.MM.YYYY matn.'],['Tug‘ilgan sana ixtiyoriy: YYYY-MM-DD yoki DD.MM.YYYY matn, kelajak sana bo‘lmasin.'],['Xodim turi: o‘qituvchi / MMIBDO‘ / O‘IBDO‘ / buxgalter / kassir / boshqa.'],['Fan kodlari faqat o‘qituvchi uchun. Faol fan kodlarini vergul yoki nuqtali vergul bilan ajrating.'],['Holati: faol (standart) / ta’tilda / sinovda / ishdan ketgan. Ishdan ketgan bo‘lsa ketgan sanasi majburiy.'],['Mavjud telefonli xodim o‘tkaziladi; fayldagi takror telefon xato. To‘g‘ri yangi qatorlar import qilinadi.'],['Faqat Malumotlar varag‘i; 500 qatorgacha, barcha kataklar matn. Formula, makros va tashqi bog‘lanish taqiqlanadi.']],[110])},
    {name:'Malumotlar',xml:worksheet([headers,...rows],[22,24,28,26,24,28,32,24,24,22])},
    {name:'Namuna',xml:worksheet([headers,['Suniy','Namuna','','+998900000001','o‘qituvchi','','','faol',''],['Suniy','Namuna2','Namuna o‘g‘li','+998900000002','buxgalter','','','ta’tilda',''],['Suniy','Namuna3','','+998900000003','kassir','','','sinovda','']],[22,24,28,26,24,28,32,24,24,22])}
  ],1);
  if(kind==='classes')return workbookParts([
    {name:'Yoriqnoma',xml:worksheet([[version],['Faol o‘quv yili avtomatik olinadi. Sinf bosqichi (1–11), belgisi (A–ZZZ) va smena majburiy.'],['Smena: to‘liq kun / 1-smena / 2-smena. Sig‘imi bo‘sh bo‘lsa 24 (1–500).'],['Xona kodi va o‘qituvchi kodi ixtiyoriy; faqat faol xona va faol o‘qituvchi. Xona kichik bo‘lsa ogohlantiriladi.'],['Ta’lim tili: o‘zbek / rus / ingliz / chet tili. Bo‘sh bo‘lsa o‘zbek. Holati: faol / arxivlangan; bo‘sh bo‘lsa faol.'],['Kod kiritilmaydi, bosqich va belgidan avtomatik olinadi. Mavjud sinflar o‘tkaziladi; fayldagi takrorlar xato.'],['Faqat Malumotlar varag‘i import qilinadi. Namuna import qilinmaydi. 500 qatorgacha; barcha kataklar matn, formula va makros taqiqlanadi.']],[110])},
    {name:'Malumotlar',xml:worksheet([headers,...rows],[20,20,20,24,24,24,24,24])},
    {name:'Namuna',xml:worksheet([headers,['1','A','','to‘liq kun','','','',''],['2','B','28','1-smena','','','rus','faol'],['3','C','24','2-smena','','','ingliz','arxivlangan']],[20,20,20,24,24,24,24,24])}
  ],1);
  if(kind==='subjects'||kind==='rooms')return workbookParts([
    {name:'Yoriqnoma',xml:worksheet([[version],['Faqat Malumotlar varag‘ini to‘ldiring. Namuna import qilinmaydi. Kodni dastur avtomatik yaratadi.'],['Holati: faol / rejada / arxivlangan'+(kind==='rooms'?' / tamirda':'')+'. Bo‘sh bo‘lsa: faol.'],...(kind==='rooms'?[
      ['Xona sig‘imi ixtiyoriy: bo‘sh qoldirilsa 24 o‘quvchi olinadi. 1–5000 orasidagi butun sonni matn katagiga yozing.'],
      ['Xona turi majburiy: dars xona / kompyuter xona / laboratoriya / sport xonasi / boshqa.'],
      ['Biriktirilgan sinf ixtiyoriy: faol o‘quv yilidagi sinf kodi. Kerak bo‘lmasa bu ustunni bo‘sh qoldiring.'],
      ['Biriktirish faqat faol, sig‘imi yetarli xonaga; sinf avval boshqa xonaga biriktirilmagan bo‘lsin.']
    ]:[['Fan nomi majburiy. Haftalik soatlar import qilinmaydi, Fan rejasida belgilanadi.']]),['Mavjud yoki takror nomlar o‘tkaziladi, ularning ma’lumotlari o‘zgartirilmaydi. To‘g‘ri yangi qatorlar alohida tasdiqlanadi.'],['Barcha kataklar matn. Formula, makros, tashqi bog‘lanish, yashirin satr/ustun qabul qilinmaydi. 5000 qatorgacha.']],[110])},
    {name:'Malumotlar',xml:worksheet([headers,...rows],kind==='rooms'?[32,24,28,26,22]:[38,24])},
    {name:'Namuna',xml:worksheet([headers,...(kind==='rooms'?[['101-xona','','dars xona','','faol'],['Kompyuter xonasi','24','kompyuter xona','','rejada']]:[['Matematika','faol'],['Ona tili','rejada']])],kind==='rooms'?[32,24,28,26,22]:[38,24])}
  ],1);
  if (kind === "schedule5" || kind === "schedule6")
    return workbookParts(
      [
        {
          name: "Yoriqnoma",
          xml: worksheet(
            [
              [version],
              [
                "Sinf va chorak import oynasida tanlanadi. Malumotlar varag‘idagi kataklarga faqat fan nomlarini yozing.",
              ],
              [
                "Dars raqami va kun sarlavhalarini o‘zgartirmang. Bo‘sh katak dars yo‘qligini bildiradi.",
              ],
              [
                "O‘qituvchi va vaqtlar mavjud biriktiruvlardan olinadi. Guruh yoki xona noaniq bo‘lsa, oldindan ko‘rishda tanlang.",
              ],
              [
                "Fan nomlarini ilovadagi kabi yozing. Formula, makros, tashqi havola va yashirin satrlar qabul qilinmaydi.",
              ],
              [
                "Namuna varag‘i import qilinmaydi. Excelga saqlashda barcha kataklar matn bo‘lib qolsin.",
              ],
            ],
            [110],
          ),
        },
        {
          name: "Malumotlar",
          xml: worksheet(
            [headers, ...rows],
            [12, ...headers.slice(1).map(() => 26)],
          ),
        },
        {
          name: "Namuna",
          xml: worksheet(
            [
              headers,
              ["1", ...headers.slice(1).map(() => "Matematika")],
              ["2", ...headers.slice(1).map(() => "")],
            ],
            [12, ...headers.slice(1).map(() => 26)],
          ),
        },
      ],
      1,
    );
  if (kind === "groups")
    return workbookParts(
      [
        {
          name: "Yoriqnoma",
          xml: worksheet(
            [
              [version],
              ["Malumotlar varag‘ini A2 dan to‘ldiring. Barcha kataklar matn."],
              [
                "Tanlangan sxemadagi mavjud guruh kodlari va o‘quvchi raqamlarini yozing.",
              ],
              [
                "Raqam va F.I.Sh. kartaga mos bo‘lsin. Sanalar guruhdan olinadi. 5000 qatorgacha.",
              ],
              [
                "Faqat taqsimlash: boshqa guruhdagi o‘quvchini ko‘chirish alohida tasdiqlanadi.",
              ],
              [
                "Formula, makros, tashqi havola, filtr va yashirin satrlar qabul qilinmaydi.",
              ],
            ],
            [110],
          ),
        },
        {
          name: "Malumotlar",
          xml: worksheet([headers, ...rows], [24, 26, 24, 30, 24]),
        },
        {
          name: "Namuna",
          xml: worksheet(
            [
              headers,
              ["MAKTAB1", "O‘rinov", "Namuna", "Sinov o‘g‘li", "DARAJA1"],
            ],
            [24, 26, 24, 30, 24],
          ),
        },
      ],
      1,
    );
  const widths =
    kind === "students"
      ? [22, 24, 22, 28, 20, 12, 16, 20, 24, 22, 28, 22, 24, 26, 32, 26]
      : [22, 24, 22, 28, 24, 24, 28];
  return {
    "[Content_Types].xml": `<Types xmlns="${TYPES}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${[1, 2, 3].map((i) => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    "_rels/.rels": `<Relationships xmlns="${REL}"><Relationship Id="rId1" Type="${OFFICE}officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook xmlns="${SS}" xmlns:r="${OFFICE.slice(0, -1)}"><bookViews><workbookView activeTab="1"/></bookViews><sheets>${["Yoriqnoma", "Malumotlar", "Namuna"].map((name, i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${REL}"><Relationship Id="rId4" Type="${OFFICE}styles" Target="styles.xml"/>${[1, 2, 3].map((i) => `<Relationship Id="rId${i}" Type="${OFFICE}worksheet" Target="worksheets/sheet${i}.xml"/>`).join("")}</Relationships>`,
    "xl/styles.xml": workbookStyles,
    "xl/worksheets/sheet1.xml": worksheet(
      [
        [version],
        ["Malumotlar varag‘ini to‘ldiring. Namuna import qilinmaydi."],
        [
          kind === "teachers"
            ? "Barcha kataklar matn; sanalar YYYY-MM-DD. Fan kodlari: nuqtali vergul bilan."
            : "Barcha kataklar matn; sanalar YYYY-MM-DD. Jins: OGIL, QIZ yoki bo‘sh.",
        ],
        [
          kind === "teachers"
            ? "Telefon +998 bilan yozilishi mumkin. Login yoki parol kiritmang."
            : "Sinf kodi va qabul sanasini birga yozing yoki ikkalasini bo‘sh qoldiring. O‘quv yilini CRMda tanlang.",
        ],
        [
          kind === "teachers"
            ? "Ko‘pi bilan 5000 qator. Faqat yangi o‘qituvchi profili yaratiladi."
            : "Ko‘pi bilan 5000 qator. CRMda yangi karta yoki mavjud kartalarga vasiy qo‘shish rejimini tanlang. Login yoki vasiy huquqi berilmaydi.",
        ],
        ...(kind === "students"
          ? [
              [
                "Bitta vasiy: familiya, ism, qarindoshlik (OTA, ONA, VASIY), xalqaro telefon majburiy. Otasining ismi, qo‘shimcha telefon, email, Telegram ixtiyoriy.",
              ],
              [
                "Telegram faqat @username; bu botga ulanish yoki xabar olish roziligi emas.",
              ],
              [
                "Mavjud kartalarda o‘quvchi raqami, F.I.Sh., tug‘ilgan sana va jins mos bo‘lsin. Sinf tarixi o‘zgarmaydi; mavjud vasiy almashtirilmaydi.",
              ],
              [
                "Yangi kartalar: oquvchi_raqami ustunini bo‘sh qoldiring. Raqam saqlashda avtomatik beriladi, o‘zgarmaydi va qayta ishlatilmaydi. Mavjud kartaga vasiy qo‘shishda hozirgi raqamni yozing.",
              ],
            ]
          : []),
      ],
      [110],
    ),
    "xl/worksheets/sheet2.xml": worksheet([headers, ...rows], widths),
    "xl/worksheets/sheet3.xml": worksheet(
      [
        headers,
        kind === "students"
          ? [
              "",
              "O‘rinov",
              "Namuna",
              "",
              "2014-01-15",
              "OGIL",
              "7-A",
              "2026-09-01",
              "O‘rinov",
              "Vasiy namuna",
              "",
              "OTA",
              "+998900000000",
              "",
              "vasiy@example.com",
              "",
            ]
          : [
              "00001",
              "O‘rinov",
              "Namuna",
              "",
              "+998901234567",
              "2026-09-01",
              "ENGLISH",
            ],
      ],
      widths,
    ),
  };
}
export async function zipParts(
  parts: Record<string, string | Buffer>,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const zip = new ZipFile();
    const chunks: Buffer[] = [];
    zip.outputStream
      .on("data", (chunk) => chunks.push(chunk))
      .on("error", reject)
      .on("end", () => resolve(Buffer.concat(chunks)));
    for (const [name, value] of Object.entries(parts))
      zip.addBuffer(Buffer.isBuffer(value) ? value : Buffer.from(value), name);
    zip.end();
  });
}
export const teacherTemplate = () => zipParts(templateParts());
export const studentTemplate = () => zipParts(templateParts([], "students"));
export const groupTemplate = () => zipParts(templateParts([], "groups"));
type Node = {
  name: string;
  uri: string;
  attrs: Record<string, string>;
  children: Node[];
  text: string;
};
const forbiddenXmlElements = new Set([
  "f",
  "formula",
  "formula1",
  "formula2",
  "hyperlink",
  "oleObject",
  "externalReference",
  "connection",
  "ddeLink",
  "oleLink",
  "controls",
  "dataValidations",
]);
const baseXmlNamespaces = new Set([
  SS,
  REL,
  TYPES,
  "http://schemas.openxmlformats.org/package/2006/metadata/core-properties",
  "http://purl.org/dc/elements/1.1/",
  "http://purl.org/dc/terms/",
  "http://schemas.openxmlformats.org/officeDocument/2006/extended-properties",
  "http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes",
  "http://schemas.openxmlformats.org/drawingml/2006/main",
]);
const emptyXmlAttributes: Record<string, string> = Object.freeze(
  Object.create(null),
);
const emptyXmlChildren = Object.freeze([]) as unknown as Node[];
function expectedXmlNamespace(part: string) {
  return part === "[Content_Types].xml"
    ? TYPES
    : part.endsWith(".rels")
      ? REL
      : part.startsWith("xl/theme/")
        ? "http://schemas.openxmlformats.org/drawingml/2006/main"
        : part.startsWith("xl/")
          ? SS
          : null;
}
function xml(
  data: Buffer,
  part: string,
  columns: number,
  consumeRow?: (row: Node) => void,
  financeFormulas=false,
): Node {
  const parser = new SaxesParser({ xmlns: true });
  const expected = expectedXmlNamespace(part);
  const inlineNamespaces =
    part.startsWith("xl/worksheets/") || part === "xl/sharedStrings.xml";
  let root: Node | undefined;
  const stack: Node[] = [];
  let count = 0;
  const maxNodes = Math.max(200000, columns * 5001 * 3 + 15000);
  parser.on("doctype", () => {
    throw Error("DTD");
  });
  parser.on("processinginstruction", () => {
    throw Error("Processing instruction");
  });
  parser.on("error", () => {
    throw Error("XML");
  });
  parser.on("opentag", (tag) => {
    if (inlineNamespaces && expected && tag.uri !== expected)
      throw Error("Namespace mismatch");
    // Excel may retain this built-in filter range after removing AutoFilter.
    // It is accepted only here and then checked as a bounded local range,
    // never evaluated as a formula or used to select the imported rows.
    const filterName =
      part === "xl/workbook.xml" &&
      tag.uri === SS &&
      tag.local === "definedName" &&
      stack.length === 2 &&
      stack[0].uri === SS &&
      stack[0].name === "workbook" &&
      stack[1].uri === SS &&
      stack[1].name === "definedNames" &&
      Object.values(tag.attributes).some(
        (a) =>
          a.uri === "" &&
          a.local === "name" &&
          a.value === "_xlnm._FilterDatabase",
      );
    if (
      ++count > maxNodes ||
      stack.length >= 24 ||
      (tag.local === "definedName" && !filterName) ||
      (forbiddenXmlElements.has(tag.local)&&!(financeFormulas&&tag.local==="f"&&tag.uri===SS&&stack.length===4&&stack.every(x=>x.uri===SS)&&stack[0].name==="worksheet"&&stack[1].name==="sheetData"&&stack[2].name==="row"&&stack[3].name==="c")) ||
      (tag.local === "extLst" &&
        !(
          stack.length === 1 &&
          ((part === "xl/styles.xml" &&
            stack[0].uri === SS &&
            stack[0].name === "styleSheet") ||
            (part === "xl/theme/theme1.xml" &&
              stack[0].uri === DML &&
              stack[0].name === "theme"))
        ))
    )
      throw Error("Unsafe XML");
    let attrs = emptyXmlAttributes;
    for (const a of Object.values(tag.attributes)) {
      if (a.prefix === "xmlns" || a.name === "xmlns") continue;
      if (
        a.value.length > 2000 ||
        (filterName && a.uri !== "") ||
        (!filterName &&
          a.local === "hidden" &&
          ["1", "true"].includes(a.value)) ||
        (a.local === "zeroHeight" && ["1", "true"].includes(a.value)) ||
        Object.hasOwn(attrs, a.local)
      )
        throw Error("Attributes");
      if (attrs === emptyXmlAttributes) attrs = Object.create(null);
      attrs[a.local] = a.value;
    }
    if (
      tag.local === "sheet" &&
      tag.uri === SS &&
      !Object.values(tag.attributes).some(
        (a) => a.local === "id" && a.uri === OFFICE.slice(0, -1),
      )
    )
      throw Error("Sheet reference namespace");
    const node: Node = {
      name: tag.local,
      uri: tag.uri,
      attrs,
      children: emptyXmlChildren,
      text: "",
    };
    if (stack.length) {
      const parent = stack[stack.length - 1];
      if (parent.children === emptyXmlChildren) parent.children = [];
      parent.children.push(node);
    } else {
      if (root) throw Error("Root");
      root = node;
    }
    if (
      !tag.uri ||
      (!baseXmlNamespaces.has(tag.uri) &&
        !(part === "xl/workbook.xml" && [MC, AC, XR].includes(tag.uri)) &&
        !(part === "xl/styles.xml" && [X14, X15].includes(tag.uri)) &&
        !(part === "xl/theme/theme1.xml" && tag.uri === THM))
    )
      throw Error("Namespace");
    stack.push(node);
  });
  parser.on("text", (text) => {
    if (stack.length) {
      const node = stack[stack.length - 1];
      node.text += text;
      if (node.text.length > 2000) throw Error("Text limit");
    }
  });
  parser.on("cdata", () => {
    throw Error("CDATA");
  });
  parser.on("closetag", () => {
    const node = stack.pop();
    // Every token still passes the same namespace/formula/attribute/depth/node
    // guards. Consume only direct sheetData rows, after their XML is complete.
    // Office metadata stripping affects workbook/styles/theme, never these rows.
    if (
      consumeRow &&
      node?.name === "row" &&
      stack.length === 2 &&
      stack[0].name === "worksheet" &&
      stack[1].name === "sheetData"
    ) {
      consumeRow(node);
      const siblings = stack[1].children;
      if (siblings[siblings.length - 1] !== node) throw Error("Structure");
      siblings.pop();
    }
  });
  parser.write(new TextDecoder("utf-8", { fatal: true }).decode(data)).close();
  if (!root) throw Error("XML");
  stripOfficeMetadata(root, part, columns);
  return root;
}
// Only these inert Office save records are discarded. Unknown extension parts
// or descendants remain forbidden; no path is opened and no alternative branch
// is executed. Every node still passes the XML/formula/depth/size checks above.
function stripOfficeMetadata(root: Node, part: string, columns: number) {
  const attributes = (node: Node, allowed: string[]) => {
    if (Object.keys(node.attrs).some((key) => !allowed.includes(key)))
      throw Error("Office metadata");
  };
  const leaf = (node: Node) => {
    if (node.children.length || node.text.trim())
      throw Error("Office metadata");
  };
  if (
    part === "xl/workbook.xml" &&
    root.name === "workbook" &&
    root.uri === SS
  ) {
    const sheets = root.children.find(
      (node) => node.uri === SS && node.name === "sheets",
    );
    const filterScopes = new Set<string>();
    let filterContainer = false;
    root.children = root.children.filter((node) => {
      if (node.uri === SS && node.name === "definedNames") {
        attributes(node, []);
        if (filterContainer || node.text.trim() || node.children.length > 3)
          throw Error("Filter metadata");
        filterContainer = true;
        for (const range of node.children) {
          attributes(range, ["name", "localSheetId", "hidden"]);
          const scope = range.attrs.localSheetId;
          const match =
            /^(?:'(Yoriqnoma|Malumotlar|Namuna)'|(Yoriqnoma|Malumotlar|Namuna))!\$A\$1:\$([A-P])\$([1-9][0-9]{0,3})$/.exec(
              range.text,
            );
          const sheetName = match?.[1] || match?.[2];
          const expectedColumn =
            sheetName === "Yoriqnoma" ? "A" : String.fromCharCode(64 + columns);
          if (
            range.uri !== SS ||
            range.name !== "definedName" ||
            range.attrs.name !== "_xlnm._FilterDatabase" ||
            !/^[0-2]$/.test(scope || "") ||
            filterScopes.has(scope) ||
            !["1", "true"].includes(range.attrs.hidden) ||
            range.children.length ||
            !match ||
            sheets?.children[Number(scope)]?.attrs.name !== sheetName ||
            match[3] !== expectedColumn ||
            Number(match[4]) > (sheetName === "Malumotlar" ? 5001 : 100)
          )
            throw Error("Filter metadata");
          filterScopes.add(scope);
        }
        return false;
      }
      if (node.uri === MC && node.name === "AlternateContent") {
        attributes(node, []);
        if (node.text.trim() || node.children.length !== 1)
          throw Error("Office metadata");
        const choice = node.children[0];
        if (
          choice.uri !== MC ||
          choice.name !== "Choice" ||
          choice.children.length !== 1 ||
          choice.text.trim()
        )
          throw Error("Office metadata");
        attributes(choice, ["Requires"]);
        if (!/^[A-Za-z_][A-Za-z0-9_]{0,39}$/.test(choice.attrs.Requires || ""))
          throw Error("Office metadata");
        const path = choice.children[0];
        if (path.uri !== AC || path.name !== "absPath")
          throw Error("Office metadata");
        attributes(path, ["url"]);
        leaf(path);
        return false;
      }
      if (node.uri === XR && node.name === "revisionPtr") {
        attributes(node, [
          "revIDLastSave",
          "documentId",
          "coauthVersionLast",
          "coauthVersionMax",
          "uidLastSave",
        ]);
        leaf(node);
        return false;
      }
      return true;
    });
  }
  if (
    part === "xl/styles.xml" &&
    root.name === "styleSheet" &&
    root.uri === SS
  ) {
    const allowed = new Map([
      [
        "{eb79def2-80b8-43e5-95bd-54cbddf9020c}",
        { uri: X14, name: "slicerStyles", attr: "defaultSlicerStyle" },
      ],
      [
        "{9260a510-f301-46a8-8635-f512d64be5f5}",
        { uri: X15, name: "timelineStyles", attr: "defaultTimelineStyle" },
      ],
    ]);
    root.children = root.children.filter((node) => {
      if (node.uri !== SS || node.name !== "extLst") return true;
      attributes(node, []);
      if (node.text.trim()) throw Error("Office metadata");
      const seen = new Set<string>();
      for (const extension of node.children) {
        const id = (extension.attrs.uri || "").toLowerCase(),
          specification = allowed.get(id);
        if (
          extension.uri !== SS ||
          extension.name !== "ext" ||
          !specification ||
          seen.has(id) ||
          extension.children.length !== 1 ||
          extension.text.trim()
        )
          throw Error("Office metadata");
        attributes(extension, ["uri"]);
        seen.add(id);
        const style = extension.children[0];
        if (
          style.uri !== specification.uri ||
          style.name !== specification.name
        )
          throw Error("Office metadata");
        attributes(style, [specification.attr]);
        if (
          !/^[A-Za-z][A-Za-z0-9]{0,79}$/.test(
            style.attrs[specification.attr] || "",
          )
        )
          throw Error("Office metadata");
        leaf(style);
      }
      return false;
    });
  }
  if (
    part === "xl/theme/theme1.xml" &&
    root.name === "theme" &&
    root.uri === DML
  ) {
    root.children = root.children.filter((node) => {
      if (node.uri !== DML || node.name !== "extLst") return true;
      attributes(node, []);
      if (node.children.length !== 1 || node.text.trim())
        throw Error("Office metadata");
      const extension = node.children[0];
      if (
        extension.uri !== DML ||
        extension.name !== "ext" ||
        extension.children.length !== 1 ||
        extension.text.trim() ||
        (extension.attrs.uri || "").toLowerCase() !==
          "{05a4c25c-085e-4340-85a3-a5531e510db2}"
      )
        throw Error("Office metadata");
      attributes(extension, ["uri"]);
      const family = extension.children[0];
      if (family.uri !== THM || family.name !== "themeFamily")
        throw Error("Office metadata");
      attributes(family, ["name", "id", "vid"]);
      leaf(family);
      return false;
    });
  }
}
const children = (node: Node, name: string) =>
  node.children.filter((n) => n.name === name);
const child = (node: Node, name: string) => {
  let found: Node | undefined;
  for (const candidate of node.children)
    if (candidate.name === name) {
      if (found) throw Error("Structure");
      found = candidate;
    }
  if (!found) throw Error("Structure");
  return found;
};
async function unpack(buffer: Buffer,financial=false): Promise<Map<string, Buffer>> {
  if (
    buffer.length > XLSX_LIMIT ||
    buffer.length < 22 ||
    buffer.readUInt32LE(0) !== 0x04034b50
  )
    throw Error("ZIP");
  // Small XLSX packages need no ZIP64/multi-disk records or trailing payloads.
  // Validate the complete container, not merely a ZIP embedded in another file.
  const trailer = buffer.length - 22;
  if (
    buffer.readUInt32LE(trailer) !== 0x06054b50 ||
    buffer.readUInt16LE(trailer + 4) !== 0 ||
    buffer.readUInt16LE(trailer + 6) !== 0 ||
    buffer.readUInt16LE(trailer + 8) !== buffer.readUInt16LE(trailer + 10) ||
    buffer.readUInt16LE(trailer + 10) > 512 ||
    buffer.readUInt16LE(trailer + 20) !== 0
  )
    throw Error("ZIP trailer");
  const centralStart = buffer.readUInt32LE(trailer + 16);
  if (centralStart + buffer.readUInt32LE(trailer + 12) !== trailer)
    throw Error("ZIP directory");
  return new Promise((resolve, reject) => {
    fromBuffer(
      buffer,
      { lazyEntries: true, validateEntrySizes: true, strictFileNames: true },
      (error, zip) => {
        if (error || !zip || zip.comment) {
          reject(Error("ZIP"));
          return;
        }
        const parts = new Map<string, Buffer>();
        let bytes = 0,
          count = 0,
          finished = false;
        const intervals: { start: number; end: number }[] = [];
        function fail() {
          if (!finished) {
            finished = true;
            zip!.close();
            reject(Error("ZIP"));
          }
        }
        zip.on("error", fail);
        zip.on("end", () => {
          if (!finished) {
            finished = true;
            resolve(parts);
          }
        });
        zip.on("entry", (entry: Entry) => {
          try {
            const name = entry.fileName;
            if (entry.fileComment) throw Error("Comment");
            if (
              ++count > 512 ||
              !(ALLOWED_PART.test(name)||(financial&&name==="xl/worksheets/sheet4.xml")) ||
              parts.has(name) ||
              !/^([\w[\].-]+\/)*[\w[\].-]+$/.test(name) ||
              name.startsWith("/") ||
              name.split("/").includes("..") ||
              ((entry.externalFileAttributes >>> 16) & 0xf000) === 0xa000 ||
              entry.generalPurposeBitFlag & 1 ||
              ![0, 8].includes(entry.compressionMethod) ||
              entry.uncompressedSize > 50 * 1024 * 1024
            )
              throw Error("Entry");
            const offset = entry.relativeOffsetOfLocalHeader;
            if (
              offset + 30 > buffer.length ||
              buffer.readUInt32LE(offset) !== 0x04034b50
            )
              throw Error("Local header");
            const length = buffer.readUInt16LE(offset + 26),
              extra = buffer.readUInt16LE(offset + 28),
              end = offset + 30 + length + extra + entry.compressedSize;
            if (
              end > centralStart ||
              buffer.toString("utf8", offset + 30, offset + 30 + length) !==
                name ||
              buffer.readUInt16LE(offset + 8) !== entry.compressionMethod ||
              buffer.readUInt16LE(offset + 6) !== entry.generalPurposeBitFlag ||
              intervals.some((i) => offset < i.end && end > i.start)
            )
              throw Error("Headers");
            if (
              !(entry.generalPurposeBitFlag & 8) &&
              (buffer.readUInt32LE(offset + 14) !== entry.crc32 ||
                buffer.readUInt32LE(offset + 18) !== entry.compressedSize ||
                buffer.readUInt32LE(offset + 22) !== entry.uncompressedSize)
            )
              throw Error("Sizes");
            intervals.push({ start: offset, end });
            bytes += entry.uncompressedSize;
            if (bytes > 50 * 1024 * 1024) throw Error("Budget");
            zip.openReadStream(entry, (error, stream) => {
              if (error || !stream) {
                fail();
                return;
              }
              let size = 0,
                crc = 0;
              const chunks: Buffer[] = [];
              stream.on("error", fail);
              stream.on("data", (chunk: Buffer) => {
                size += chunk.length;
                if (size > entry.uncompressedSize || size > 50 * 1024 * 1024) {
                  stream.destroy();
                  fail();
                  return;
                }
                crc = crc32(chunk, crc);
                chunks.push(chunk);
              });
              stream.on("end", () => {
                if (finished) return;
                if (size !== entry.uncompressedSize || crc !== entry.crc32) {
                  fail();
                  return;
                }
                parts.set(name, Buffer.concat(chunks));
                zip.readEntry();
              });
            });
          } catch {
            fail();
          }
        });
        zip.readEntry();
      },
    );
  });
}
function rowCollector(shared: string[], columns: number, maxRows: number,financeNumbers?:readonly number[]) {
  let lastRow = 0,
    count = 0;
  const result: string[][] = [];
  function add(row: Node) {
    if (++count > maxRows) throw Error("Rows");
    const rn = Number(row.attrs.r);
    if (
      !Number.isInteger(rn) ||
      rn <= lastRow ||
      rn > maxRows ||
      ["1", "true"].includes(row.attrs.hidden)
    )
      throw Error("Row");
    lastRow = rn;
    const values: string[] = Array(columns).fill("");
    const seen = new Set<number>();
    for (const c of row.children) {
      if (c.name !== "c") throw Error("Cell");
      const match = /^([A-Z]{1,2})(\d+)$/.exec(c.attrs.r || "");
      if (!match || Number(match[2]) !== rn) throw Error("Cell ref");
      let index = 0;
      for (let i = 0; i < match[1].length; i++)
        index = index * 26 + match[1].charCodeAt(i) - 64;
      index--;
      if (
        index >= columns ||
        seen.has(index) ||
        ["1", "true"].includes(c.attrs.hidden)
      )
        throw Error("Columns");
      seen.add(index);
      let value = "";
      if(c.children.some(x=>x.name==='f')){
        const fs=c.children.filter(x=>x.name==='f');if(!financeNumbers?.includes(index)||fs.length!==1||Object.keys(fs[0].attrs).length||fs[0].children.length||!fs[0].text||fs[0].text.length>200||![undefined,'n'].includes(c.attrs.t)||c.children.some(x=>!['f','v'].includes(x.name)))throw Error('Unsafe financial formula');
        value='='+fs[0].text;
      } else if(financeNumbers!==undefined&&[undefined,'n'].includes(c.attrs.t)&&c.children.length===1&&c.children[0].name==='v'){
        value=c.children[0].text;if(!/^[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d{1,2})?$/.test(value)||value.length>40)throw Error('Financial number');
      } else if (c.attrs.t === "inlineStr" && !c.children.length) {
        value = "";
      } else if (c.attrs.t === "inlineStr") {
        const inline = child(c, "is");
        if (inline.children.some((n) => n.name !== "t" && n.name !== "r"))
          throw Error("String");
        value =
          inline.children.length === 1 && inline.children[0].name === "t"
            ? inline.children[0].text
            : inline.children
                .map((n) =>
                  n.name === "t"
                    ? n.text
                    : children(n, "t")
                        .map((t) => t.text)
                        .join(""),
                )
                .join("");
      } else if (c.attrs.t === "s") {
        const number = Number(child(c, "v").text);
        if (!Number.isInteger(number) || number < 0 || number >= shared.length)
          throw Error("Shared");
        value = shared[number];
      } else if (
        !c.children.length &&
        ["", undefined, "n"].includes(c.attrs.t)
      ) {
        value = "";
      } else throw Error("Use text cells");
      if (value.length > 2000) throw Error("Cell size");
      values[index] = value;
    }
    while (result.length < rn - 1) result.push(Array(columns).fill(""));
    result.push(values);
  }
  return { add, result };
}
function cells(
  sheet: Node,
  shared: string[],
  columns: number,
  maxRows: number,
  streamed?: string[][],
): string[][] {
  if (
    sheet.name !== "worksheet" ||
    sheet.children.some((n) =>
      ["sheetProtection", "autoFilter", "mergeCells", "drawing"].includes(
        n.name,
      ),
    )
  )
    throw Error("Sheet");
  for (const cols of children(sheet, "cols"))
    for (const col of cols.children)
      if (col.attrs.hidden === "1" || col.attrs.hidden === "true")
        throw Error("Hidden");
  const rows = children(child(sheet, "sheetData"), "row");
  if (rows.length > maxRows) throw Error("Rows");
  if (streamed) {
    if (rows.length) throw Error("Structure");
    return streamed;
  }
  const reader = rowCollector(shared, columns, maxRows);
  for (const row of rows) reader.add(row);
  return reader.result;
}
export async function parseTeacherXlsx(
  buffer: Buffer,
  kind: ImportKind = "teachers",
): Promise<string[][]> {
  const { headers, version } = schema(kind);
  const financial=kind.startsWith("finance-")?kind.slice(8).toUpperCase() as FinanceImportKind:null;
  const sheetNames=financial?financeSheets:["Yoriqnoma","Malumotlar","Namuna"];
  const parts = await unpack(buffer,Boolean(financial));
  const parsed = new Map<string, Node>();
  for (const [name, data] of parts) {
    if (!ALLOWED_PART.test(name)&&!(financial&&name==="xl/worksheets/sheet4.xml")) throw Error("Unsupported part");
    // Defer worksheets until their named sheet, column and row limits are known.
    if (name.startsWith("xl/worksheets/")) continue;
    const node = xml(data, name, headers.length);
    if (!name.startsWith("xl/worksheets/") && name !== "xl/sharedStrings.xml") {
      const expected = expectedXmlNamespace(name);
      const check = (value: Node) => {
        if (expected && value.uri !== expected)
          throw Error("Namespace mismatch");
        for (const child of value.children) check(child);
      };
      check(node);
    }
    parsed.set(name, node);
  }
  const get = (name: string) => {
    const part = parsed.get(name);
    if (!part) throw Error("Missing part");
    return part;
  };
  const types = get("[Content_Types].xml");
  if (types.name !== "Types") throw Error("Types");
  const overrides = new Map<string, string>();
  for (const node of types.children) {
    if (node.name === "Override") {
      if (overrides.has(node.attrs.PartName)) throw Error("Type");
      overrides.set(node.attrs.PartName, node.attrs.ContentType);
    } else if (
      node.name !== "Default" ||
      !["xml", "rels"].includes(node.attrs.Extension) ||
      ![
        "application/xml",
        "application/vnd.openxmlformats-package.relationships+xml",
      ].includes(node.attrs.ContentType)
    )
      throw Error("Type");
  }
  const permittedTypes = new Map([
    [
      "/xl/workbook.xml",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml",
    ],
    ...(financial?[1,2,3,4]:[1,2,3]).map(
      (i) =>
        [
          `/xl/worksheets/sheet${i}.xml`,
          "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml",
        ] as [string, string],
    ),
    [
      "/xl/styles.xml",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml",
    ],
    [
      "/xl/sharedStrings.xml",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml",
    ],
    [
      "/xl/theme/theme1.xml",
      "application/vnd.openxmlformats-officedocument.theme+xml",
    ],
    [
      "/docProps/core.xml",
      "application/vnd.openxmlformats-package.core-properties+xml",
    ],
    [
      "/docProps/app.xml",
      "application/vnd.openxmlformats-officedocument.extended-properties+xml",
    ],
  ]);
  for (const [name, type] of overrides)
    if (permittedTypes.get(name) !== type || !parts.has(name.slice(1)))
      throw Error("Content type");
  if (
    overrides.get("/xl/workbook.xml") !==
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"
  )
    throw Error("Workbook type");
  function relationships(node: Node, base: string) {
    if (node.name !== "Relationships") throw Error("Rels");
    const refs = new Map<string, { target: string; type: string }>();
    for (const rel of node.children) {
      const target = rel.attrs.Target,
        type = rel.attrs.Type;
      if (
        rel.name !== "Relationship" ||
        rel.attrs.TargetMode ||
        !target ||
        target.includes("..") ||
        target.includes("\\") ||
        target.includes(":") ||
        refs.has(rel.attrs.Id)
      )
        throw Error("Relationship");
      // A rooted OOXML part URI is valid; it stays inside the already validated ZIP map, never a filesystem path.
      const resolved = target.startsWith("/") ? target.slice(1) : base + target;
      if (
        !parts.has(resolved) ||
        ![
          OFFICE + "officeDocument",
          OFFICE + "worksheet",
          OFFICE + "styles",
          OFFICE + "sharedStrings",
          OFFICE + "theme",
          OFFICE + "extended-properties",
          "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties",
        ].includes(type)
      )
        throw Error("Relationship");
      refs.set(rel.attrs.Id, { target: resolved, type });
    }
    return refs;
  }
  const rootRefs = relationships(get("_rels/.rels"), "");
  if (
    [...rootRefs.values()].filter(
      (v) =>
        v.type === OFFICE + "officeDocument" && v.target === "xl/workbook.xml",
    ).length !== 1
  )
    throw Error("Workbook");
  const refs = relationships(get("xl/_rels/workbook.xml.rels"), "xl/");
  const book = get("xl/workbook.xml");
  if (book.name !== "workbook") throw Error("Workbook");
  const sheets = children(child(book, "sheets"), "sheet");
  if (sheets.length !== sheetNames.length) throw Error("Sheets");
  const sharedNode = parsed.get("xl/sharedStrings.xml");
  const shared = sharedNode
    ? children(sharedNode, "si").map((si) =>
        si.children
          .map((n) =>
            n.name === "t"
              ? n.text
              : children(n, "t")
                  .map((t) => t.text)
                  .join(""),
          )
          .join(""),
      )
    : [];
  if (
    shared.length > Math.max(40000, headers.length * 5001 + 1000) ||
    shared.some((s) => s.length > 2000)
  )
    throw Error("Shared strings");
  const data = new Map<string, string[][]>();
  const used = new Set<string>();
  for (const sheet of sheets) {
    const name = sheet.attrs.name,
      ref = refs.get(sheet.attrs.id);
    if (
      !sheetNames.includes(name) ||
      data.has(name) ||
      (sheet.attrs.state && sheet.attrs.state !== "visible") ||
      !ref ||
      ref.type !== OFFICE + "worksheet" ||
      used.has(ref.target) ||
      overrides.get("/" + ref.target) !==
        "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"
    )
      throw Error("Sheet");
    used.add(ref.target);
    const columns = name === sheetNames[0] ? 1 : name===sheetNames[3]?4:headers.length;
    const maxRows =
      financial ? (name===sheetNames[1]?101:name===sheetNames[3]?5001:100) : name === "Malumotlar" ? (kind.startsWith("schedule") ? 31 : kind==="pupils" ? PUPIL_IMPORT_MAX_ROWS+1 : (kind==="classes"||kind==="staff") ? 501 : 5001) : 100;
    const financeNumbers=financial&&name===sheetNames[1]?financeImports[financial].numbers:undefined;
    const reader = rowCollector(shared, columns, maxRows,financeNumbers);
    const bytes = parts.get(ref.target);
    if (!bytes) throw Error("Missing part");
    const sheetNode = xml(bytes, ref.target, headers.length, reader.add,financeNumbers!==undefined);
    data.set(name, cells(sheetNode, shared, columns, maxRows, reader.result));
  }
  // An unreferenced permitted part is still scanned; hidden unsafe XML cannot
  // escape validation merely because the workbook does not link to it.
  for (const [name, bytes] of parts)
    if (name.startsWith("xl/worksheets/") && !used.has(name))
      xml(bytes, name, headers.length);

  if (data.get(sheetNames[0])?.[0]?.[0] !== version) throw Error("Version");
  const rows = data.get(sheetNames[1])!;
  if (JSON.stringify(rows[0]) !== JSON.stringify(headers))
    throw Error("Headers");
  return rows.slice(1);
}
type ParserSlot = {
  worker: Worker;
  ready: Promise<void>;
  busy: boolean;
  disposed: boolean;
};
const parserSlots = new Set<ParserSlot>();
// Blank, single-use workers are prepared before files arrive. At most two
// workers exist, including idle/busy/terminating slots; file budgets start at
// parseInWorker invocation and are never reset by the readiness handshake.
function prepareParserSlots() {
  if (!isMainThread) return;
  while (parserSlots.size < 2) {
    const worker = new Worker(
      __filename.endsWith(".js")
        ? __filename
        : resolvePath(__dirname, "../dist/teacher-xlsx.js"),
      {
        execArgv: [],
        workerData: { warmParser: true },
        resourceLimits: {
          maxOldGenerationSizeMb: 128,
          maxYoungGenerationSizeMb: 16,
          stackSizeMb: 4,
        },
      },
    );
    let ready!: () => void, failed!: (e: Error) => void;
    const slot: ParserSlot = {
      worker,
      ready: new Promise<void>((resolve, reject) => {
        ready = resolve;
        failed = reject;
      }),
      busy: false,
      disposed: false,
    };
    // A worker startup failure remains a safe failed parser, never an unhandled
    // rejection or an automatic crash/restart loop.
    void slot.ready.catch(() => {});
    worker.on("message", (value) => {
      if (value?.parserReady === true) ready();
    });
    worker.on("error", () => {
      failed(Error("Parser startup"));
    });
    worker.once("exit", () => {
      slot.disposed = true;
      parserSlots.delete(slot);
      failed(Error("Parser stopped"));
    });
    worker.unref();
    parserSlots.add(slot);
  }
}
export function parseInWorker(
  buffer: Buffer,
  kind: ImportKind = "teachers",
): Promise<string[][]> {
  schema(kind);
  prepareParserSlots();
  const slot = [...parserSlots].find((s) => !s.busy && !s.disposed);
  if (!slot) return Promise.reject(Error("Parser busy"));
  slot.busy = true;
  slot.worker.ref();
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => finish(Error("Parser timeout")), 5000);
    function finish(error: Error | null, rows?: string[][]) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      slot!.disposed = true;
      // Destroy the entire used worker before refilling: no file, rows, parser
      // state or authenticated user's data is reused for a different request.
      void slot!.worker.terminate().finally(() => {
        parserSlots.delete(slot!);
        prepareParserSlots();
        if (error) reject(error);
        else resolve(rows!);
      });
    }
    slot.worker.on("message", (value) => {
      if (value?.parserReady === true) return;
      value?.ok ? finish(null, value.rows) : finish(Error("Invalid XLSX"));
    });
    slot.worker.once("error", () => finish(Error("Parser budget")));
    slot.worker.once("exit", () => {
      if (!done) finish(Error("Parser stopped"));
    });
    void slot.ready
      .then(() => {
        if (!done) slot.worker.postMessage({ buffer, kind });
      })
      .catch(() => finish(Error("Parser stopped")));
  });
}
if (isMainThread) prepareParserSlots();
if (!isMainThread && parentPort && workerData?.warmParser === true) {
  parentPort.once("message", (input) => {
    parseTeacherXlsx(Buffer.from(input.buffer), input.kind)
      .then((rows) => parentPort!.postMessage({ ok: true, rows }))
      .catch(() => parentPort!.postMessage({ ok: false }));
  });
  parentPort.postMessage({ parserReady: true });
}
