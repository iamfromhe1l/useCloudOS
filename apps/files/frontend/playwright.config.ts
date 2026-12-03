import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4176'

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results/files-e2e',
  forbidOnly: Boolean(process.env.CI),
  // Chromium clipboard is shared by pages in a browser process.
  workers: 1,
  reporter: 'list',
  use: {
    baseURL,
    browserName: 'chromium',
    locale: 'en-US',
    timezoneId: 'UTC',
    reducedMotion: 'reduce',
  },
  projects: [
    { name: 'compact-light', use: { viewport: { width: 390, height: 844 }, colorScheme: 'light' } },
    { name: 'desktop-dark', use: { viewport: { width: 1440, height: 900 }, colorScheme: 'dark' } },
  ],
  webServer: {
    command: 'vite --host 127.0.0.1 --port 4176 --strictPort',
    url: baseURL + '/e2e/fixture.html',
    reuseExistingServer: false,
  },
})
