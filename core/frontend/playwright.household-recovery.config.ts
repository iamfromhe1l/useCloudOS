import { defineConfig } from '@playwright/test'

import base from './playwright.config'

export default defineConfig({
  ...base,
  testDir: './acceptance',
  testMatch: 'household-recovery.preview.ts',
  use: {
    ...base.use,
    baseURL: 'http://127.0.0.1:6006',
    serviceWorkers: 'block',
    launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM },
  },
  webServer: {
    command:
      'node ../../node_modules/vite/bin/vite.js preview --outDir storybook-static --host 127.0.0.1 --port 6006 --strictPort',
    url: 'http://127.0.0.1:6006',
    reuseExistingServer: false,
  },
})
