export type Audit = {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityId: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  reason: string | null;
  createdAt: string;
};
export type AuditPage = { items: Audit[]; nextCursor: string | null };
export const actionNames: Record<string, string> = {
  ATTENDANCE_EXCUSE_CREATED:'Sababli yo‘qlik arizasi yaratildi',
  ATTENDANCE_EXCUSE_APPROVED:'Sababli yo‘qlik tasdiqlandi',
  ATTENDANCE_EXCUSE_REJECTED:'Sababli yo‘qlik rad etildi',
  ATTENDANCE_EXCUSE_CANCELLED:'Sababli yo‘qlik bekor qilindi',
  ATTENDANCE_EXCUSE_ENDED:'Sababli yo‘qlik muddatidan oldin yakunlandi',
  ATTENDANCE_EXCUSE_MERGED:'Kesishgan yo‘qliklar birlashtirildi',
  ATTENDANCE_EXCUSE_DOCUMENT_SAVED:'Yo‘qlik hujjati biriktirildi',
  ATTENDANCE_EXCUSE_DOCUMENT_REQUESTED:'Yo‘qlik uchun hujjat so‘raldi',
  ATTENDANCE_EXCUSE_APPLIED:'Davomat sababli yo‘qlikka o‘zgardi',
  ATTENDANCE_EXCUSE_RESTORED:'Yo‘qlikdan oldingi davomat tiklandi',
  ATTENDANCE_EXCUSE_EXPORTED:'Sababli yo‘qliklar eksport qilindi',
  JOURNAL_EXCUSE_CONTROL:'Nazorat ishida qatnashmaganlik qayd etildi',

  EXAM_QUESTION_SAVED:'Imtihon savoli saqlandi',
  EXAM_CREATED:'Imtihon qoralamasi yaratildi',
  EXAM_UPDATED:'Imtihon qoralamasi o‘zgardi',
  EXAM_VARIANT_SAVED:'Imtihon varianti yaratildi',
  EXAM_VARIANT_DELETED:'Imtihon varianti olib tashlandi',
  EXAM_PLANNED:'Imtihon rejalashtirildi',
  EXAM_GRADING_OPENED:'Imtihon baholashi ochildi',
  EXAM_APPROVED:'Imtihon natijalari tasdiqlandi',
  EXAM_PUBLISHED:'Imtihon natijalari e’lon qilindi',
  EXAM_REOPENED:'Imtihon tuzatish uchun qayta ochildi',
  EXAM_CANCELLED:'Imtihon bekor qilindi',
  EXAM_ATTEMPT_CREATED:'Imtihon urinishi yaratildi',
  EXAM_ATTEMPT_STARTED:'O‘quvchi imtihonni boshladi',
  EXAM_ATTEMPT_ANSWERS_SAVED:'Imtihon javoblari saqlandi',
  EXAM_ATTEMPT_SUBMITTED:'Imtihon urinishi yakunlandi',
  EXAM_ATTEMPT_GRADED:'Imtihon urinishi baholandi',
  EXAM_ATTEMPT_RETAKE_CREATED:'Qayta topshirishga ruxsat berildi',
  EXAM_EXPORT_PREPARED:'Imtihon fayli eksport qilindi',

  COMMUNITY_PERMISSION_CHANGED:'Xabarlar va KPI vakolatlari o‘zgardi',COMMUNICATION_CREATED:'Xabar yoki e’lon qoralamasi yaratildi',COMMUNICATION_PUBLISHED:'Xabar yoki e’lon tasdiqlandi',COMMUNICATION_WITHDRAWN:'Xabar yoki e’lon yakunlandi',COMMUNICATION_SMS_STARTED:'SMS navbati tasdiqlanib ishga tushirildi',COMMUNICATION_SMS_ATTEMPT:'SMS yuborish boshlandi',COMMUNICATION_SMS_RESULT:'SMS holati qayd etildi',SMS_BUDGET_CHANGED:'SMS oylik limiti yoki band qilingan segmentlar o‘zgardi',POINT_CRITERION_SAVED:'O‘quvchi ball mezoni saqlandi',STUDENT_POINT_GIVEN:'O‘quvchiga ball berildi',STUDENT_POINT_VOIDED:'O‘quvchi balli bekor qilindi',KPI_POLICY_CREATED:'KPI siyosati yaratildi',KPI_RESULT_SAVED:'KPI qoralamasi hisoblandi',KPI_RESULT_APPROVED:'KPI natijasi tasdiqlandi',KPI_RESULT_VOIDED:'KPI tasdig‘i bekor qilindi',
  FINANCE_POLICY_CHANGED:'To‘lov siyosati o‘zgardi',FINANCE_PERMISSION_CHANGED:'Moliya vakolatlari o‘zgardi',FINANCE_SERVICE_CHANGED:'Moliyaviy xizmat o‘zgardi',FINANCE_TARIFF_CREATED:'Yangi tarif tasdiqlandi',FINANCE_CONTRACT_CHANGED:'Shartnoma versiyasi saqlandi',FINANCE_DISCOUNT_CHANGED:'Individual chegirma tasdiqlandi',FINANCE_INVOICE_DRAFTED:'Hisob qoralamasi tayyorlandi',FINANCE_INVOICE_ISSUED:'Hisob chiqarildi',FINANCE_INVOICE_CANCELLED:'Hisob bekor qilindi',FINANCE_POSTED:'Moliyaviy operatsiya qayd etildi',FINANCE_PAYMENT_DRAFTED:'To‘lov qoralamasi yaratildi',FINANCE_PAYMENT_DRAFT_CHANGED:'To‘lov qoralamasi tasdiqlandi yoki bekor qilindi',FINANCE_APPROVAL_REQUESTED:'Moliyaviy tasdiq so‘raldi',FINANCE_APPROVAL_DECIDED:'Direktor moliyaviy qaror berdi',FINANCE_APPROVAL_EXECUTED:'Tasdiqlangan moliyaviy amal bajarildi',FINANCE_PERIOD_CHANGED:'Moliyaviy davr holati o‘zgardi',FINANCE_OPENING_RECORDED:'Boshlang‘ich qarz/avans kiritildi',FINANCE_RECEIPT_DOWNLOADED:'Ichki kvitansiya yuklab olindi',FINANCE_EXPORTED:'Moliya sahifasi eksport qilindi',FINANCE_ACCOUNT_CREATED:'Buxgalter akkaunti yaratildi',FINANCE_ACCOUNT_STATE_CHANGED:'Buxgalter kirishi o‘zgardi',
  JOURNAL_LESSON_OPENED: 'Sanali jurnal darsi ochildi',
  JOURNAL_SAVED: 'Baho, davomat yoki dars mavzusi saqlandi',
  JOURNAL_ASSESSMENT_CREATED: 'Baholash ishi yaratildi',
  JOURNAL_LESSON_CANCELLED: 'Sanali jurnal darsi bekor qilindi',
  GRADING_POLICY_CREATED: 'Baholash siyosati tasdiqlandi',
  JOURNAL_TERM_CLOSED: 'Chorak natijalari yakunlandi',
  JOURNAL_TERM_REOPENED: 'Chorak jurnali qayta ochildi',
  JOURNAL_GRANT_CREATED: 'Jurnalga vaqtli ruxsat berildi',
  JOURNAL_GRANT_REVOKED: 'Jurnalga vaqtli ruxsat bekor qilindi',
  STAFF_ACCESS_PERMISSION_CHANGED:'Xodimlarning kirish kartalari vakolati o‘zgardi',STAFF_CARDS_ISSUED:'Vaqtinchalik kirish kartalari yaratildi',STAFF_LOGINS_EXPORTED:'Xodimlarning login kartalari eksport qilindi',STAFF_TEMPORARY_CARDS_EXPORTED:'Vaqtinchalik parolli kartalar eksport qilindi',
  USER_SECURITY_DENIED:'Xavfsizlik tasdig‘i rad etildi',USER_CREATED:'Foydalanuvchi yaratildi',USER_SECURITY_CHANGED:'Kirish xavfsizligi yangilandi',USER_SESSION_REVOKED:'Sessiya yakunlandi',USER_PASSWORD_CHANGED:'Foydalanuvchi parolini almashtirdi',
  REPORT_EXPORTED:'Hisobot eksport qilindi',
  JOURNAL_EXPORTED: 'Elektron jurnal Excelga eksport qilindi',
  ACADEMIC_ACCOUNT_STATE_CHANGED: 'Akademik akkauntning kirish huquqi o‘zgardi',
  ACADEMIC_ACCOUNT_CREATED: 'Jurnal uchun shaxsiy akkaunt yaratildi',
  JOURNAL_PERMISSION_CHANGED: 'Yordamchining jurnal huquqlari o‘zgardi',
  DIRECTOR_CREATED: "Direktor yaratildi",
  MFA_ENABLED: "Autentifikator ulandi",
  LOGIN: "Tizimga kirdi",
  RECOVERY_LOGIN: "Zaxira kodi bilan kirdi",
  LOGOUT: "Tizimdan chiqdi",
  LOGIN_DENIED: "Kirish rad etildi",
  ACCESS_DENIED: "Amalga ruxsat rad etildi",
  SCHEDULE_TIMES_REMOVED: 'Dars vaqti tartibi ro‘yxatdan olindi', SCHEDULE_TIMES_CREATED: 'Dars vaqtlari yaratildi', SCHEDULE_TIMES_CHANGED: 'Dars vaqtlari yangi davrdan o‘zgartirildi', SCHEDULE_LESSON_CREATED: 'Dars jadvalga qo‘shildi', SCHEDULE_LESSON_CHANGED: 'Jadvaldagi dars tahrirlandi', SCHEDULE_LESSON_ENDED: 'Jadvaldagi dars yakunlandi',
  SCHEDULE_EXPORT_PREPARED: "Dars jadvali Excel eksporti tayyorlandi",
  SCHEDULE_IMPORT_CHECKED: "Dars jadvali importi tekshirildi",
  SCHEDULE_IMPORT_COMPLETED: "Dars jadvali Excel orqali saqlandi",
  SCHEDULE_IMPORT_CANCELLED: "Dars jadvali importi bekor qilindi",
  SCHEDULE_QUARTER_COPIED: "Dars jadvali yangi chorakka nusxalandi",
  SCHOOL_UPDATED: "Maktab sozlamalari o‘zgardi",
  ACADEMIC_YEAR_CREATED: "O‘quv yili yaratildi",
  ACADEMIC_YEAR_UPDATED: "O‘quv yili o‘zgardi",
  ACADEMIC_YEAR_DELETED: "O‘quv yili o‘chirildi",
  TERM_DELETED: "Chorak o‘chirildi",
  TERM_CREATED: "Chorak yaratildi",
  TERM_UPDATED: "Chorak o‘zgardi",
  SUBJECT_CREATED: "Fan yaratildi",
  SUBJECT_UPDATED: "Fan o‘zgardi",
  ROOM_CREATED: "Xona yaratildi",
  ROOM_UPDATED: "Xona o‘zgardi",
  CATALOG_IMPORT_CHECKED: "Fan/xona importi tekshirildi",
  CATALOG_IMPORT_COMMITTED: "Fan/xona importi saqlandi",
  SUBJECT_DELETED: "Fan o‘chirildi",
  ROOM_DELETED: "Xona o‘chirildi",
  STAFF_CREATED: "Xodim kartasi yaratildi",
  STAFF_DELETED: "Xodim o‘chirildi",
  STAFF_EXPORTED: "Xodimlar eksport qilindi",
  STAFF_IMPORT_CHECKED: "Xodim importi tekshirildi",
  STAFF_IMPORT_COMPLETED: "Xodimlar import qilindi",
  STAFF_UPDATED: "Xodim kartasi o‘zgardi",
  STAFF_ARCHIVED: "Xodim arxivlandi",
  STAFF_RESTORED: "Xodim kartasi tiklandi",
  TEACHER_IMPORT_CHECKED: "O‘qituvchilar importi tekshirildi",
  TEACHER_IMPORT_COMPLETED: "O‘qituvchilar importi saqlandi",
  CLASS_CREATED: "Sinf yaratildi",
  CLASS_UPDATED: "Sinf o‘zgardi",
  CLASS_DELETED: "Sinf o‘chirildi",
  STUDENT_EXPORT_PREPARED: "O‘quvchilar Excel eksporti tayyorlandi",
  STUDENT_PHOTO_UPDATED: "O‘quvchi rasmi yangilandi",
  STUDENT_PHOTO_REMOVED: "O‘quvchi rasmi olib tashlandi",
  STUDENT_DELETED: "Xato kiritilgan o‘quvchi kartasi o‘chirildi",
  STUDENT_RETURNED: "O‘quvchi maktabga qaytdi",
  PUPIL_IMPORT_CHECKED: "O‘quvchilar importi tekshirildi",
  PUPIL_IMPORT_COMPLETED: "O‘quvchilar importi saqlandi",
  STUDENT_CREATED: "O‘quvchi kartasi yaratildi",
  STUDENT_UPDATED: "O‘quvchi kartasi o‘zgardi",
  STUDENT_ENROLLED: "O‘quvchi sinfga qabul qilindi",
  STUDENT_CLASS_CHANGED: "O‘quvchi sinfi o‘zgardi",
  STUDENT_STATUS_CHANGED: "O‘quvchi holati o‘zgardi",
  GUARDIAN_CREATED: "Vasiy kartasi yaratildi",
  GUARDIAN_UPDATED: "Vasiy kartasi o‘zgardi",
  GUARDIAN_LINK_CONFIRMED: "Vasiy bog‘lanishi tasdiqlandi",
  GUARDIAN_LINK_REVOKED: "Vasiy bog‘lanishi bekor qilindi",
  STUDENT_IMPORT_CHECKED: "O‘quvchilar importi tekshirildi",
  STUDENT_IMPORT_COMPLETED: "O‘quvchilar importi saqlandi",
  CLASS_GROUP_CREATED: "Sinflar fan guruhlariga bo‘lindi",
  CLASS_GROUP_ADDED: "Sinf guruhi qo‘shildi",
  CLASS_GROUP_REBALANCED: "Sinf guruhlari qayta taqsimlandi",
  CLASS_GROUP_MOVED: "O‘quvchi sinf guruhida ko‘chirildi",
  CLASS_GROUP_CHANGED: "Sinf guruhi yangilandi",
  CLASS_GROUP_ADOPTED: "Sinf guruhi yangi tartibga o‘tkazildi",
  CLASS_GROUP_CONFIRMED: "Guruh o‘zgarishlari tasdiqlandi",
  CLASS_GROUP_HISTORY_EXPORTED: "Guruh a’zolik tarixi eksport qilindi",
  SUBJECT_GROUP_MODE_CHANGED: "Fanning guruhlarga bo‘linishi yangilandi",
  GROUP_SCHEME_CREATED: "Guruh sxemasi yaratildi",
  GROUP_SCHEME_UPDATED: "Guruh sxemasi o‘zgardi",
  GROUP_SCHEME_DELETED: "Guruh sxemasi o‘chirildi",
  GROUP_DIRECTORY_CHANGED: "Guruh ro‘yxatidan o‘zgartirildi",
  GROUP_DIRECTORY_EXPORTED: "Guruh o‘quvchilari eksport qilindi",
  GROUP_DIRECTORY_PRINTED: "Guruh davomat varag‘i chop etishga tayyorlandi",
  GROUP_LOAD_SETTINGS_CHANGED: "Guruh yuklamasi chegaralari o‘zgartirildi",
  CLASS_TEACHING_PLAN_CREATED: "Fan rejasi yaratildi",
  CLASS_TEACHING_PLAN_ENDED: "Fan rejasi yakunlandi",
  TEACHING_GROUP_CREATED: "Guruh yaratildi",
  GROUP_EXPORT_PREPARED: "Guruhlar uchun Excel eksporti tayyorlandi",
  TEACHING_GROUP_DELETED: "Foydalanilmagan guruh o‘chirildi",
  TEACHING_GROUP_UPDATED: "Guruh o‘zgardi",
  GROUP_TEACHER_CHANGED: "Guruh o‘qituvchisi almashdi",
  GROUP_MEMBERS_ADDED: "O‘quvchilar guruhga biriktirildi",
  GROUP_MEMBERS_MOVED: "O‘quvchilar boshqa guruhga ko‘chirildi",
  GROUP_MEMBERS_ENDED: "Guruh a’zoligi yakunlandi",
  GROUP_IMPORT_CHECKED: "Guruh taqsimlash fayli tekshirildi",
  GROUP_IMPORT_COMPLETED: "Guruh taqsimlash importi saqlandi",
  GROUP_IMPORT_CANCELLED: "Guruh taqsimlash importi bekor qilindi",
};
export const roleNames: Record<string, string> = {
  DIRECTOR: "Direktor",
  ASSISTANT: "Yordamchi admin",
  TEACHER: "O‘qituvchi",
  ACCOUNTANT: "Buxgalter",
  PARENT: "Ota-ona",
  STUDENT: "O‘quvchi",
  ANONYMOUS: "Kirish urinishi",
};
export const fieldNames: Record<string, string> = {
  examId:'Imtihon',variantId:'Imtihon varianti',questionCount:'Savollar soni',scopeCount:'Sinf/guruhlar soni',variantCount:'Variantlar soni',rawScore:'Yig‘ilgan ball',percent:'Natija, foiz',answered:'Javob berilgan savollar',number:'Urinish raqami',deadline:'Topshirish muddati',

  replacesId: 'Oldingi siyosat versiyasi',
  topic: 'Dars mavzusi', privateNote: 'O‘qituvchining shaxsiy qaydi', marks: 'Baho o‘zgarishlari', attendance: 'Davomat o‘zgarishlari', late: 'Kech kiritilgan yozuv', minimumCount: 'Minimal baholar soni', rounding: 'Yaxlitlash', annualPrecision: 'Yillik hisoblash aniqligi', retake: 'Qayta topshirish qoidasi', policyIds: 'Formula versiyalari', results: 'Yakunlangan natijalar soni', scopeId: 'Sinf yoki guruh manbasi', profileId: 'Profil', canRead: 'Jurnalni ko‘rish', canCorrect: 'Jurnalni tuzatish', canReopen: 'Jurnalni qayta ochish',
  termId: "Chorak IDsi",
  sourceTermId: "Manba chorak IDsi",
  targetTermId: "Yangi chorak IDsi",
  sourceDate: "Nusxa olingan sana",
  lessons: "Darslar va saqlangan davrlar",
  employeeNo: "Xodim raqami",
  lastName: "Familiya",
  firstName: "Ism",
  middleName: "Otasining ismi",
  kind: "Xodim turi",
  position: "Lavozim",
  subjectIds: "Fan IDlari",
  contactChanged: "Telefon o‘zgartirildi",
  total: "Qatorlar",
  errors: "Xatolar",
  accepted: "Saqlangan yozuvlar",
  name: "Nom",
  shortName: "Qisqa nom",
  slogan: "Shior",
  color: "Rang",
  buttonColor: "Tugmalar rangi",
  logoBackground: "Logo orqa fon rangi",
  startDate: "Boshlanish sanasi",
  endDate: "Tugash sanasi",
  status: "Holat",
  code: "Kod",
  order: "Chorak tartibi",
  capacity: "Sig‘im",
  type: "Xona turi",
  active: "Faollik",
  grade: "Sinf bosqichi",
  label: "Sinf belgisi",
  shift: "Smena",
  mainRoomId: "Asosiy xona IDsi",
  academicYearId: "O‘quv yili IDsi",
  groupMembershipsEnded: "Yakunlangan guruh a’zoliklari",
  membersEnded: "Yakunlangan a’zoliklar",
  schemeId: "Sxema IDsi",
  teacherId: "O‘qituvchi IDsi",
  deleted: "O‘chirildi",
  teacherAssignments: "Oldingi o‘qituvchi davrlari",
  teacherAssignmentsCancelled: "Bekor qilingan o‘qituvchi davrlari",
  subjectId: "Fan IDsi",
  classIds: "Sinflar IDlari",
  studentIds: "O‘quvchilar IDlari",
  fromGroupId: "Oldingi guruh IDsi",
  level: "Daraja",
};
Object.assign(fieldNames, {
  students: "O‘quvchilar soni",
  guardians: "Vasiyli kartalar soni",
  scope: "Eksport qamrovi",
  format: "Fayl formati",
  studentNo: "O‘quvchi raqami",
  gender: "Jins",
  birthDate: "Tug‘ilgan sana",
  changedFields: "O‘zgargan maydonlar",
  date: "Amal sanasi",
  classId: "Sinf IDsi",
  guardianId: "Vasiy IDsi",
  relationship: "Qarindoshlik",
  primaryContact: "Asosiy aloqa",
  financialAccess: "Moliyaviy ma’lumot vakolati",
  notifications: "Bildirishnomalar",
  revoked: "Bog‘lanish bekor qilindi",
  guardianAttached: "Vasiy biriktirildi",
  secondaryPhone: "Qo‘shimcha telefon",
  email: "Email",
  telegram: "Telegram",
  mode: "Rejim",
  unchanged: "O‘zgarishsiz yozuvlar",
});
const valueNames: Record<string, string> = {
  ALL: "Barcha o‘quvchilar",
  CREATE: "Yangi o‘quvchilar",
  CONTACTS: "Mavjud kartalarga vasiy qo‘shish",
  TEACHER: "O‘qituvchi",
  STAFF: "Boshqa xodim",
  READY: "Tayyor",
  INVALID: "Xatolar bor",
  COMPLETED: "Saqlangan",
  DRAFT: "Qoralama",
  ACTIVE: "Faol",
  CLOSED: "Yopilgan",
  ARCHIVED: "Arxiv",
  PLANNED: "Rejalashtirilgan",
  OPEN: "Ochiq",
  MORNING: "1-smena",
  AFTERNOON: "2-smena",
  FULL_DAY: "To‘liq kun",
  GENERAL: "Dars xonasi",
  LAB: "Laboratoriya",
  SPORT: "Sport xonasi",
  OTHER: "Boshqa",
  PAUSED: "To‘xtatilgan",
  WITHDRAWN: "Chiqarilgan",
  GRADUATED: "Bitirgan",
  UNKNOWN: "Ko‘rsatilmagan",
  MALE: "O‘g‘il bola",
  FEMALE: "Qiz bola",
  MOTHER: "Ona",
  FATHER: "Ota",
  GUARDIAN: "Vasiy",
  WHOLE_CLASS: "Butun sinf",
  INTERNAL_GROUP: "Sinf ichidagi guruh",
  LEVEL_GROUP: "Daraja guruhi",
  CANCELLED: "Bekor qilingan",
};
export function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Ha" : "Yo‘q";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}
const financeFields:Record<string,string>={kind:'Moliyaviy amal turi',amount:'Summa, UZS',invoiceDelta:'Hisob summasi o‘zgarishi, UZS',cashDelta:'Pul tushumi o‘zgarishi, UZS',debtDelta:'Qarz o‘zgarishi, UZS',advanceDelta:'Avans o‘zgarishi, UZS',canRead:'Moliyani ko‘rish',canWrite:'Moliyaga yozish',canExport:'Moliyaviy eksport',contract:'Shartnoma',version:'Shartnoma shartlari versiyasi',billMonths:'To‘lanadigan oylar',serviceIds:'Xizmatlar',dueDay:'Oxirgi to‘lov kuni',total:'Hisob summasi, UZS',lines:'Hisob tarkibi',paidAt:'Pul amali sanasi',dueDate:'To‘lov muddati',receiptNumber:'Kvitansiya raqami',payerName:'To‘lovchi',reference:'Tasdiqlovchi hujjat',note:'Izoh',decisionReason:'Qaror sababi',approval:'Moliyaviy tasdiq',payload:'Tasdiqlanadigan mazmun',snapshot:'Davr yakunidagi qoldiq nusxasi',closedAt:'Davr yopilgan vaqt',startMonth:'Boshlanish oyi',endMonth:'Oxirgi oydan keyingi chegara',value:'Chegirma miqdori',contractId:'Shartnoma',serviceId:'Xizmat',invoiceId:'Hisob',sourceId:'Pul manbasi',approvalId:'Tasdiq',pricingHash:'Narx nusxasi xeshi'};
const financeValues:Record<string,string>={PAYMENT:'To‘lov',INVOICE:'Hisob chiqarish',ALLOCATE:'Pulni hisobga taqsimlash',ADJUSTMENT:'Hisobni tuzatish',CANCEL_INVOICE:'Hisobni bekor qilish',REVERSE:'Xato to‘lovni bekor qilish',REFUND:'Pul qaytarish',OPENING:'Boshlang‘ich qoldiq',PENDING:'Tasdiq kutilmoqda',APPROVED:'Tasdiqlangan',REJECTED:'Rad etilgan',EXECUTED:'Bajarilgan',ISSUED:'Chiqarilgan',PERCENT:'Foiz',FIXED:'Aniq summa',ENDED:'Tugatilgan'};
export function changes(event: Audit) {
  const finance=event.action.startsWith('FINANCE_');
  function formatted(key: string, value: unknown) {
    if (
      [
        "status",
        "shift",
        "type",
        "kind",
        "gender",
        "relationship",
        "scope",
        "mode",
      ].includes(key) &&
      typeof value === "string"
    )
      return (finance?financeValues[value]:undefined) ?? valueNames[value] ?? value;
    if (
      ["startDate", "endDate", "date"].includes(key) &&
      typeof value === "string"
    )
      return value.slice(0, 10).split("-").reverse().join(".");
    if (key === "changedFields" && Array.isArray(value))
      return value
        .map((field) => fieldNames[String(field)] ?? String(field))
        .join(", ");
    return displayValue(value);
  }
  const keys = new Set([
    ...Object.keys(event.before ?? {}),
    ...Object.keys(event.after ?? {}),
  ]);
  return [...keys]
    .filter(
      (key) =>
        key!=="id" && (key!=="version"||finance&&typeof event.after?.version==='object') &&
        JSON.stringify(event.before?.[key]) !==
          JSON.stringify(event.after?.[key]),
    )
    .map((key) => ({
      key,
      label: (finance?financeFields[key]:undefined) ?? fieldNames[key] ?? key,
      before: formatted(key, event.before?.[key]),
      after: formatted(key, event.after?.[key]),
    }));
}
export function changeSummary(event: Audit) {
  return (
    changes(event)
      .map((row) => `${row.label}: ${row.before} → ${row.after}`)
      .join(" · ") || "—"
  );
}
