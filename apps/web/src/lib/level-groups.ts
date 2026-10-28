export type Level = {
    seats:number;
    id: string;
    ordinal: number;
    name: string;
    minimum: number;
    maximum: number;
    version: number;
};
export type LGStudent = {
    id: string;
    studentNo: string;
    lastName: string;
    firstName: string;
    middleName: string;
    classId: string;
    classCode: string;
    groupId: string | null;
    levelId: string | null;
};
export type LGGroup = {
    id: string;
    code: string;
    name: string;
    levelId: string;
    capacity: number;
    roomId: string | null;
    version: number;
    teacher: {
        id: string;
        lastName: string;
        firstName: string;
    } | null;
};
export type LGBoard = {
    budgetManaged:boolean; pool:number;
    id: string;
    name: string;
    code: string;
    year: string;
    subject: {
        id: string;
        code: string;
        name: string;
    };
    version: number;
    gradeFrom: number;
    gradeTo: number;
    capacity: number;
    managed: boolean;
    readonly: boolean;
    date: string;
    period: string;
    classes: {
        id: string;
        code: string;
        grade: number;
    }[];
    levels: Level[];
    groups: LGGroup[];
    students: LGStudent[];
    teachers: {
        id: string;
        lastName: string;
        firstName: string;
    }[];
};
export type LGCard = {
    classCodes:string[];
    id: string;
    code: string;
    name: string;
    subject: {
        id: string;
        name: string;
    };
    gradeFrom: number;
    gradeTo: number;
    classes: number;
    period: string;
    managed: boolean;
    version: number;
    assigned: number;
    total: number;
    groups: number;
    levels: {
        id: string;
        name: string;
        ordinal: number;
        count: number;
        groups: number;
    }[];
};
export type LGMeta = {
    recommendations?: {
        count: number;
        days: number;
        schemeId: string;
    } | null;
    year: {
        id: string;
        name: string;
        status: string;
    };
    subjects: {
        id: string;
        code: string;
        name: string;
        levelGroups: boolean;
        version: number;
    }[];
    classes: {
        id: string;
        code: string;
        grade: number;
        pupils: number;
    }[];
    terms: {
        id: string;
        name: string;
        status: string;
        order: number;
    }[];
    cards: LGCard[];
    stats: {
        schemes: number;
        groups: number;
        assigned: number;
        unassigned: number;
    };
};
export type LGPreview = {
    pool?:number;
    capacityChanges?:{id:string;name:string;before:number;capacity:number}[];
    previewId: string;
    total: number;
    assigned?: number;
    groups?: number;
    classes?: string[];
    levels: {
        id?: string;
        name: string;
        count: number;
        groups?: number;
        seats?:number; capacities?:number[];
    }[];
    changes?: {
        studentId: string;
        studentNo: string;
        name: string;
        fromGroupId: string | null;
        toGroupId: string | null;
    }[];
    newGroups?: {
        id: string;
        name: string;
    }[];
    rows?: {
        row: number;
        studentNo: string;
        level: string;
        score: string;
        name: string;
        classCode: string;
        target: string;
        state: string;
        message: string;
    }[];
    accepted?: number;
    existing?: number;
    errors?: number;
};
export const levelTemplates = [['Ilk bosqich', 'Boshlang‘ich', 'O‘rta', 'Yuqori', 'Ilg‘or', 'Mukammal'], ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], ['Boshlang‘ich', 'O‘rta', 'Yuqori', 'Ilg‘or', 'Yuksak', 'Mukammal'], ['1-daraja', '2-daraja', '3-daraja', '4-daraja', '5-daraja', '6-daraja']];
export function levelDefaults(count: number, template: number) { return Array.from({ length: count }, (_, i) => ({ name: levelTemplates[template][i], minimum: Math.floor(i * 101 / count), maximum: Math.floor((i + 1) * 101 / count) - 1 })); }
