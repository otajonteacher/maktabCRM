export type FinanceView = 'overview' | 'accounts' | 'payments' | 'tariffs' | 'approvals' | 'reports' | 'expenses';
export type FinanceAccess = {
    read: boolean;
    write: boolean;
    approve: boolean;
    export: boolean;
    parent: boolean;
};
export type FinanceInfo = {
    school: {
        name: string;
        shortName: string;
        color: string;
        slogan: string;
    };
    access: FinanceAccess;
    allowed: boolean;
    journalAllowed: boolean;
};
export type FinanceCatalog = {
    classes: {
        id: string;
        code: string;
        academicYearId: string;
        grade?:number;
    }[];
    years: {
        id: string;
        name: string;
        status: string;
        startDate: string;
        endDate: string;
    }[];
    services: {
        id: string;
        code: string;
        name: string;
        active: boolean;
        version: number;
    }[];
    tariffs: {
        id: string;
        serviceId: string;
        amount: string;
        startMonth: string;
        endMonth?:string|null;
        grades?:number[];
        revision: number;
        reason: string;
    }[];
    policy: {
        dueDay: number;
        parentPaymentsVisible?: boolean;
        version: number;
    };
    assistants: {
        id: string;
        name: string;
    }[];
    permissions: {
        userId: string;
        canRead: boolean;
        canWrite: boolean;
        canExport: boolean;
        version: number;
    }[];
    access: FinanceAccess;
    today: string;
};
export type FinancePage<T> = {
    items: T[];
    total: number;
    page: number;
    hasNext: boolean;
};
export type FinanceAccount = {
    id: string;
    studentNo: string;
    name: string;
    classCode: string;
    debt: string;
    advance: string;
    contracts: {
        id: string;
        status: string;
    }[];
};
export type FinanceTerms = {
    payerId: string;
    billMonths: string[];
    serviceIds: string[];
    dueDay: number | null;
};
export type FinanceContract = {
    id: string;
    number: string;
    studentId: string;
    studentName?: string;
    academicYearId: string;
    status: string;
    version: number;
    terms: FinanceTerms | null;
};
export type FinanceInvoice = {
    id: string;
    number: string;
    studentId?: string;
    studentName?: string;
    contractId?: string | null;
    period: string;
    kind: string;
    status: string;
    total: string;
    net: string;
    paid: string;
    balance: string;
    dueDate: string;
    version: number;
    lines: {
        serviceId?: string;
        name: string;
        base?: string;
        discount?: string;
        total: string;
    }[];
    overdue?: boolean;
};
export type FinanceFunding = {
    id: string;
    kind: string;
    receiptNumber: string | null;
    amount: string;
    available: string;
    returned?: string;
    reversed?: boolean;
    date: string;
    method: string | null;
};
export type FinanceOperation = {
    id: string;
    kind: string;
    amount: string;
    debtDelta: string;
    advanceDelta: string;
    date: string;
    receiptNumber: string | null;
    reference?: string;
    note?: string;
    sourceId?: string | null;
};
export type FinanceDiscount = {
    id: string;
    contractId: string;
    serviceId: string;
    kind: string;
    value: string;
    fromMonth: string;
    toMonth: string;
    active: boolean;
    version: number;
    reason: string;
};
export type FinanceDetail = {
    student: {
        id: string;
        studentNo: string;
        name: string;
        grade?:number;
        classCode?:string;
        status?:string;
    };
    balance: {
        debt: string;
        advance: string;
    };
    contracts: FinanceContract[];
    invoices: FinanceInvoice[];
    total: number;
    page: number;
    hasNext: boolean;
    funding: FinanceFunding[];
    fundingHasNext: boolean;
    operations: FinanceOperation[];
    operationsHasNext: boolean;
    access: FinanceAccess;
    payers?: {
        id: string;
        name: string;
    }[];
    discounts?: FinanceDiscount[];
};
export type FinancePayment = {
    id: string;
    studentId: string;
    studentName: string;
    kind: string;
    amount: string;
    cashDelta: string;
    date: string;
    method: string | null;
    receiptNumber: string | null;
    reference: string;
    note: string;
    sourceId: string | null;
    status: string;
    available: string | null;
};
export type FinancePaymentDraft = {
    id: string;
    studentId: string;
    studentName: string;
    payerName: string;
    amount: string;
    date: string;
    method: string;
    reference: string;
    note: string;
    version: number;
};
export type FinancePayments = FinancePage<FinancePayment> & {
    drafts: FinancePaymentDraft[];
};
export type FinanceApproval = {
    id: string;
    kind: string;
    targetId: string | null;
    studentId: string | null;
    payload: Record<string, unknown>;
    status: string;
    version: number;
    reason: string;
    decisionReason: string;
    createdAt: string;
    studentName?: string | null;
    current?: Record<string, string> | null;
};
export type FinanceOverview = {
    month: string;
    asOf: string;
    issued: string;
    netCash: string;
    debt: string;
    advance: string;
    overdue: string;
    overdueStudents: number;
    pending: number;
    period: {
        month: string;
        closedAt: string | null;
        version: number;
        snapshot: Record<string, unknown>;
    } | null;
    access: FinanceAccess;
};
export const financeNames: Record<string, string> = { PAYMENT: 'To‘lov', INVOICE: 'Hisob chiqarildi', ALLOCATE: 'Hisobga taqsimlash', ADJUSTMENT: 'Hisob tuzatishi', CANCEL_INVOICE: 'Hisob bekor qilindi', REVERSE: 'Xato to‘lov bekor qilindi', REFUND: 'Pul qaytarish', OPENING: 'Boshlang‘ich qoldiq', TARIFF: 'Tarif', DISCOUNT: 'Chegirma', CONTRACT: 'Shartnoma', DRAFT: 'Qoralama', ISSUED: 'Chiqarilgan', CANCELLED: 'Bekor qilingan', PENDING: 'Tasdiq kutilmoqda', APPROVED: 'Tasdiqlangan · bajarish kerak', REJECTED: 'Rad etilgan', EXECUTED: 'Bajarilgan', CONFIRMED: 'Tasdiqlangan', REVERSED: 'Xato yozuv bekor qilingan', REFUNDED: 'To‘liq qaytarilgan', PARTIAL_REFUND: 'Qisman qaytarilgan', ACTIVE: 'Faol', ENDED: 'Tugatilgan', MONTHLY: 'Oylik', CASH: 'Naqd', BANK: 'Bank o‘tkazmasi', TERMINAL: 'Terminal' };
export function formatMoney(value: string | null | undefined) { if(value==null)return '—'; const negative = value.startsWith('-'), [whole, fraction = '00'] = value.replace(/^-/, '').split('.'); return (negative ? '−' : '') + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (fraction === '00' ? '' : ',' + fraction.padEnd(2, '0')); }
export function moneyInput(value: string) {
    const clean = value.replace(/\s/g, '').replace(',', '.');
    if (!/^(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,2})?$/.test(clean))
        throw Error('Summani ko‘pi bilan ikki kasr bilan kiriting.');
    return clean;
}
export function minorMoney(value: string): bigint { const clean = moneyInput(value), [whole, fraction = ''] = clean.split('.'); return BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, '0')); }
export const fromMinor = (value:bigint) => {const negative=value<BigInt(0),n=negative?-value:value;return (negative?'-':'')+String(n/BigInt(100))+'.'+String(n%BigInt(100)).padStart(2,'0');};
