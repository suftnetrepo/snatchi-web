import { defineConfig, devices } from '@playwright/test';

// Dedicated config for the API regression suite. It does not start a dev server:
// point SNATCHI_BASE_URL at a running build (for example http://localhost:3100).
export default defineConfig({
  testDir: './tests/api',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.SNATCHI_BASE_URL || 'http://localhost:3100',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
