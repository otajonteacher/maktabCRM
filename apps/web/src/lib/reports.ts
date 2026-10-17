export const reportViews = [
    { id: 'overview', title: 'Umumiy holat', description: 'Maktab faoliyatining asosiy ko‘rsatkichlari' },
    { id: 'students', title: 'O‘quvchilar va guruhlar', description: 'O‘quvchilar harakati, sinflar va guruhlar sig‘imi' },
    { id: 'attendance', title: 'Davomat', description: 'Qatnashish, qoldirish va belgilanmagan yozuvlar' },
    { id: 'grades', title: 'O‘zlashtirish', description: 'Joriy, choraklik va yillik natijalar' },
    { id: 'lessons', title: 'Darslar va jurnal', description: 'Reja, jurnal va to‘ldirish holati' },
    { id: 'finance', title: 'Moliya hisoboti', description: 'Tushum, qarzdorlik va avanslar tahlili' },
] as const;
export type ReportSection = typeof reportViews[number]['id'];
export type ReportCatalog = {
    school: {
        name: string;
        shortName: string;
        color: string;
    };
    years: {
        id: string;
        name: string;
        status: string;
        startDate: string;
        endDate: string;
    }[];
    year: {
        id: string;
        startDate: string;
        endDate: string;
    } | null;
    terms: {
        id: string;
        name: string;
        startDate: string;
        endDate: string;
        status: string;
    }[];
    classes: {
        id: string;
        code: string;
    }[];
    groups: {
        id: string;
        name: string;
        subjectId: string;
        classIds: string[];
    }[];
    subjects: {
        id: string;
        name: string;
    }[];
    teachers: {
        id: string;
        name: string;
    }[];
    sections: {
        id: ReportSection;
        title: string;
    }[];
    staffId: string | null;
    financeExport: boolean;
};
export type ReportColumn = {
    key: string;
    label: string;
    kind?: 'money' | 'number' | 'percent';
};
export type ReportTable = {
    key: string;
    title: string;
    columns: ReportColumn[];
    rows: Record<string, string | number | null>[];
    total: number;
    paginated: boolean;
};
export type ReportData = {
    section: ReportSection;
    title: string;
    metrics: {
        label: string;
        value: string | number | null;
        note: string;
        kind?: 'money' | 'percent';
        section?: ReportSection;
    }[];
    tables: ReportTable[];
    notes: string[];
    page: number;
    generatedAt: string;
    from: string;
    to: string;
    asOf: string;
    filterLabels: string[];
    canExport: boolean;
    chart?: {
        title: string;
        items: {
            name: string;
            value: number;
        }[];
    };
};
export function reportValue(value: string | number | null | undefined, kind?: string) {
    if (value === null || value === undefined)
        return '—';
    // Format decimal text directly: do not cast monetary totals to a JS float.
    if (kind === 'money') {
        const [whole, fraction = '00'] = String(value).split('.');
        return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ',' + fraction.padEnd(2, '0') + ' so‘m';
    }
    if (kind === 'percent')
        return String(value).replace('.', ',') + '%';
    return typeof value === 'number' ? value.toLocaleString('uz-UZ') : value;
}
