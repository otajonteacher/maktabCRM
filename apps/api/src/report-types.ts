import type { ReportSection } from './reports-dto';
export type ReportColumn = {
    key: string;
    label: string;
    kind?: 'money' | 'number' | 'percent';
};
export type ReportRow = Record<string, string | number | null>;
export type ReportTable = {
    key: string;
    title: string;
    columns: ReportColumn[];
    rows: ReportRow[];
    total: number;
    paginated: boolean;
};
export type ReportMetric = {
    label: string;
    value: string | number | null;
    note: string;
    kind?: 'money' | 'percent';
    section?: ReportSection;
};
export type ReportData = {
    section: ReportSection;
    title: string;
    metrics: ReportMetric[];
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
export const reportTitles: Record<ReportSection, string> = { overview: 'Umumiy holat', students: 'O‘quvchilar va guruhlar', attendance: 'Davomat', grades: 'O‘zlashtirish', lessons: 'Darslar va jurnal', finance: 'Moliya hisoboti' };
