import { describe, expect, it } from 'vitest';
import { loginAddress } from '../apps/api/src/login-address';
import type { Request } from 'express';

const request = (peer: string, headers: Record<string, string | string[]> = {}) =>
  ({ socket: { remoteAddress: peer }, headers }) as Pick<Request, 'socket' | 'headers'>;

describe('login ingress address boundary', () => {
  it('ignores forged forwarding headers in direct mode', () => {
    expect(loginAddress(request('192.0.2.10', {'x-real-ip':'198.51.100.1','x-forwarded-for':'203.0.113.1'}), 'direct')).toBe('192.0.2.10');
  });
  it('uses only the overwritten single address from a loopback ingress', () => {
    expect(loginAddress(request('::ffff:127.0.0.1', {'x-real-ip':'192.0.2.10','x-forwarded-for':'203.0.113.99'}), 'loopback')).toBe('192.0.2.10');
    expect(() => loginAddress(request('192.0.2.10', {'x-real-ip':'198.51.100.1'}), 'loopback')).toThrow();
  });
  it('fails closed on absent, duplicate, chained, malformed or scoped addresses', () => {
    for (const value of [undefined, ['192.0.2.1','192.0.2.2'], '192.0.2.1, 192.0.2.2', '192.0.2.1:1234', ' 192.0.2.1', 'unknown', 'fe80::1%eth0']) {
      expect(() => loginAddress(request('127.0.0.1', value === undefined ? {} : {'x-real-ip':value}), 'loopback')).toThrow();
    }
    expect(() => loginAddress(request('invalid'), 'direct')).toThrow();
    expect(() => loginAddress(request('127.0.0.1'), 'unexpected')).toThrow();
  });
  it('canonicalizes equivalent addresses to the same limiter key', () => {
    expect(loginAddress(request('::ffff:192.0.2.1'), 'direct')).toBe('192.0.2.1');
    expect(loginAddress(request('::FFFF:c000:201'), 'direct')).toBe('192.0.2.1');
    expect(loginAddress(request('2001:0DB8:0000:0000:0000:0000:0000:0001'), 'direct')).toBe('2001:db8::1');
  });
});
