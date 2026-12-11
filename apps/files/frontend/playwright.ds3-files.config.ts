import { defineConfig } from '@playwright/test'

import base from './playwright.friendly-navigation.config'

export default defineConfig({
  ...base,
  testMatch: '*.spec.ts',
})
