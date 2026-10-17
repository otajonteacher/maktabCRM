import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { FinanceCommands } from '../apps/web/src/lib/finance-commands';
import { ApiError } from '../apps/web/src/lib/api';
import { minorMoney, fromMinor, moneyInput, formatMoney } from '../apps/web/src/lib/finance';
const require = createRequire(import.meta.url), rules = require('../apps/api/dist/finance-rules');
describe('finance exact money, dates and retry safety', () => {
    it('rejects floating input, extra precision, overflow, exponent and signed amounts', () => {
        for (const value of [0.1, NaN, '1e6', '-1', '1.001', '1000000000000', '00.1', '+2', 'Infinity'])
            expect(() => rules.money(value)).toThrow();
        expect(rules.money('999999999999.99').toFixed(2)).toBe('999999999999.99');
        expect(() => rules.money('0')).toThrow();
        expect(rules.money('0', true).toString()).toBe('0');
    });
    it('rounds the final line once to kopeks and caps fixed discounts at the price', () => { expect(rules.discounted('0.05', 'PERCENT', '10').total.toFixed(2)).toBe('0.05'); expect(rules.discounted('2000000', 'PERCENT', '10').total.toFixed(2)).toBe('1800000.00'); expect(rules.discounted('15', 'FIXED', '20').total.toFixed(2)).toBe('0.00'); expect(() => rules.discounted('1', 'PERCENT', '101')).toThrow(); });
    it('clamps the due day to month end, including leap years', () => { expect(rules.dueDate('2028-02', 31).toISOString()).toBe('2028-02-29T00:00:00.000Z'); expect(rules.dueDate('2027-02', 30).toISOString()).toBe('2027-02-28T00:00:00.000Z'); expect(rules.afterMonth('2026-12').toISOString()).toBe('2027-01-01T00:00:00.000Z'); expect(() => rules.monthDate('2026-13')).toThrow(); });
    it('keeps UI allocation kopeks exact without floating point', () => { const n = minorMoney('999 999 999 999,99'); expect(n).toBe(BigInt('99999999999999')); expect(fromMinor(n - BigInt(1))).toBe('999999999999.98'); expect(moneyInput('2 000 000,50')).toBe('2000000.50'); expect(formatMoney('2000000.50')).toBe('2 000 000,50'); expect(() => minorMoney('0.001')).toThrow(); });
    it('freezes an uncertain response and retries its exact original payload and key', async () => { const send = vi.fn().mockRejectedValueOnce(new Error('Synthetic interrupted response')).mockResolvedValueOnce({ id: 'payment' }), saved = vi.fn(), controller = new FinanceCommands(send, () => { }, saved); const body = { amount: '100', allocations: [{ invoiceId: 'invoice', amount: '50' }] }; await controller.run('/finance/payments', body); expect(controller.uncertain).toBe(true); body.amount = '999'; await controller.run('/finance/payments', body); expect(send).toHaveBeenCalledTimes(1); await controller.retry(); expect(send.mock.calls[1]).toEqual(send.mock.calls[0]); expect(send.mock.calls[1][1].amount).toBe('100'); expect(controller.blocked).toBe(false); expect(saved).toHaveBeenCalledOnce(); });
    it('allows correction after a definitive validation failure without reusing a committed key', async () => { const send = vi.fn().mockRejectedValueOnce(new ApiError('invalid', 'FINANCE_BALANCE', 400)).mockResolvedValueOnce({ id: 'saved' }), controller = new FinanceCommands(send, () => { }, () => { }); await controller.run('/finance/payments', { amount: '10' }); expect(controller.blocked).toBe(false); await controller.run('/finance/payments', { amount: '5' }); expect(send.mock.calls[0][1].key).not.toBe(send.mock.calls[1][1].key); });
    it('does not permit a second concurrent save while the first result is pending', async () => { let resolve!: (v: unknown) => void; const send = vi.fn(() => new Promise(r => { resolve = r; })), controller = new FinanceCommands(send, () => { }, () => { }); const first = controller.run('/finance/payments', { amount: '10' }); await controller.run('/finance/payments', { amount: '20' }); expect(send).toHaveBeenCalledTimes(1); resolve({}); await first; expect(controller.busy).toBe(false); });
    it('embeds Unicode text in a private PDF with no executable PDF user content', async () => {
        const { receiptPdf } = require('../apps/api/dist/finance-pdf'), bytes = await receiptPdf(['Synthetic school', 'KV-0000001', 'O‘quvchi: Sinov o‘g‘li', 'Ўқувчи: Синов', 'Summa: 2 000 000.50 UZS', '/JS(alert(1))']), dir = mkdtempSync(join(tmpdir(), 'finance-pdf-'));
        try {
            writeFileSync(join(dir, 'receipt.pdf'), bytes);
            expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
            expect(bytes.includes(Buffer.from('/JavaScript'))).toBe(false);
            const streams: string[] = [];
            const raw = bytes.toString('latin1');
            for (const match of raw.matchAll(/\/Length (\d+) \/Filter \/FlateDecode[^]*?stream\n/g)) {
                const offset = match.index! + match[0].length;
                streams.push(inflateSync(bytes.subarray(offset, offset + Number(match[1]))).toString('ascii'));
            }
            const cmap = streams.find(s => s.includes('beginbfchar'))!, mapping = new Map<string, string>();
            for (const match of cmap.matchAll(/<([0-9a-f]{4})> <([0-9a-f]+)>/g)) {
                const unicode = Buffer.from(match[2], 'hex');
                unicode.swap16();
                mapping.set(match[1], unicode.toString('utf16le'));
            }
            const text = streams.filter(s => s.startsWith('BT ')).flatMap(s => [...s.matchAll(/<([0-9a-f]*)> Tj/g)].map(m => (m[1].match(/.{4}/g) || []).map(g => mapping.get(g) || '').join(''))).join('\n');
            expect(text).toContain('KV-0000001');
            expect(text).toContain('o‘g‘li');
            expect(text).toContain('Ўқувчи');
            expect(text).toContain('2 000 000.50 UZS');
        }
        finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
