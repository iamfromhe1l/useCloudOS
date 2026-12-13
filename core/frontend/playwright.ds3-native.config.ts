import { defineConfig } from '@playwright/test'

const active = ['files', 'containers'].filter(
  (app) => process.env['USECLOUD_DS3_' + app.toUpperCase() + '_PHASE'],
)
if (active.length !== 1) throw new Error('Set exactly one disposable Files or Containers phase')
export default defineConfig({
  testDir: './tests',
  testMatch: '**/ds3-' + active[0] + '-lifecycle.pw.ts',
  projects: [
    {
      name: 'desktop',
      use: { browserName: 'chromium', viewport: { width: 1440, height: 900 }, locale: 'en-US' },
    },
  ],
  workers: 1,
  retries: 0,
  forbidOnly: true,
  reporter: 'line',
  use: { trace: 'off', video: 'off', screenshot: 'off' },
})
