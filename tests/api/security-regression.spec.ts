import { test, expect } from '@playwright/test';

test.describe('anonymous API access', () => {
  test('unauthenticated seed route is not exposed', async ({ request }) => {
    const response = await request.get('/api/services', { maxRedirects: 0 });
    expect(response.status()).toBe(404);
  });

  test('project document upload requires authentication', async ({ request }) => {
    const response = await request.post('/api/project_document', {
      maxRedirects: 0,
      multipart: { document_name: 'qa-anonymous', id: '000000000000000000000000' },
    });
    expect(response.status()).toBe(401);
  });

  test('project document deletion requires authentication', async ({ request }) => {
    const response = await request.delete(
      '/api/project_document?id=000000000000000000000000&projectId=000000000000000000000000',
      { maxRedirects: 0 }
    );
    expect(response.status()).toBe(401);
  });

  test('engineer service rate writes require authentication', async ({ request }) => {
    const put = await request.put('/api/engineer-service-rate?id=000000000000000000000000', {
      maxRedirects: 0,
      data: { serviceName: 'qa-anonymous', rate: 1, rateType: 'hourly' },
    });
    expect(put.status()).toBe(401);

    const del = await request.delete('/api/engineer-service-rate?id=000000000000000000000000', {
      maxRedirects: 0,
    });
    expect(del.status()).toBe(401);
  });
});
