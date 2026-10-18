import { describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';
import { UserCreationError } from '../apps/api/src/user-creation-errors';

const privateText = 'synthetic-password-cookie-person-postgresql-private-host';
describe('private account-creation failure diagnostics', () => {
    it('returns only fixed codes even when every error field contains private values', () => {
        const error = Object.assign(new Error(privateText), { name: privateText, code: privateText, query: privateText, stack: privateText, meta: { code: privateText, message: privateText, params: [privateText], driverAdapterError: { cause: { originalCode: privateText, originalMessage: privateText } } } });
        const failure = new UserCreationError('SAVE', error);
        expect(failure.getStatus()).toBe(500);
        expect(failure.getResponse()).toEqual({ code: 'USER_CREATE_FAILED', message: 'Akkaunt yaratilmadi. Texnik kod: UCR-SAVE-INTERNAL.', diagnostic: 'UCR-SAVE-INTERNAL' });
        expect(JSON.stringify(failure.getResponse())).not.toContain(privateText);
    });
    it('recognizes Prisma raw-query and driver-adapter SQL states without copying SQL messages', () => {
        for (const meta of [{ code: '42501', message: privateText }, { driverAdapterError: { cause: { originalCode: '42501', originalMessage: privateText, constraint: privateText } } }]) {
            const error = new Prisma.PrismaClientKnownRequestError(privateText, { code: 'P2010', clientVersion: 'synthetic', meta });
            expect(new UserCreationError('SAVE', error).getResponse().diagnostic).toBe('UCR-SAVE-P2010-42501');
            expect(JSON.stringify(new UserCreationError('SAVE', error).getResponse())).not.toContain(privateText);
        }
        expect(new UserCreationError('COMMIT', { cause: { originalCode: 'P0001', originalMessage: privateText } }).getResponse().diagnostic).toBe('UCR-COMMIT-INTERNAL-P0001');
    });
    it('distinguishes client validation and initialization without exposing their messages', () => {
        const validation = new Prisma.PrismaClientValidationError(privateText, { clientVersion: 'synthetic' });
        const connection = new Prisma.PrismaClientInitializationError(privateText, 'synthetic');
        expect(new UserCreationError('READ', validation).getResponse().diagnostic).toBe('UCR-READ-CLIENT');
        expect(new UserCreationError('SESSION', connection).getResponse().diagnostic).toBe('UCR-SESSION-CONNECT');
    });
    it('maps only exact known database guard messages and never matches values inside a private message', () => {
        const error = (message: string) => ({ code: 'P2010', meta: { code: 'P0001', message } });
        expect(new UserCreationError('COMMIT', error('Required user audit missing')).getResponse().diagnostic).toBe('UCR-COMMIT-P2010-P0001-USER_AUDIT');
        const failure = new UserCreationError('SAVE', error(privateText + ' Required user audit missing'));
        expect(failure.getResponse().diagnostic).toBe('UCR-SAVE-P2010-P0001');
        expect(JSON.stringify(failure.getResponse())).not.toContain(privateText);
    });
    it('fails closed for throwing getters and arbitrary stage strings', () => {
        const error = Object.defineProperty({}, 'meta', { get() { throw new Error(privateText); } });
        const failure = new UserCreationError(privateText as 'SAVE', error);
        expect(failure.getResponse().diagnostic).toBe('UCR-UNKNOWN-INTERNAL');
        expect(JSON.stringify(failure.getResponse())).not.toContain(privateText);
    });
});
