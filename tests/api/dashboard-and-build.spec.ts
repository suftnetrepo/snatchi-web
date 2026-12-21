import { test, expect } from '@playwright/test';
import { readdirSync, readFileSync, statSync, existsSync } from 'fs';
import { join } from 'path';

const STATIC_DIR = join(process.cwd(), '.next', 'static');

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });

test.describe('production client bundles', () => {
  test.beforeAll(() => {
    if (!existsSync(STATIC_DIR)) {
      throw new Error('Run `npm run build` before this test: .next/static is missing.');
    }
  });

  test('do not contain the Render origin or database connection strings', () => {
    const files = walk(STATIC_DIR).filter((f) => /\.(js|css|html|json)$/.test(f));
    expect(files.length).toBeGreaterThan(0);

    const forbidden = [
      /snatchi-web\.onrender\.com/,
      /mongodb\+srv:\/\//,
      /mongodb:\/\/[^\s"']*@/,
    ];
    const offenders = files.filter((file) => {
      const content = readFileSync(file, 'utf8');
      return forbidden.some((pattern) => pattern.test(content));
    });
    expect(offenders.map((f) => f.replace(process.cwd(), ''))).toEqual([]);
  });
});

const BASE_URL = process.env.SNATCHI_BASE_URL || 'http://localhost:3100';
const SESSION_TOKEN = process.env.SNATCHI_TEST_SESSION_TOKEN;

const DASHBOARD_ENDPOINTS = [
  '/api/user?action=aggregate',
  '/api/project?action=chart',
  '/api/project?action=recent',
  '/api/project?action=aggregate',
  '/api/scheduler?action=getAllSchedules',
];

test.describe('dashboard requests (requires SNATCHI_TEST_SESSION_TOKEN)', () => {
  test.skip(!SESSION_TOKEN, 'Set SNATCHI_TEST_SESSION_TOKEN to run authenticated dashboard checks.');

  test('each API call is made once, without redirects, errors or Render-origin requests', async ({ page, context }) => {
    const url = new URL(BASE_URL);
    await context.addCookies([
      { name: 'next-auth.session-token', value: SESSION_TOKEN!, domain: url.hostname, path: '/', httpOnly: true },
      {
        name: '__Secure-next-auth.session-token',
        value: SESSION_TOKEN!,
        domain: url.hostname,
        path: '/',
        httpOnly: true,
        secure: true,
      },
    ]);

    const apiRequests: string[] = [];
    const renderRequests: string[] = [];
    const failures: string[] = [];

    page.on('request', (req) => {
      const u = new URL(req.url());
      if (u.hostname.includes('onrender.com')) renderRequests.push(req.url());
      if (u.pathname.startsWith('/api/')) apiRequests.push(`${u.pathname}${u.search}`);
    });
    page.on('response', (res) => {
      const u = new URL(res.url());
      if (u.pathname.startsWith('/api/') && (res.status() >= 300 && res.status() < 400)) {
        failures.push(`${res.status()} ${u.pathname}${u.search}`);
      }
      if (u.pathname.startsWith('/api/') && res.status() >= 400) {
        failures.push(`${res.status()} ${u.pathname}${u.search}`);
      }
    });

    await page.goto(`${BASE_URL}/protected/integrator/dashboard`, { waitUntil: 'networkidle' });

    expect(page.url(), 'session must reach the dashboard, not the login page').toContain('/protected/integrator/dashboard');
    expect(renderRequests).toEqual([]);
    expect(failures).toEqual([]);
    for (const endpoint of DASHBOARD_ENDPOINTS) {
      const count = apiRequests.filter((r) => r === endpoint).length;
      expect(count, endpoint).toBeGreaterThan(0);
      expect(count, endpoint).toBeLessThanOrEqual(1);
    }
    for (const r of apiRequests) {
      expect(r.split('?')[0], r).not.toMatch(/\/$/);
    }
  });
});

test.describe('unauthenticated API access', () => {
  test('protected API routes return 401 without a session', async ({ request }) => {
    const response = await request.get(`${BASE_URL}/api/user?action=aggregate`, { maxRedirects: 0 });
    expect(response.status()).toBe(401);
    expect(response.headers()['cache-control']).toContain('no-store');
  });
});

test.describe('subscription and connect-status APIs', () => {
  const sessionCookie = `next-auth.session-token=${SESSION_TOKEN}; __Secure-next-auth.session-token=${SESSION_TOKEN}`;

  test.skip(!SESSION_TOKEN, 'Set SNATCHI_TEST_SESSION_TOKEN to run authenticated checks.');

  for (const path of ['/api/user/subscription', '/api/stripe/integrator/connect-status']) {
    test(`${path} succeeds with a session`, async ({ request }) => {
      const response = await request.get(`${BASE_URL}${path}`, { headers: { Cookie: sessionCookie }, maxRedirects: 0 });
      expect(response.status()).toBe(200);
    });

    test(`${path} returns 401 without a session`, async ({ request }) => {
      const response = await request.get(`${BASE_URL}${path}`, { maxRedirects: 0 });
      expect(response.status()).toBe(401);
    });
  }
});
