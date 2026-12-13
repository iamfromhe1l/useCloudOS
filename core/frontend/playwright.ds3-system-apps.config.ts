import { defineConfig } from '@playwright/test'

import base from './playwright.config'

export default defineConfig({
  ...base,
  testMatch: [
    'ds3-system-apps.spec.ts',
    'store-discovery.spec.ts',
    'settings-friendly-ux.spec.ts',
    'storage-overview.spec.ts',
    'store-profile-preview.spec.ts',
    'store-migration-review.spec.ts',
    'store-recipes.spec.ts',
    'store-oci-install.spec.ts',
    'store-oci-management.spec.ts',
  ],
  use: {
    ...base.use,
    baseURL: 'http://127.0.0.1:4173',
    serviceWorkers: 'block',
    launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM },
  },
  webServer: {
    command:
      'npx --no-install vite preview --outDir dist --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
  },
})
