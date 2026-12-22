import { test, expect } from '@playwright/test';

test.describe('chat custom token endpoint', () => {
  test('rejects unauthenticated POST without minting a token', async ({ request }) => {
    const response = await request.post('/api/chat/token', {
      failOnStatusCode: false,
      maxRedirects: 0,
    });

    expect(response.status()).toBe(401);
    expect(response.headers()['cache-control']).toContain('no-store');

    const body = await response.json();
    expect(body.error).toBe('Unauthorized');
    expect(body.data).toBeUndefined();
  });

  test('rejects forged bearer credentials', async ({ request }) => {
    const response = await request.post('/api/chat/token', {
      failOnStatusCode: false,
      maxRedirects: 0,
      headers: { 'x-access-token': 'Bearer not-a-real-token' },
    });

    expect(response.status()).toBe(401);
    const body = await response.json();
    expect(body.data).toBeUndefined();
  });

  test('does not expose the endpoint to GET', async ({ request }) => {
    const response = await request.get('/api/chat/token', {
      failOnStatusCode: false,
      maxRedirects: 0,
    });

    expect(response.status()).toBe(405);
  });
});
