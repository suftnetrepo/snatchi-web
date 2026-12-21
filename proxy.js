import { NextResponse } from 'next/server';
import { AuthService } from './lib/AuthService';
import { getToken } from 'next-auth/jwt';
import { applyCorsHeaders, applyCorsPreflightHeaders, getAllowedCorsOrigin, isCorsPreflight } from './lib/cors';

const PROTECTED_API_PREFIXES = [
  '/api/project',
  '/api/project_document',
  '/api/project_team',
  '/api/admin',
  '/api/task',
  '/api/task_comment',
  '/api/task_document',
  '/api/task_team',
  '/api/user',
  '/api/integrator',
  '/api/invoice',
  '/api/notifications',
  '/api/scheduler',
];

const isApiRoute = (pathname) => pathname.startsWith('/api');
const isProtectedApiRoute = (pathname) =>
  PROTECTED_API_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
const isAdminRoute = (pathname) =>
  pathname.startsWith('/protected/admin') || pathname.startsWith('/api/admin');

const denyAdminAccess = (req) => {
  if (isApiRoute(req.nextUrl.pathname)) {
    return NextResponse.json({ error: 'Forbidden', message: 'Administrator access required' }, { status: 403 });
  }

  return NextResponse.redirect(new URL('/login?error=admin_access_required', req.url));
};

export async function proxy(req) {
  const { pathname } = req.nextUrl;
  if (!isApiRoute(pathname)) return authenticate(req);

  const origin = req.headers.get('origin');
  const allowedOrigin = getAllowedCorsOrigin(origin);
  if (isCorsPreflight(req.method, origin)) {
    const headers = new Headers();
    applyCorsPreflightHeaders(headers, allowedOrigin);
    return new NextResponse(null, { status: 204, headers });
  }

  const response = isProtectedApiRoute(pathname) ? await authenticate(req) : NextResponse.next();
  applyCorsHeaders(response.headers, allowedOrigin);
  return response;
}

async function authenticate(req) {
  try {
    const { pathname } = req.nextUrl;


    // -------------------------------------------
    // 2. Read Bearer authorization BEFORE NextAuth
    // -------------------------------------------
    const authHeader = req.headers.get("x-access-token");

    // -------------------------------------------
    // 3. NextAuth cookie-based authentication
    // -------------------------------------------
    const nextToken = await getToken({
      req,
      secret: process.env.NEXTAUTH_SECRET,
      // Must match the cookie naming used by NextAuth (useSecureCookies in auth.js).
      secureCookie: process.env.NODE_ENV === 'production',
    });

    if (nextToken) {
      if (isAdminRoute(pathname) && nextToken.role !== 'admin') return denyAdminAccess(req);
      return NextResponse.next();
    }

    // -------------------------------------------
    // 4. Mobile Bearer token authentication
    // -------------------------------------------
    if (authHeader?.startsWith('Bearer ')) {
      const bearerToken = authHeader.split(' ')[1];
      try {
        const decoded = await AuthService.verifyAccessToken(bearerToken);
        if (!decoded) {
          throw new Error('Invalid bearer token');
        }
        if (isAdminRoute(pathname) && decoded?.role !== 'admin') return denyAdminAccess(req);
        return NextResponse.next();
      } catch (e) {
        console.warn('❌ Invalid bearer token');
      }
    }

    // -------------------------------------------
    // 5. Block non-API routes
    // -------------------------------------------
    if (isApiRoute(pathname)) {
      return NextResponse.json(
        { error: 'Unauthorized', message: 'Authentication required' },
        { status: 401 }
      );
    }

    const returnUrl = encodeURIComponent(req.nextUrl.pathname);
    return NextResponse.redirect(new URL(`/login?returnUrl=${returnUrl}`, req.url));
  } catch (error) {
    console.error('Authentication middleware error:', error);
    return NextResponse.json(
      { error: 'Internal server error', message: 'Authentication failed' },
      { status: 500 }
    );
  }
}

export const config = {
  matcher: ['/protected/:path*', '/api/:path*']
};
