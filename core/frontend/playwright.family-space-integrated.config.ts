import { defineConfig } from '@playwright/test'

import base from './playwright.config'

export default defineConfig({
  ...base,
  testMatch: [
    'settings-family.spec.ts',
    'family-space.spec.ts',
    'family-household-pilot.spec.ts',
    'files-mobile-workflow.spec.ts',
  ],
  use: {
    ...base.use,
    baseURL: 'http://127.0.0.1:4173',
    serviceWorkers: 'block',
    launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM },
  },
  webServer: {
    command:
      'npx --no-install vite preview --config vite.family-space-fixture.config.ts --outDir dist --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
  },
})
