export type DirPerson = {
    id: string;
    firstName: string;
    lastName: string;
};
export type DirStudent = DirPerson & {
    studentNo: string;
    middleName: string;
    classCode: string;
    status?: string;
};
export type DirGroup = {
    capacityManaged?:boolean;
    id: string;
    schemeId: string;
    code: string;
    name: string;
    level: string;
    type: string;
    subject: {
        id: string;
        name: string;
    };
    classes: {
        id: string;
        code: string;
        grade: number;
        capacity: number;
    }[];
    teacher: DirPerson | null;
    count: number;
    capacity: number;
    room: {
        id: string;
        code: string;
        name?: string;
    } | null;
    roomId: string | null;
    startDate: string;
    endDate: string;
    at: string;
    active: boolean;
    version: number;
    full: boolean;
    canEdit: boolean;
    canDelete:boolean;
    cancelledAt:string|null;
    students?: DirStudent[];
};
export type DirMeta = {
    access: {
        manage: boolean;
        staffId: string | null;
    };
    years: {
        id: string;
        name: string;
        status: string;
    }[];
    subjects: {
        id: string;
        name: string;
    }[];
    classes: {
        id: string;
        code: string;
        grade: number;
        academicYearId: string;
    }[];
    teachers: (DirPerson & {
        subjects: {
            subjectId: string;
        }[];
    })[];
    rooms: {
        id: string;
        code: string;
        capacity: number;
    }[];
    load: {
        low: number;
        high: number;
        version: number;
    };
};
export type DirTeacher = {
    teacher: DirPerson;
    groups: DirGroup[];
    students: number;
    seats: number;
    load: string;
};
export type DirPupil = {
    student: DirStudent;
    groups: DirGroup[];
};
export type DirResult = {
    year: {
        id: string;
        name: string;
    } | null;
    access: DirMeta['access'];
    items: (DirGroup | DirTeacher | DirPupil)[];
    total: number;
    page: number;
    stats: {
        active: number;
        missing: number;
        full: number;
        unassigned: number;
    };
    missing: DirGroup[];
    missingTotal: number;
    load: DirMeta['load'];
};
export type DirFilter = {
    yearId: string;
    q: string;
    subjectId: string;
    classId: string;
    grade: string;
    teacherId: string;
    type: string;
    status: string;
    quick: string;
    load: string;
    view: 'TABLE' | 'TEACHER' | 'STUDENT';
};
export const dirName = (p: DirPerson) => p.lastName + ' ' + p.firstName;
export const dirShort = (p: DirPerson) => p.lastName + ' ' + p.firstName[0] + '.';
export const dirBody = (f: DirFilter, page: number, limit = 25) => ({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), ...f.grade ? { grade: Number(f.grade) } : {}, page, limit });
