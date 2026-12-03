import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
export const moneyPattern = /^(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,2})?$/;
export const monthPattern = /^20\d{2}-(?:0[1-9]|1[0-2])$/;
export const zero = () => new Prisma.Decimal(0);
export const sum = (values: Prisma.Decimal.Value[]) => values.reduce<Prisma.Decimal>((a, b) => a.plus(b), zero());
const messages: Record<string, string> = {
    FINANCE_INPUT: 'Moliyaviy ma’lumotlarni tekshiring.', FINANCE_AMOUNT: 'Summa musbat, 0,01 so‘mdan katta yoki teng va ko‘pi bilan ikki kasrli bo‘lsin.',
    FINANCE_STALE: 'Ma’lumot o‘zgargan. Yangilab, summalarni qayta tekshiring.', FINANCE_DUPLICATE: 'Bu davr yoki hujjat uchun yozuv mavjud.',
    FINANCE_CLOSED: 'Shu yoki undan keyingi moliyaviy davr yopilgan. Direktor avval keyingi yopiq davrlarni sabab bilan qayta ochishi kerak.', FINANCE_PAYER: 'O‘quvchining faol va moliyaviy kirishi tasdiqlangan to‘lovchisini tanlang.',
    FINANCE_CONTRACT: 'Shartnoma, xizmat yoki to‘lanadigan oylar mos emas.', FINANCE_TARIFF: 'Bu oy va xizmat uchun tasdiqlangan tarif topilmadi.',
    FINANCE_DISCOUNT: 'Bu xizmat va davrda boshqa faol chegirma bor yoki chegirma qiymati noto‘g‘ri.', FINANCE_BALANCE: 'Qarz yoki mavjud pul qoldig‘idan oshib ketish mumkin emas.',
    FINANCE_APPROVAL: 'Amal uchun direktorning aynan shu mazmundagi tasdig‘i kerak.', FINANCE_CARD_NUMBER: 'Karta raqamini kiritmang. Operatsiya identifikatoridan foydalaning.',
    FINANCE_REFERENCE: 'Pulning kelgani yoki qaytarilganini tasdiqlovchi hujjat/reference kiriting.',
    FINANCE_OPENING: 'Boshlang‘ich qoldiq shu o‘quvchining boshqa moliyaviy yozuvlaridan oldin, bir marta kiritiladi.',
    FINANCE_DRAFTS: 'Davrda chiqarilmagan hisoblar bor. Avval ularni tekshiring.', FINANCE_IDEMPOTENCY: 'Bu so‘rov kaliti boshqa mazmun bilan ishlatilgan. Natijani yangilab tekshiring.',
    FINANCE_LIMIT: 'So‘rov hajmi katta. Kamroq yozuv yoki torroq filtr tanlang.', FINANCE_RECONCILE: 'Moliyaviy qoldiqlar mos kelmadi. Amal saqlanmadi.',
};
export class FinanceError extends HttpException {
    constructor(code: string, status = 409) { super({ code, message: messages[code] || messages.FINANCE_INPUT }, status); }
}
export function rejectCardNumber(...values: Array<string | undefined>) {
    const possibleCardNumber = /(?:^|[^0-9])(?:[0-9][ -]?){12,18}[0-9](?=$|[^0-9])/;
    if (values.some(value => value && possibleCardNumber.test(value)))
        throw new FinanceError('FINANCE_CARD_NUMBER', 400);
}
export function money(input: unknown, allowZero = false): Prisma.Decimal {
    if (typeof input !== 'string' || !moneyPattern.test(input))
        throw new FinanceError('FINANCE_AMOUNT', 400);
    const value = new Prisma.Decimal(input);
    if (allowZero ? value.lt(0) : value.lte(0))
        throw new FinanceError('FINANCE_AMOUNT', 400);
    return value;
}
export const textMoney = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v).toFixed(2);
export function monthDate(value: string): Date {
    if (!monthPattern.test(value))
        throw new FinanceError('FINANCE_INPUT', 400);
    return new Date(value + '-01T00:00:00Z');
}
export function afterMonth(value: string): Date { const d = monthDate(value); d.setUTCMonth(d.getUTCMonth() + 1); return d; }
export const monthOf = (date: Date) => date.toISOString().slice(0, 7);
export const dateStamp = (date: Date) => date.toISOString().slice(0, 10);
export function dueDate(period: string, day: number): Date {
    if (!Number.isInteger(day) || day < 1 || day > 31)
        throw new FinanceError('FINANCE_INPUT', 400);
    const end = afterMonth(period);
    end.setUTCDate(0);
    return new Date(period + '-' + String(Math.min(day, end.getUTCDate())).padStart(2, '0') + 'T00:00:00Z');
}
export function discounted(base: Prisma.Decimal.Value, kind?: string, value?: Prisma.Decimal.Value) {
    const amount = new Prisma.Decimal(base);
    if (amount.lt(0))
        throw new FinanceError('FINANCE_AMOUNT', 400);
    if (!kind)
        return { base: amount, discount: zero(), total: amount };
    const v = new Prisma.Decimal(value!);
    if (v.lt(0) || kind === 'PERCENT' && v.gt(100) || !['PERCENT', 'FIXED'].includes(kind))
        throw new FinanceError('FINANCE_DISCOUNT', 400);
    const exactDiscount = Prisma.Decimal.min(amount, kind === 'PERCENT' ? amount.mul(v).div(100) : v);
    const total = amount.minus(exactDiscount).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    return { base: amount, discount: amount.minus(total), total };
}
export function canonical(value: unknown): string {
    if (Array.isArray(value))
        return '[' + value.map(canonical).join(',') + ']';
    if (value !== null && typeof value === 'object')
        return '{' + Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => JSON.stringify(k) + ':' + canonical(v)).join(',') + '}';
    return JSON.stringify(value);
}
export const fingerprint = (value: unknown) => createHash('sha256').update(canonical(value)).digest('hex');
