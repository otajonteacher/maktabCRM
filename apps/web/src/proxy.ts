import { NextRequest, NextResponse } from 'next/server';
export async function proxy(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const dev = process.env.NODE_ENV === 'development';
  const csp = `default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'${dev ? ' ws://localhost:3000' : ''}; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`;
  const headers = new Headers(req.headers); headers.set('x-nonce', nonce); headers.set('Content-Security-Policy', csp);
  // Only the dedicated ingress -> API path may assert a client address.
  // A caller reaching Next's rewrite cannot forge the trusted API header.
  headers.delete('x-real-ip');
  let res:NextResponse;
  if(req.method==='GET'&&req.nextUrl.pathname==='/api/students/directory'){
    // Preserve older GET clients without Next's generic rewrite error logger
    // printing their personal search terms when the API is unavailable.
    try{
      const port=Number(process.env.API_PORT||4000);
      if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('API unavailable');
      const forwarded=new Headers({accept:'application/json'});
      for(const name of ['cookie','origin']){const value=headers.get(name);if(value)forwarded.set(name,value)}
      const upstream=await fetch(`http://127.0.0.1:${port}/api/students/directory${req.nextUrl.search}`,{headers:forwarded,cache:'no-store',redirect:'error',signal:AbortSignal.any([req.signal,AbortSignal.timeout(10000)])});
      res=new NextResponse(await upstream.arrayBuffer(),{status:upstream.status,headers:{'Content-Type':upstream.headers.get('Content-Type')||'application/json'}});
    }catch{
      res=NextResponse.json({message:'Ro‘yxat vaqtincha ochilmadi. Qayta urinib ko‘ring.'},{status:503});
    }
  }else res = NextResponse.next({request: {headers}});
  res.headers.set('Content-Security-Policy', csp);
  res.headers.set('X-Content-Type-Options', 'nosniff'); res.headers.set('Referrer-Policy', 'no-referrer');
  res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.headers.set('Cache-Control', 'no-store'); res.headers.set('X-Frame-Options', 'DENY');
  return res;
}
export const config = {matcher: ['/((?!_next/static|_next/image|favicon.ico).*)']};
