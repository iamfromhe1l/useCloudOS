import { defineConfig } from '@playwright/test'

import shellConfig from '../../../../core/frontend/playwright.config'

export default defineConfig({
  ...shellConfig,
  testDir: '.',
  testMatch: ['surfaces.pw.ts', 'dependencies.pw.ts', 'logs.pw.ts', 'ports.pw.ts'],
  use: { ...shellConfig.use, launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM } },
  projects: shellConfig.projects?.filter(({ name }) => name === 'desktop' || name === 'compact'),
  webServer: {
    command: 'npm run dev -w @usecloud/core-frontend -- --host 127.0.0.1',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: !process.env.CI,
  },
})
