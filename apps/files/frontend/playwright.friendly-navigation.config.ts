import { defineConfig } from '@playwright/test'

import base from './playwright.config'

export default defineConfig({
  ...base,
  testMatch: [
    'friendly-navigation.spec.ts',
    'folder-search.spec.ts',
    'first-document.spec.ts',
    'first-document-long-path.spec.ts',
  ],
  use: {
    ...base.use,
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
})
