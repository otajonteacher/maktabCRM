import { Prisma } from '@prisma/client';
import { UserError } from './user-rules';

export type UserCreationStage = 'SESSION' | 'HASH' | 'VALIDATE' | 'CONTEXT' | 'SAVE' | 'AUDIT' | 'READ' | 'COMMIT';
const stages: readonly string[] = ['SESSION', 'HASH', 'VALIDATE', 'CONTEXT', 'SAVE', 'AUDIT', 'READ', 'COMMIT'];
// Copy only these fixed public codes. Never serialize an Error, query, parameter,
// arbitrary property, database message, path, constraint, or driver metadata.
const prismaCodes: readonly string[] = ['P1000', 'P1001', 'P1002', 'P1008', 'P1010', 'P1011', 'P1017', 'P2000', 'P2002', 'P2003', 'P2004', 'P2010', 'P2011', 'P2021', 'P2022', 'P2023', 'P2024', 'P2028', 'P2034'];
const sqlStates: readonly string[] = ['08000', '08001', '08003', '08006', '0A000', '22001', '22003', '22P02', '23502', '23503', '23505', '23514', '25P02', '40001', '40P01', '42501', '42703', '42704', '42804', '42883', '42P01', '53000', '53100', '53200', '53300', '53400', '55P03', '57014', '57P01', 'P0001'];
const guards = new Map([
    ['Required user audit missing', 'USER_AUDIT'], ['Required account audit missing', 'FINANCE_AUDIT'],
    ['User administration denied', 'ADMIN_CHECK'], ['Forbidden account creation', 'ACADEMIC_CHECK'],
    ['Financial account creation denied', 'FINANCE_CHECK'], ['Profile unavailable', 'PROFILE_CHECK'],
    ['Invalid account', 'ACCOUNT_CHECK'], ['Unexpected profile', 'PROFILE_KIND'],
    ['Role creation denied', 'ROLE_CHECK'], ['Unsupported academic role', 'ROLE_CHECK'],
    ['Invalid staff account', 'STAFF_LINK'],
]);
const record = (value: unknown): Record<string, unknown> => value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};

export class UserCreationError extends UserError {
    readonly diagnostic: string;
    constructor(stage: UserCreationStage, error: unknown) {
        super('USER_CREATE_FAILED', 500);
        let family = 'INTERNAL', state: string | undefined, guard: string | undefined;
        try {
            const root = record(error), meta = record(root.meta), driver = record(record(meta.driverAdapterError).cause), cause = record(root.cause);
            if (typeof root.code === 'string' && prismaCodes.includes(root.code)) family = root.code;
            else if (error instanceof Prisma.PrismaClientValidationError) family = 'CLIENT';
            else if (error instanceof Prisma.PrismaClientInitializationError) family = 'CONNECT';
            else if (error instanceof Prisma.PrismaClientUnknownRequestError) family = 'DRIVER';
            state = [meta.code, driver.originalCode, driver.code, cause.originalCode, cause.code, root.originalCode, root.code]
                .find((value): value is string => typeof value === 'string' && sqlStates.includes(value));
            if (state === 'P0001') {
                const message = [meta.message, driver.originalMessage, cause.originalMessage, root.originalMessage]
                    .find((value): value is string => typeof value === 'string' && guards.has(value));
                if (message) guard = guards.get(message);
            }
        } catch { /* A broken error getter must not bypass the safe response. */ }
        this.diagnostic = ['UCR', stages.includes(stage) ? stage : 'UNKNOWN', family, ...(state ? [state] : []), ...(guard ? [guard] : [])].join('-');
        this.message = this.getResponse().message;
    }
    override getResponse() {
        return { code: 'USER_CREATE_FAILED', message: `Akkaunt yaratilmadi. Texnik kod: ${this.diagnostic}.`, diagnostic: this.diagnostic };
    }
}
