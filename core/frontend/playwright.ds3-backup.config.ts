import { defineConfig } from '@playwright/test'

if (
  process.env.USECLOUD_DS3_FILES_PHASE ||
  process.env.USECLOUD_DS3_CONTAINERS_PHASE ||
  !['clean', 'update'].includes(process.env.USECLOUD_DS3_BACKUP_PHASE ?? '')
)
  throw new Error('Select only a disposable Backup clean or update phase')

export default defineConfig({
  testDir: './tests',
  testMatch: '**/ds3-backup-lifecycle.pw.ts',
  workers: 1,
  retries: 0,
  forbidOnly: true,
  reporter: 'line',
  use: {
    browserName: 'chromium',
    viewport: { width: 1440, height: 900 },
    locale: 'en-US',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
    storageState: { cookies: [], origins: [] },
    launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM },
  },
})
