import { defineConfig } from '@playwright/test'

// End-to-end flows against the whole product (Docker Compose: nginx, the API and Postgres), at a
// desktop and a phone size. https://playwright.dev/docs/test-configuration
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.spec.ts',
  forbidOnly: true,
  retries: 0,
  // Waits, not assertions: parsing a PDF or creating a demo workspace took over the default 5 s
  // when the machine was busy, failing flows with nothing wrong (LOG 046).
  expect: { timeout: 10_000 },
  workers: process.env.CI ? 2 : 4,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8080',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } } },
    {
      name: 'phone',
      use: {
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
})
