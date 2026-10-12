import { ForbiddenException } from '@nestjs/common';
import { isIP } from 'node:net';
import type { Request } from 'express';

function address(value: unknown): string | null {
  if (typeof value !== 'string' || value.includes('%') || !isIP(value)) return null;
  if (isIP(value) === 4) return value;
  const canonical = new URL(`http://[${value}]/`).hostname.slice(1, -1);
  // IPv4-mapped IPv6 and IPv4 must share one rate-limit bucket.
  const mapped = /^::ffff:([a-f0-9]+):([a-f0-9]+)$/.exec(canonical);
  if (mapped) {
    const hi = parseInt(mapped[1], 16), lo = parseInt(mapped[2], 16);
    return [hi >>> 8, hi & 255, lo >>> 8, lo & 255].join('.');
  }
  return canonical;
}

export function loginAddress(req: Pick<Request, 'socket' | 'headers'>, mode: string): string {
  const peer = address(req.socket.remoteAddress);
  if (!peer) throw new ForbiddenException();
  if (mode === 'direct') return peer; // Never trust browser-supplied forwarding headers.
  if (mode !== 'loopback' || !['127.0.0.1', '::1'].includes(peer)) throw new ForbiddenException();
  // Dedicated local ingress MUST overwrite X-Real-IP and route /api directly
  // to Nest. Next's public rewrite deliberately strips this header.
  const client = address(req.headers['x-real-ip']);
  if (!client) throw new ForbiddenException();
  return client;
}
