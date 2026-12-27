import { defineConfig } from '@playwright/test'

import base from './playwright.config'

export default defineConfig({
  ...base,
  testMatch: [
    'family-space/family-space.spec.ts',
    'family-space/family-content.spec.ts',
    'family-space/family-sharing-confirmation.spec.ts',
    'family-space/family-shared-by-me.spec.ts',
  ],
  use: {
    ...base.use,
    serviceWorkers: 'block',
    launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM },
  },
  projects: [
    ...base.projects!,
    { name: 'compact-dark', use: { viewport: { width: 390, height: 844 }, colorScheme: 'dark' } },
    {
      name: 'desktop-light',
      use: { viewport: { width: 1440, height: 900 }, colorScheme: 'light' },
    },
  ],
  webServer: {
    command: 'vite --host 127.0.0.1 --port 4176 --strictPort',
    url: 'http://127.0.0.1:4176/e2e/family-space/fixture.html',
    reuseExistingServer: false,
  },
})
