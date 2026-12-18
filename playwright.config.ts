import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 45_000,
  expect: { timeout: 12_000 },
  use: {
    baseURL: process.env.REDLINE_BASE_URL || 'http://127.0.0.1:4173/',
    browserName: process.env.REDLINE_WEBKIT ? 'webkit' : 'chromium',
    channel: process.env.REDLINE_CHROME_CHANNEL,
    viewport: { width: 1440, height: 960 },
  },
  ...(process.env.REDLINE_BASE_URL ? {} : {
    webServer: { command: 'npx vite preview --host 127.0.0.1 --strictPort', port: 4173, reuseExistingServer: !process.env.CI },
  }),
});
