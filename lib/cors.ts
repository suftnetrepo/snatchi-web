// Browser origins allowed to call /api cross-origin (for example a browser-hosted mobile client).
// Native mobile requests send no Origin header and are not affected by CORS.
export const CORS_ALLOWED_ORIGINS: ReadonlySet<string> = new Set([
  'https://snatchi.co.uk',
  'https://snatchi-web.onrender.com',
]);

const CORS_ALLOWED_METHODS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
const CORS_ALLOWED_HEADERS = 'Content-Type, Authorization, x-access-token, Accept, X-Requested-With';
const CORS_MAX_AGE_SECONDS = '600';

export const getAllowedCorsOrigin = (origin: string | null): string | null =>
  origin && CORS_ALLOWED_ORIGINS.has(origin) ? origin : null;

export const isCorsPreflight = (method: string, origin: string | null): boolean =>
  method.toUpperCase() === 'OPTIONS' && getAllowedCorsOrigin(origin) !== null;

export const applyCorsHeaders = (headers: Headers, allowedOrigin: string | null): void => {
  if (!headers.get('Vary')?.includes('Origin')) headers.append('Vary', 'Origin');
  if (!allowedOrigin) return;

  headers.set('Access-Control-Allow-Origin', allowedOrigin);
  headers.set('Access-Control-Allow-Credentials', 'true');
};

export const applyCorsPreflightHeaders = (headers: Headers, allowedOrigin: string | null): void => {
  applyCorsHeaders(headers, allowedOrigin);
  if (!allowedOrigin) return;

  headers.set('Access-Control-Allow-Methods', CORS_ALLOWED_METHODS);
  headers.set('Access-Control-Allow-Headers', CORS_ALLOWED_HEADERS);
  headers.set('Access-Control-Max-Age', CORS_MAX_AGE_SECONDS);
};
