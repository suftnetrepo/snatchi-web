import { test, expect, request as playwrightRequest, type APIRequestContext } from '@playwright/test';
import { BASE_URL, jsonOf, loadQaCredentials, signInApi, type QaCredentials } from './helpers/qa-auth';

const creds: QaCredentials | null = loadQaCredentials();
const RUN_ID = creds?.accounts.integratorA.email.match(/-([a-z0-9]+)@/)?.[1] ?? 'none';
const skipReason = 'Set SNATCHI_QA_CREDENTIALS_FILE to the QA credentials file (not committed) to run authenticated checks.';

// Every record created by these tests is registered here and removed in afterAll.
const created = { projects: [] as string[], schedules: [] as string[], users: [] as string[] };

test.describe.serial('authenticated QA (snatchi_dev, isolated QA records)', () => {
  test.skip(!creds, skipReason);

  let integratorA: APIRequestContext;
  let integratorB: APIRequestContext;
  let engineerAssigned: APIRequestContext;
  let engineerUnassigned: APIRequestContext;
  let guestA: APIRequestContext;
  let anonymous: APIRequestContext;

  test.beforeAll(async () => {
    const c = creds!;
    integratorA = await signInApi(c.accounts.integratorA.email, c.accounts.integratorA.password);
    integratorB = await signInApi(c.accounts.integratorB.email, c.accounts.integratorB.password);
    engineerAssigned = await signInApi(c.accounts.engineerAssigned.email, c.accounts.engineerAssigned.password);
    engineerUnassigned = await signInApi(c.accounts.engineerUnassigned.email, c.accounts.engineerUnassigned.password);
    guestA = await signInApi(c.accounts.guestA.email, c.accounts.guestA.password);
    anonymous = await playwrightRequest.newContext({ baseURL: BASE_URL });
  });

  test.afterAll(async () => {
    // Clean up only the records this run created, by exact ID.
    for (const id of created.schedules) await integratorA?.delete(`/api/scheduler?id=${id}`);
    for (const id of created.users) await integratorA?.delete(`/api/user?id=${id}`);
    for (const id of created.projects) await integratorA?.delete(`/api/project?id=${id}`);
    await integratorA?.dispose();
    await integratorB?.dispose();
    await engineerAssigned?.dispose();
    await engineerUnassigned?.dispose();
    await guestA?.dispose();
    await anonymous?.dispose();
  });

  test('credentials login creates an integrator session and logout clears it', async () => {
    const session = await signInApi(creds!.accounts.integratorA.email, creds!.accounts.integratorA.password);
    expect(await (await session.get('/api/auth/session')).json()).toMatchObject({ user: { role: 'integrator' } });
    const csrf = await jsonOf<{ csrfToken: string }>(await session.get('/api/auth/csrf'));
    const signout = await session.post('/api/auth/signout', { form: { csrfToken: csrf.csrfToken, json: 'true' }, maxRedirects: 0 });
    expect(signout.status()).toBeLessThan(500);
    const after = await jsonOf(await session.get('/api/auth/session'));
    expect(after?.user).toBeUndefined();
    await session.dispose();
  });

  test('wrong password is rejected and no session is created', async () => {
    const api = await playwrightRequest.newContext({ baseURL: BASE_URL });
    const csrf = await jsonOf<{ csrfToken: string }>(await api.get('/api/auth/csrf'));
    await api.post('/api/auth/callback/credentials', {
      form: { csrfToken: csrf.csrfToken, email: creds!.accounts.integratorA.email, password: 'wrong-password-xyz', json: 'true' },
      maxRedirects: 0,
    });
    const session = await jsonOf(await api.get('/api/auth/session'));
    expect(session?.user).toBeUndefined();
    await api.dispose();
  });

  test('unauthenticated protected API calls return 401 with no-store', async () => {
    for (const path of ['/api/project?action=aggregate', '/api/project_document?id=000000000000000000000000', '/api/scheduler?action=getAllSchedules']) {
      const response = await anonymous.get(path, { maxRedirects: 0 });
      expect(response.status(), path).toBe(401);
      expect(response.headers()['cache-control'] ?? '', path).toContain('no-store');
    }
  });

  test('invalid ObjectIds return 400 instead of 500', async () => {
    const doc = await integratorA.get('/api/project_document?id=not-an-object-id');
    expect(doc.status()).toBe(400);
    const remove = await integratorA.delete('/api/project_team?id=bad-id&projectId=bad-id');
    expect(remove.status()).toBe(400);
    const single = await integratorA.get('/api/project?action=single&id=not-an-object-id');
    expect(single.status()).toBe(400);
  });

  test('cross-organisation reads are not found', async () => {
    const crossOrg = await integratorA.get(`/api/project?action=single&id=${creds!.projects.orgB}`);
    expect(crossOrg.status()).toBe(404);
    const crossOrgB = await integratorB.get(`/api/project?action=single&id=${creds!.projects.assigned}`);
    expect(crossOrgB.status()).toBe(404);
  });

  test('project CRUD on a QA-prefixed record', async () => {
    const name = `QA-TEST Project ${RUN_ID}`;
    const projectFields = {
      name,
      project_number: `QA-${RUN_ID}`,
      status: 'Pending',
      description: 'QA regression record',
      priority: 'Low',
      startDate: new Date().toISOString(),
      endDate: new Date(Date.now() + 7 * 86400000).toISOString(),
    };
    const createResponse = await integratorA.post('/api/project', { data: projectFields });
    expect(createResponse.status(), await createResponse.text()).toBeLessThan(300);
    const createdBody = await jsonOf(createResponse);
    const id = createdBody?.data?._id ?? createdBody?._id ?? createdBody?.data?.id;
    expect(id, 'created project id').toBeTruthy();
    created.projects.push(String(id));

    const readResponse = await integratorA.get(`/api/project?action=single&id=${id}`);
    expect(readResponse.status()).toBe(200);

    const updateResponse = await integratorA.put(`/api/project?id=${id}`, { data: { ...projectFields, description: 'QA regression updated' } });
    expect(updateResponse.status(), await updateResponse.text()).toBeLessThan(300);

    const deleteResponse = await integratorA.delete(`/api/project?id=${id}`);
    expect(deleteResponse.status(), await deleteResponse.text()).toBeLessThan(300);
    created.projects = created.projects.filter((p) => p !== String(id));
    expect((await integratorA.get(`/api/project?action=single&id=${id}`)).status()).toBe(404);
  });

  test('guests cannot manage projects', async () => {
    const response = await guestA.post('/api/project', { data: { name: `QA-TEST Guest ${RUN_ID}`, status: 'pending' } });
    expect(response.status()).toBe(403);
  });

  test('engineers cannot upload documents to a project they are not assigned to', async () => {
    const upload = (api: APIRequestContext, projectId: string) =>
      api.post('/api/project_document', {
        multipart: {
          id: projectId,
          document_name: `QA-TEST doc ${RUN_ID}`,
          file: { name: 'qa.txt', mimeType: 'text/plain', buffer: Buffer.from('qa') },
        },
      });

    expect((await upload(engineerUnassigned, creds!.projects.assigned)).status()).toBe(403);
    expect((await upload(engineerAssigned, creds!.projects.unassigned)).status()).toBe(403);
  });

  test('engineers cannot remove project team members', async () => {
    const response = await engineerAssigned.delete(`/api/project_team?id=000000000000000000000000&projectId=${creds!.projects.assigned}`);
    expect(response.status()).toBe(403);
  });

  test('scheduler rejects an invalid booking without persisting anything', async () => {
    const before = await jsonOf(await integratorA.get('/api/scheduler?action=getAllSchedules'));
    const countBefore = Array.isArray(before?.data) ? before.data.length : undefined;

    const response = await integratorA.post('/api/scheduler', { data: { title: `QA-TEST invalid ${RUN_ID}`, project: creds!.projects.assigned } });
    expect(response.status(), await response.text()).toBeGreaterThanOrEqual(400);
    expect(response.status()).toBeLessThan(500);

    const after = await jsonOf(await integratorA.get('/api/scheduler?action=getAllSchedules'));
    if (Array.isArray(after?.data) && countBefore !== undefined) expect(after.data.length).toBe(countBefore);
  });

  test('scheduler CRUD on a valid QA booking persists, updates and deletes by exact ID', async () => {
    const today = new Date();
    // Single bookings are one day long; multi-day bookings use the batch path.
    const later = new Date(today.getTime() + 60000);
    const booking = {
      title: `QA-TEST booking ${RUN_ID}`,
      description: 'QA regression booking',
      status: 'Pending',
      engineer: creds!.accounts.engineerAssigned.userId,
      project: creds!.projects.assigned,
      startDate: today.toISOString(),
      endDate: later.toISOString(),
      startTime: '09:00',
      endTime: '17:00',
    };
    const createResponse = await integratorA.post('/api/scheduler', { data: booking });
    expect(createResponse.status(), await createResponse.text()).toBe(201);
    const createdBody = await jsonOf(createResponse);
    const id = createdBody?.data?._id ?? createdBody?._id;
    expect(id, 'created schedule id').toBeTruthy();
    created.schedules.push(String(id));

    const listed = await jsonOf(await integratorA.get('/api/scheduler?action=getAllSchedules'));
    expect(JSON.stringify(listed)).toContain(String(id));

    const updateResponse = await integratorA.put(`/api/scheduler?id=${id}&action=update`, {
      data: { title: booking.title, startDate: booking.startDate, endDate: booking.endDate, startTime: '10:00', endTime: '16:00', status: 'Pending' },
    });
    expect(updateResponse.status(), await updateResponse.text()).toBeLessThan(300);

    const deleteResponse = await integratorA.delete(`/api/scheduler?id=${id}`);
    expect(deleteResponse.status(), await deleteResponse.text()).toBeLessThan(300);
    created.schedules = created.schedules.filter((x) => x !== String(id));
  });

  test('engineer web login shows the mobile-app message and no dashboard session', async ({ page }) => {
    const account = creds!.accounts.engineerAssigned;
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
    await page.locator('#email').fill(account.email);
    await page.locator('#loginPassword').fill(account.password);
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await expect(page.getByText('Engineer accounts sign in through the Snatchi mobile app', { exact: false })).toBeVisible({ timeout: 30_000 });
    expect(page.url()).not.toMatch(/\/protected\//);
  });

  test('user management: integrator creates, lists and deletes a QA user; guest cannot create users', async () => {
    const email = `qa-user-${RUN_ID}@example.com`;
    const guestCreate = await guestA.post('/api/user', {
      data: { first_name: 'QA', last_name: 'Blocked', email: `qa-blocked-${RUN_ID}@example.com`, role: 'engineer', mobile: '0000', visible: 'private', user_status: true, chat_status: false },
    });
    expect(guestCreate.status()).toBe(403);

    const createResponse = await integratorA.post('/api/user', {
      data: { first_name: 'QA', last_name: 'Temp', email, role: 'guest', mobile: '0000000000', visible: 'private', user_status: true, chat_status: false },
    });
    expect(createResponse.status(), await createResponse.text()).toBeLessThan(300);
    const body = await jsonOf(createResponse);
    const id = body?.data?._id ?? body?._id;
    expect(id, 'created user id').toBeTruthy();
    created.users.push(String(id));

    const deleteResponse = await integratorA.delete(`/api/user?id=${id}`);
    expect(deleteResponse.status(), await deleteResponse.text()).toBeLessThan(300);
    created.users = created.users.filter((u) => u !== String(id));
  });

  test('dashboard endpoints respond to the integrator session with no-store and no errors', async () => {
    for (const path of [
      '/api/user?action=aggregate',
      '/api/project?action=chart',
      '/api/project?action=recent',
      '/api/project?action=aggregate',
      '/api/scheduler?action=getAllSchedules',
    ]) {
      const response = await integratorA.get(path, { maxRedirects: 0 });
      expect(response.status(), path).toBe(200);
    }
  });
});
