export class ApiError extends Error { constructor(message: string, readonly code?: string, readonly status?: number) { super(message); } }
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.method && !['GET', 'HEAD'].includes(options.method)) {
    const csrfResponse = await fetch('/api/auth/csrf', {cache: 'no-store', credentials: 'same-origin', signal: options.signal});
    if (!csrfResponse.ok) throw new Error('Ulanish amalga oshmadi.');
    const csrf = await csrfResponse.json();
    headers.set('x-csrf-token', csrf.token); if (!(options.body instanceof FormData)) headers.set('content-type', 'application/json');
  }
  const response = await fetch('/api' + path, {...options, headers, credentials: 'same-origin', cache: 'no-store'});
  if (response.status === 401 && !path.startsWith('/auth/')) {window.location.assign('/login'); throw new Error('Qayta kiring.');}
  if (!response.ok) {const data = await response.json().catch(() => ({})); if(data.code==='PASSWORD_CHANGE_REQUIRED'){window.location.assign('/account/password');} throw new ApiError(typeof data.message === 'string' ? data.message : 'Amal bajarilmadi.', typeof data.code === 'string' ? data.code : undefined,response.status);}
  return response.json() as Promise<T>;
}
