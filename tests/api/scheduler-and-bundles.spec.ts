import { test, expect } from '@playwright/test';

const OBJECT_ID = '000000000000000000000000';

test.describe('scheduler write access requires a session', () => {
  test('anonymous booking creation is rejected before any persistence', async ({ request }) => {
    const response = await request.post('/api/scheduler', {
      maxRedirects: 0,
      data: { qa: 'anonymous' },
    });
    expect(response.status()).toBe(401);
  });

  test('anonymous booking update is rejected', async ({ request }) => {
    const response = await request.put(`/api/scheduler?id=${OBJECT_ID}`, {
      maxRedirects: 0,
      data: { qa: 'anonymous' },
    });
    expect(response.status()).toBe(401);
  });

  test('anonymous booking deletion is rejected', async ({ request }) => {
    const response = await request.delete(`/api/scheduler?id=${OBJECT_ID}`, { maxRedirects: 0 });
    expect(response.status()).toBe(401);
  });
});

test.describe('browser bundles served to clients', () => {
  const FORBIDDEN = [
    { name: 'hardcoded Render API origin', pattern: /snatchi-web\.onrender\.com/ },
    { name: 'MongoDB connection string', pattern: /mongodb(\+srv)?:\/\// },
    { name: 'Stripe secret key', pattern: /sk_(live|test)_[0-9a-zA-Z]{8,}/ },
  ];

  test('pages reference no hardcoded Render origin or database URI in served JavaScript', async ({ request }) => {
    const scriptUrls = new Set<string>();

    for (const path of ['/', '/login']) {
      const html = await (await request.get(path)).text();
      for (const match of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+\.js)"/g)) {
        scriptUrls.add(match[1]);
      }
    }

    expect(scriptUrls.size, 'expected at least one client script to be referenced').toBeGreaterThan(0);

    const findings: string[] = [];
    for (const url of scriptUrls) {
      const body = await (await request.get(url)).text();
      for (const { name, pattern } of FORBIDDEN) {
        if (pattern.test(body)) findings.push(`${url}: ${name}`);
      }
    }

    expect(findings).toEqual([]);
  });
});
