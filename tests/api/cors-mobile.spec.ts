import { test, expect, type APIResponse } from '@playwright/test';

const APPROVED_ORIGINS = ['https://snatchi.co.uk', 'https://snatchi-web.onrender.com'];
const UNAPPROVED_ORIGIN = 'https://evil.example.com';
const PROTECTED_ROUTE = '/api/project';
const UNPROTECTED_ROUTE = '/api/mobile_auth/verifyMobile';
const mobileAccessToken = process.env.SNATCHI_MOBILE_ACCESS_TOKEN;

const corsHeaders = (response: APIResponse) => response.headers();

test.describe('CORS allowlist and mobile API compatibility', () => {
  for (const origin of APPROVED_ORIGINS) {
    test(`approved origin ${origin} receives a credentialed preflight without authentication`, async ({ request }) => {
      const response = await request.fetch(PROTECTED_ROUTE, {
        method: 'OPTIONS',
        failOnStatusCode: false,
        maxRedirects: 0,
        headers: {
          Origin: origin,
          'Access-Control-Request-Method': 'PATCH',
          'Access-Control-Request-Headers': 'content-type,x-access-token,authorization',
        },
      });

      expect(response.status()).toBe(204);
      const headers = corsHeaders(response);
      expect(headers['access-control-allow-origin']).toBe(origin);
      expect(headers['access-control-allow-credentials']).toBe('true');
      expect(headers['access-control-allow-methods']).toContain('PATCH');
      expect(headers['access-control-allow-methods']).toContain('DELETE');
      expect(headers['access-control-allow-headers']).toContain('x-access-token');
      expect(headers['access-control-allow-headers']).toContain('Authorization');
      expect(headers['vary']).toContain('Origin');
    });
  }

  test('preflight on an unprotected mobile route succeeds without authentication', async ({ request }) => {
    const response = await request.fetch(UNPROTECTED_ROUTE, {
      method: 'OPTIONS',
      failOnStatusCode: false,
      maxRedirects: 0,
      headers: { Origin: APPROVED_ORIGINS[0], 'Access-Control-Request-Method': 'POST' },
    });

    expect(response.status()).toBe(204);
    expect(corsHeaders(response)['access-control-allow-origin']).toBe(APPROVED_ORIGINS[0]);
  });

  test('unapproved origins receive no CORS grant on preflight', async ({ request }) => {
    for (const route of [PROTECTED_ROUTE, UNPROTECTED_ROUTE]) {
      const response = await request.fetch(route, {
        method: 'OPTIONS',
        failOnStatusCode: false,
        maxRedirects: 0,
        headers: { Origin: UNAPPROVED_ORIGIN, 'Access-Control-Request-Method': 'GET' },
      });

      const headers = corsHeaders(response);
      expect(headers['access-control-allow-origin']).toBeUndefined();
      expect(headers['access-control-allow-credentials']).toBeUndefined();
      if (route === PROTECTED_ROUTE) expect(response.status()).toBe(401);
    }
  });

  test('unauthenticated protected request from an approved origin returns 401 with CORS headers', async ({ request }) => {
    const response = await request.get(PROTECTED_ROUTE, {
      failOnStatusCode: false,
      maxRedirects: 0,
      headers: { Origin: APPROVED_ORIGINS[0] },
    });

    expect(response.status()).toBe(401);
    expect(corsHeaders(response)['access-control-allow-origin']).toBe(APPROVED_ORIGINS[0]);
    expect(corsHeaders(response)['cache-control']).toBe('private, no-store');
  });

  test('unauthenticated protected request from an unapproved origin is rejected without a CORS grant', async ({ request }) => {
    const response = await request.get(PROTECTED_ROUTE, {
      failOnStatusCode: false,
      maxRedirects: 0,
      headers: { Origin: UNAPPROVED_ORIGIN },
    });

    expect(response.status()).toBe(401);
    expect(corsHeaders(response)['access-control-allow-origin']).toBeUndefined();
  });

  test('native requests without an Origin header are still authenticated and get no CORS header', async ({ request }) => {
    const response = await request.get(PROTECTED_ROUTE, { failOnStatusCode: false, maxRedirects: 0 });

    expect(response.status()).toBe(401);
    expect(corsHeaders(response)['access-control-allow-origin']).toBeUndefined();
  });

  test('an invalid bearer token is rejected with 401 and the approved origin is still echoed', async ({ request }) => {
    const response = await request.get(PROTECTED_ROUTE, {
      failOnStatusCode: false,
      maxRedirects: 0,
      headers: { Origin: APPROVED_ORIGINS[1], 'x-access-token': 'Bearer not-a-real-token' },
    });

    expect(response.status()).toBe(401);
    expect(corsHeaders(response)['access-control-allow-origin']).toBe(APPROVED_ORIGINS[1]);
  });

  test('unprotected routes stay reachable without authentication', async ({ request }) => {
    const response = await request.get(UNPROTECTED_ROUTE, { failOnStatusCode: false, maxRedirects: 0 });

    expect(response.status()).not.toBe(401);
  });

  test('every API response varies by Origin and never uses a wildcard origin', async ({ request }) => {
    for (const route of [PROTECTED_ROUTE, UNPROTECTED_ROUTE, '/api/auth/csrf']) {
      const response = await request.get(route, {
        failOnStatusCode: false,
        maxRedirects: 0,
        headers: { Origin: APPROVED_ORIGINS[0] },
      });

      const headers = corsHeaders(response);
      expect(headers['vary']).toContain('Origin');
      expect(headers['access-control-allow-origin']).not.toBe('*');
    }
  });

  test('a valid mobile bearer token is accepted on protected routes from an approved origin', async ({ request }) => {
    test.skip(
      !mobileAccessToken,
      'Set SNATCHI_MOBILE_ACCESS_TOKEN to an access token issued by the mobile login flow (not committed) to run this check.'
    );

    const response = await request.get(PROTECTED_ROUTE, {
      failOnStatusCode: false,
      maxRedirects: 0,
      headers: { Origin: APPROVED_ORIGINS[0], 'x-access-token': `Bearer ${mobileAccessToken}` },
    });

    expect(response.status()).not.toBe(401);
    expect(response.status()).not.toBe(403);
    expect(corsHeaders(response)['access-control-allow-origin']).toBe(APPROVED_ORIGINS[0]);
  });
});
