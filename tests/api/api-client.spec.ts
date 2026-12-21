import { test, expect } from '@playwright/test';
import * as apiUrl from '../../utils/apiUrl';
import { zat, apiFetch } from '../../utils/api';
import { capitalize } from '../../utils/utils';

const originalFetch = globalThis.fetch;

type Call = { url: string; init: RequestInit };

const stubFetch = (handler: (url: string, init: RequestInit) => Response | Promise<Response>) => {
  const calls: Call[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    return handler(url, init);
  }) as typeof fetch;
  return calls;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test.afterEach(() => {
  globalThis.fetch = originalFetch;
});

test.describe('internal API URLs', () => {
  test('are same-origin relative paths without trailing slashes', () => {
    const urls: string[] = [];
    const collect = (value: unknown) => {
      if (typeof value === 'string') urls.push(value);
      else if (value && typeof value === 'object') Object.values(value).forEach(collect);
    };
    Object.values(apiUrl).forEach(collect);

    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      expect(url, url).toMatch(/^\/api\//);
      expect(url.split('?')[0], url).not.toMatch(/\/$/);
      expect(url, url).not.toMatch(/onrender\.com|snatchi\.co\.uk|localhost/);
    }
  });
});

test.describe('zat', () => {
  test('returns unwrapped data on success', async () => {
    stubFetch(() => json({ data: [{ id: 1 }] }));
    const result = await zat(apiUrl.USER.fetch, null, 'GET');
    expect(result.success).toBe(true);
    expect(result.data).toEqual([{ id: 1 }]);
  });

  test('sends same-origin credentials and bypasses the HTTP cache', async () => {
    const calls = stubFetch(() => json({ data: [] }));
    await zat(apiUrl.PROJECT.recent, null, 'GET');
    expect(calls[0].init.credentials).toBe('same-origin');
    expect(calls[0].init.cache).toBe('no-store');
  });

  test('appends query parameters to GET requests', async () => {
    const calls = stubFetch(() => json({ data: [] }));
    await zat(apiUrl.SCHEDULER.getByEngineer, null, 'GET', { action: 'getAllSchedules' });
    expect(calls[0].url).toBe('/api/scheduler?action=getAllSchedules');
  });

  test('does not retry 401 responses and surfaces the server message', async () => {
    const calls = stubFetch(() => json({ error: 'Unauthorized' }, 401));
    const result = await zat(apiUrl.PROJECT.recent, null, 'GET');
    expect(calls).toHaveLength(1);
    expect(result).toEqual({ success: false, status: 401, errorMessage: 'Unauthorized' });
  });

  test('does not retry 403 responses and falls back to a friendly message', async () => {
    const calls = stubFetch(() => new Response('', { status: 403 }));
    const result = await zat(apiUrl.USER.fetch, null, 'GET');
    expect(calls).toHaveLength(1);
    expect(result.success).toBe(false);
    expect(result.status).toBe(403);
    expect(result.errorMessage).toBe('You do not have permission to perform this action.');
  });

  test('does not retry server errors', async () => {
    const calls = stubFetch(() => new Response('', { status: 500, statusText: 'Internal Server Error' }));
    const result = await zat(apiUrl.PROJECT.recent, null, 'GET');
    expect(calls).toHaveLength(1);
    expect(result.success).toBe(false);
    expect(result.status).toBe(500);
  });

  test('reports network failures without retrying', async () => {
    const calls = stubFetch(() => {
      throw new TypeError('Failed to fetch');
    });
    const result = await zat(apiUrl.PROJECT.recent, null, 'GET');
    expect(calls).toHaveLength(1);
    expect(result.success).toBe(false);
    expect(result.errorMessage).toMatch(/Unable to reach the server/);
  });

  test('lets the browser set the multipart boundary for FormData bodies', async () => {
    const calls = stubFetch(() => json({ data: true }));
    const form = new FormData();
    form.append('file', new Blob(['x']), 'x.txt');
    await zat(apiUrl.DOCUMENT.uploadOne, form, 'POST');
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers['Content-Type']).toBeUndefined();
    expect(calls[0].init.body).toBeInstanceOf(FormData);
  });
});

test.describe('apiFetch', () => {
  test('applies same-origin credentials and no-store by default', async () => {
    const calls = stubFetch(() => new Response('ok'));
    await apiFetch('/api/notifications/unread-count');
    expect(calls[0].url).toBe('/api/notifications/unread-count');
    expect(calls[0].init.credentials).toBe('same-origin');
    expect(calls[0].init.cache).toBe('no-store');
  });

  test('lets callers override defaults and returns the raw Response', async () => {
    const calls = stubFetch(() => new Response('{}', { status: 401 }));
    const response = await apiFetch('/api/user/seed', { method: 'POST', credentials: 'include' });
    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].init.credentials).toBe('include');
    expect(response.status).toBe(401);
  });
});

test.describe('capitalize', () => {
  test('returns an empty string for missing values instead of throwing', async () => {
    expect(capitalize(null as unknown as string)).toBe('');
    expect(capitalize(undefined as unknown as string)).toBe('');
    expect(capitalize('jOHN')).toBe('John');
  });
});
