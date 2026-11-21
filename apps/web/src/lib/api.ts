// Concurrent mutations share one issuance, so rotating the CSRF cookie cannot
// invalidate a sibling request before it is sent. The server still validates
// the signed cookie, matching header and request origin for every mutation.
let csrfFlight: Promise<string> | null = null;
async function requestCsrf(): Promise<string> {
  if (!csrfFlight) csrfFlight = fetch('/api/auth/csrf', {cache:'no-store',credentials:'same-origin'})
    .then(async r=>{if(!r.ok)throw new Error('Ulanish amalga oshmadi.');return (await r.json()).token as string})
    .finally(()=>{csrfFlight=null});
  return csrfFlight;
}
export class ApiError extends Error { constructor(message: string, readonly code?: string, readonly status?: number) { super(message); } }
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.method && !['GET', 'HEAD'].includes(options.method)) {
    const csrf = await requestCsrf();
    headers.set('x-csrf-token', csrf); if (!(options.body instanceof FormData)) headers.set('content-type', 'application/json');
  }
  const response = await fetch('/api' + path, {...options, headers, credentials: 'same-origin', cache: 'no-store'});
  if (response.status === 401 && !path.startsWith('/auth/')) {window.location.assign('/login'); throw new Error('Qayta kiring.');}
  if (!response.ok) {const data = await response.json().catch(() => ({})); if(data.code==='PASSWORD_CHANGE_REQUIRED'){window.location.assign('/account/password');} throw new ApiError(typeof data.message === 'string' ? data.message : 'Amal bajarilmadi.', typeof data.code === 'string' ? data.code : undefined,response.status);}
  return response.json() as Promise<T>;
}
