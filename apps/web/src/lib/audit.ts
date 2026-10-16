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
  JOURNAL_LESSON_OPENED: 'Sanali jurnal darsi ochildi',
  JOURNAL_SAVED: 'Baho, davomat yoki dars mavzusi saqlandi',
  JOURNAL_ASSESSMENT_CREATED: 'Baholash ishi yaratildi',
  JOURNAL_LESSON_CANCELLED: 'Sanali jurnal darsi bekor qilindi',
  GRADING_POLICY_CREATED: 'Baholash siyosati tasdiqlandi',
  JOURNAL_TERM_CLOSED: 'Chorak natijalari yakunlandi',
  JOURNAL_TERM_REOPENED: 'Chorak jurnali qayta ochildi',
  JOURNAL_GRANT_CREATED: 'Jurnalga vaqtli ruxsat berildi',
  JOURNAL_GRANT_REVOKED: 'Jurnalga vaqtli ruxsat bekor qilindi',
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
  TERM_CREATED: "Chorak yaratildi",
  TERM_UPDATED: "Chorak o‘zgardi",
  SUBJECT_CREATED: "Fan yaratildi",
  SUBJECT_UPDATED: "Fan o‘zgardi",
  ROOM_CREATED: "Xona yaratildi",
  ROOM_UPDATED: "Xona o‘zgardi",
  SUBJECT_DELETED: "Fan o‘chirildi",
  ROOM_DELETED: "Xona o‘chirildi",
  STAFF_CREATED: "Xodim kartasi yaratildi",
  STAFF_UPDATED: "Xodim kartasi o‘zgardi",
  STAFF_ARCHIVED: "Xodim arxivlandi",
  STAFF_RESTORED: "Xodim kartasi tiklandi",
  TEACHER_IMPORT_CHECKED: "O‘qituvchilar importi tekshirildi",
  TEACHER_IMPORT_COMPLETED: "O‘qituvchilar importi saqlandi",
  CLASS_CREATED: "Sinf yaratildi",
  CLASS_UPDATED: "Sinf o‘zgardi",
  STUDENT_EXPORT_PREPARED: "O‘quvchilar Excel eksporti tayyorlandi",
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
  GROUP_SCHEME_CREATED: "Guruh sxemasi yaratildi",
  GROUP_SCHEME_UPDATED: "Guruh sxemasi o‘zgardi",
  GROUP_SCHEME_DELETED: "Guruh sxemasi o‘chirildi",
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
export function changes(event: Audit) {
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
      return valueNames[value] ?? value;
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
        !["id", "version"].includes(key) &&
        JSON.stringify(event.before?.[key]) !==
          JSON.stringify(event.after?.[key]),
    )
    .map((key) => ({
      key,
      label: fieldNames[key] ?? key,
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
