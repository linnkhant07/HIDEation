import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: '*.spec.ts',
  use: {
    baseURL: 'http://127.0.0.1:4870',
    channel: 'chromium',
    viewport: { width: 1280, height: 800 },
    screenshot: 'only-on-failure',
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: 'PORT=4870 HOST=127.0.0.1 HOP_LOCKER_ITEM_CHANCE=1 HOP_STORAGE_ITEM_CHANCE=1 HOP_PRACTICE_SEATS=6 pnpm start',
    url: 'http://127.0.0.1:4870/healthz',
    timeout: 20_000,
  },
});
