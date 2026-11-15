export type JournalAccess = {
    read: boolean;
    correct: boolean;
    reopen: boolean;
    manage: boolean;
    staffId: string | null;
};
export type JournalPerson = {
    status?: string;
    id: string;
    studentId?: string;
    studentNo: string;
    lastName: string;
    firstName: string;
    middleName: string;
    eligibleKeys?: string[];
    attendance?: string;
    attendanceNote?: string;
    classCode?: string;
};
export type JournalTerm = {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    status: string;
    version: number;
};
export type JournalScope = {
    id: string;
    name: string;
    subjectId: string;
    subjectName: string;
    mode: string;
};
export type JournalCatalog = {
    school: {
        name: string;
        shortName: string;
        color: string;
        slogan: string;
    };
    years: {
        id: string;
        name: string;
        status: string;
    }[];
    terms: JournalTerm[];
    scopes: JournalScope[];
    yearId?: string;
    termId?: string;
    access: JournalAccess;
    serverNow: string;
};
export type JournalColumn = {
    substitution?:boolean;
    key: string;
    id: string | null;
    sourceId: string;
    date: string;
    ordinal: number;
    startMinute: number;
    endMinute: number;
    teacherName: string;
    topic: string;
    homework?:string;
    cancelled: boolean;
    quickEditable: boolean;
    reasonRequired: boolean;
    correctionReasonRequired: boolean;
};
export type JournalAssessment = {
    examId?:string|null;
    id: string;
    lessonId: string;
    kind: string;
    name: string;
    rootId: string | null;
};
export type JournalMark = {
    id: string;
    studentId: string;
    lessonId: string;
    assessmentId: string;
    score: number | null;
    status: string;
    comment: string;
    visibleComment: boolean;
    version: number;
    authorId: string;
};
export type JournalGrid = {
    grading?:{currentWeight:number;controlWeight:number;finalWeight:number;correctionDays?:number}|null;
    term: JournalTerm;
    columns: JournalColumn[];
    students: JournalPerson[];
    assessments: JournalAssessment[];
    marks: JournalMark[];
    averages: {
        studentId: string;
        average: number | null;
        value?:number|null;
        components?:Record<string,{count:number;average:number|null}>|null;
        count: number;
        status: string;
    }[];
    attendance: {
        lessonId: string;
        studentId: string;
        attendance: string;
    }[];
    total: number;
    page: number;
    hasNext: boolean;
    access: JournalAccess;
    serverNow: string;
};
export type JournalLesson = {
    substitutionId?:string|null;
    id: string;
    date: string;
    ordinal: number;
    subjectName: string;
    scopeName: string;
    teacherName: string;
    roomName: string;
    topic: string;
    homework?:string;
    privateNote: string;
    version: number;
    termId: string;
    scopeId: string;
    mode: string;
    cancelled: boolean;
    startMinute: number;
    endMinute: number;
};
export type JournalDetail = {
    correctionUntil?:string;
    gradingSettings?:{correctionDays:number;types:{code:string;name:string;group:string}[]};
    lesson: JournalLesson;
    students: JournalPerson[];
    assessments: JournalAssessment[];
    marks: JournalMark[];
    total: number;
    page: number;
    hasNext: boolean;
    editable: boolean;
    lockMessage: string;
    access: JournalAccess;
    teacherUserId: string | null;
    grants: {
        id: string;
        userId: string;
        expiresAt: string;
    }[];
    serverNow: string;
    retakeRoots: {
        id: string;
        name: string;
        kind: string;
        lessonId: string;
    }[];
};
export type GradingPolicy = {
    settings?:{currentWeight:number;controlWeight:number;finalWeight:number}|null;
    id: string;
    academicYearId: string;
    subjectId: string | null;
    classId: string | null;
    effectiveFrom: string;
    minimumCount: number;
    rounding: string;
    annualPrecision: string;
    retake: string;
    createdAt: string;
};
export type CalculatedResult = {
    sum: number;
    count: number;
    average: number | null;
    value: number | null;
    status: string;
    policyId: string | null;
    policy: GradingPolicy | null;
    sources: {
        id: string;
        score: number;
        date: string;
        kind: string;
        name: string;
    }[];
};
export type JournalResults = {
    students: (JournalPerson & {
        terms: {
            termId: string;
            final: boolean;
            result: CalculatedResult | null;
        }[];
        annual: number | null;
        annualStatus: string;
    })[];
    terms: JournalTerm[];
    total: number;
    page: number;
    hasNext: boolean;
    access: JournalAccess;
};
export type JournalReview = {
    missingTopicCount: number;
    activeGrantCount: number;
    schoolMissingCount: number;
    missingCount:number;
    missingGrades:{studentId:string;subjectId:string;studentName:string;subjectName:string;classCode:string}[];
    term: JournalTerm;
    state: {
        version: number;
        closedAt: string | null;
    } | null;
    missingTopics: {
        id: string;
        date: string;
        subjectName: string;
        scopeName: string;
        teacherName: string;
    }[];
    grants: {
        id: string;
        lessonId: string;
        expiresAt: string;
        reason: string;
    }[];
    access: JournalAccess;
};
export const attendanceNames: Record<string, string> = { UNKNOWN: 'Belgilanmagan', PRESENT: 'Keldi', ABSENT: 'Kelmadi', LATE: 'Kechikdi', EXCUSED: 'Sababli' };
export const markNames: Record<string, string> = { SCORED: 'Ball', PENDING: 'Baholanmagan', NOT_SUBMITTED: 'Topshirmagan', VOIDED: 'Bekor qilingan' };
export const resultNames: Record<string, string> = { INCOMPLETE:'Baho guruhlari to‘liq emas', NO_POLICY: 'Formula sozlanmagan', INSUFFICIENT: 'Ma’lumot yetarli emas', READY: 'Hisoblangan' };
export const journalName = (p: JournalPerson) => [p.lastName, p.firstName, p.middleName].filter(Boolean).join(' ');

export type QuickMarkResult = {
    lessonId: string;
    assessment: JournalAssessment;
    mark: JournalMark;
    average: JournalGrid['averages'][number] | null;
};

// Daily progress is visible before weighted control/final components exist.
// Quarter value/status remain authoritative and are never replaced by this mean.
export function dailyAverage(result: JournalGrid["averages"][number] | undefined): number | null {
  return result ? result.components ? result.components.CURRENT?.average ?? null : result.average : null;
}
