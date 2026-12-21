import { test, expect } from '@playwright/test';
import { readdirSync, readFileSync, statSync, existsSync } from 'fs';
import { join } from 'path';
import { loadQaCredentials, signInApi } from './helpers/qa-auth';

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
const creds = loadQaCredentials();
const skipReason = 'Set SNATCHI_QA_CREDENTIALS_FILE to the QA credentials file (not committed) to run authenticated checks.';

const DASHBOARD_ENDPOINTS = [
  '/api/user?action=aggregate',
  '/api/project?action=chart',
  '/api/project?action=recent',
  '/api/project?action=aggregate',
  '/api/scheduler?action=getAllSchedules',
];

test.describe('dashboard requests through the login form', () => {
  test.skip(!creds, skipReason);

  test('login form reaches the dashboard; each API call is made once, without redirects, errors or Render-origin requests', async ({ page }) => {
    const apiRequests: string[] = [];
    const renderRequests: string[] = [];
    const failures: string[] = [];

    page.on('request', (req) => {
      const u = new URL(req.url());
      if (u.hostname.includes('onrender.com')) renderRequests.push(req.url());
      // Sentry's same-origin tunnel (/api/<id>/envelope/) is not an application API call.
      if (u.pathname.startsWith('/api/') && !u.pathname.endsWith('/envelope/')) apiRequests.push(`${u.pathname}${u.search}`);
    });
    page.on('response', (res) => {
      const u = new URL(res.url());
      if (u.pathname.startsWith('/api/') && res.status() >= 300) {
        failures.push(`${res.status()} ${u.pathname}${u.search}`);
      }
    });

    const account = creds!.accounts.integratorA;
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
    await page.locator('#email').fill(account.email);
    await page.locator('#loginPassword').fill(account.password);
    // Dashboard data is fetched after session and entitlement checks, so an idle
    // network gap can occur before the calls start. Wait for each response instead.
    const dashboardResponses = DASHBOARD_ENDPOINTS.map((endpoint) =>
      page.waitForResponse((res) => {
        const u = new URL(res.url());
        return `${u.pathname}${u.search}` === endpoint;
      }, { timeout: 60_000 })
    );
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await page.waitForURL(/\/protected\/integrator\/dashboard/, { timeout: 30_000 });
    await Promise.all(dashboardResponses);
    await page.waitForLoadState('networkidle');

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
  test.skip(!creds, skipReason);

  for (const path of ['/api/user/subscription', '/api/stripe/integrator/connect-status']) {
    test(`${path} succeeds with an integrator session`, async () => {
      const api = await signInApi(creds!.accounts.integratorA.email, creds!.accounts.integratorA.password);
      try {
        const response = await api.get(path, { maxRedirects: 0 });
        expect(response.status(), path).toBe(200);
      } finally {
        await api.dispose();
      }
    });

    test(`${path} returns 401 without a session`, async ({ request }) => {
      const response = await request.get(`${BASE_URL}${path}`, { maxRedirects: 0 });
      expect(response.status()).toBe(401);
    });
  }
});
