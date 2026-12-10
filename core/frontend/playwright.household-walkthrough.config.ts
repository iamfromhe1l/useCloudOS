import { defineConfig } from '@playwright/test'

import base from './playwright.config'

export default defineConfig({
  ...base,
  testDir: './acceptance',
  testMatch: 'household-walkthrough.walkthrough.ts',
  use: {
    ...base.use,
    baseURL: 'http://127.0.0.1:4173',
    serviceWorkers: 'block',
    acceptDownloads: false,
    launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM },
  },
  webServer: {
    command: 'npx --no-install vite preview --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
  },
})
