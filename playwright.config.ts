import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run against the production build (with its
 * Content-Security-Policy, workers and service worker), served under a
 * sub-path by a static server that behaves like GitHub Pages, so base-path
 * and deep-link bugs show up here, not in production.
 *
 * CHROMIUM_PATH points Playwright at an already installed Chromium.
 */
const BASE = '/unsaid/';
export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:4173${BASE}`,
    trace: 'off',
    acceptDownloads: true,
    permissions: ['clipboard-read', 'clipboard-write'],
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `VITE_FAMILY_ORIGIN=http://localhost:4173 BASE_PATH=${BASE} SITE_URL=http://localhost:4173${BASE} npm run build && node e2e/static-server.mjs 4173 ${BASE}`,
    url: `http://localhost:4173${BASE}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
