import { defineConfig } from '@playwright/test'

import config from './playwright.config'

export default defineConfig({
  ...config,
  testMatch: [
    'catalog-recipe-preview.spec.ts',
    'github-repository-preview.spec.ts',
    'store-recipes-states.spec.ts',
  ],
  use: {
    ...config.use,
    baseURL: 'http://127.0.0.1:6006',
    launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM },
  },
  webServer: {
    command:
      '../../node_modules/.bin/vite preview --outDir storybook-static --host 127.0.0.1 --port 6006 --strictPort',
    url: 'http://127.0.0.1:6006',
    reuseExistingServer: false,
  },
})
