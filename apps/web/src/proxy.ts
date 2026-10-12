import { NextRequest, NextResponse } from 'next/server';
export function proxy(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const dev = process.env.NODE_ENV === 'development';
  const csp = `default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'${dev ? ' ws://localhost:3000' : ''}; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`;
  const headers = new Headers(req.headers); headers.set('x-nonce', nonce); headers.set('Content-Security-Policy', csp);
  // Only the dedicated ingress -> API path may assert a client address.
  // A caller reaching Next's rewrite cannot forge the trusted API header.
  headers.delete('x-real-ip');
  const res = NextResponse.next({request: {headers}});
  res.headers.set('Content-Security-Policy', csp);
  res.headers.set('X-Content-Type-Options', 'nosniff'); res.headers.set('Referrer-Policy', 'no-referrer');
  res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.headers.set('Cache-Control', 'no-store'); res.headers.set('X-Frame-Options', 'DENY');
  return res;
}
export const config = {matcher: ['/((?!_next/static|_next/image|favicon.ico).*)']};
