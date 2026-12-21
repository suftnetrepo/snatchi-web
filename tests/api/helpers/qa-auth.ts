import { existsSync, readFileSync } from 'fs';
import { request as playwrightRequest, type APIRequestContext, type APIResponse } from '@playwright/test';

export const BASE_URL = process.env.SNATCHI_BASE_URL || 'http://localhost:3100';

export type QaAccount = { email: string; password: string; role: string; userId: string };
export type QaCredentials = {
  accounts: Record<'integratorA' | 'engineerAssigned' | 'engineerUnassigned' | 'guestA' | 'managerA' | 'integratorB', QaAccount>;
  projects: Record<'assigned' | 'unassigned' | 'orgB', string>;
  organisations: Record<'a' | 'b', string>;
};

// Credentials live outside the repository. CI does not have this file, so
// authenticated suites are skipped there and reported as skipped.
export const loadQaCredentials = (): QaCredentials | null => {
  const file = process.env.SNATCHI_QA_CREDENTIALS_FILE;
  if (!file || !existsSync(file)) return null;
  return JSON.parse(readFileSync(file, 'utf8')) as QaCredentials;
};

// Signs in through the real NextAuth credentials flow (CSRF token, then callback),
// the same path the login form uses. Returns a request context that holds the session cookie.
export const signInApi = async (email: string, password: string): Promise<APIRequestContext> => {
  const api = await playwrightRequest.newContext({ baseURL: BASE_URL });
  const csrf = await api.get('/api/auth/csrf');
  if (!csrf.ok()) throw new Error(`CSRF request failed with ${csrf.status()}`);
  const { csrfToken } = (await csrf.json()) as { csrfToken: string };

  const callback = await api.post('/api/auth/callback/credentials', {
    form: { csrfToken, email, password, callbackUrl: `${BASE_URL}/`, json: 'true' },
    maxRedirects: 0,
  });
  if (callback.status() >= 500) throw new Error(`Credentials callback failed with ${callback.status()}`);

  const session = await api.get('/api/auth/session');
  const body = (await session.json()) as { user?: { email?: string } };
  if (!body?.user?.email) throw new Error(`Sign-in did not create a session for ${email}`);
  return api;
};

export const jsonOf = async <T = any>(response: APIResponse): Promise<T> => {
  const text = await response.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    return { raw: text } as T;
  }
};
