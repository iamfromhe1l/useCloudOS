// Run from the repository root after building @usecloud/backup.
import AxeBuilder from '@axe-core/playwright'
import { chromium, expect } from '@playwright/test'

const app = 'apps/backup/frontend'
const fixture = 'http://backup.test'
const browser = await chromium.launch({
  executablePath: process.env.USECLOUD_CHROMIUM,
})

const confirmed = {
  kind: 'backup',
  status: 'succeeded',
  time: '2026-11-01T09:00:00Z',
  snapshot: 'snap-old',
}
const failedAttempt = {
  kind: 'backup',
  status: 'failed',
  time: '2026-12-05T09:00:00Z',
  error: 'The backup drive is full.',
}

let jobs = [failedAttempt, confirmed]

async function runAxe(page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(violations.filter(({ impact }) => impact === 'critical' || impact === 'serious')).toEqual(
    [],
  )
}

try {
  for (const [layout, width, height] of [
    ['desktop', 1440, 900],
    ['compact', 390, 844],
  ]) {
    for (const theme of ['light', 'dark']) {
      const context = await browser.newContext({
        viewport: { width, height },
        colorScheme: theme,
      })
      const page = await context.newPage()
      await page.route(fixture + '/**', async (route) => {
        const url = new URL(route.request().url())
        if (url.pathname === '/') {
          return route.fulfill({
            contentType: 'text/html',
            body: `<!doctype html>
            <html lang="en" data-theme="${theme}">
            <head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Backup</title><link rel="stylesheet" href="/theme.css"></head>
            <body style="margin:0;height:100vh;background:var(--uc-surface);color:var(--uc-on-surface);font-family:system-ui">
            <usecloud-backup-v0-15-0></usecloud-backup-v0-15-0>
            <script type="module">
              import '/dist/index.js';
              document.querySelector('usecloud-backup-v0-15-0').host = {version:1,styles:['/dist/style.css'],permissions:[]};
            </script>`,
          })
        }
        if (url.pathname === '/theme.css')
          return route.fulfill({ path: 'packages/theme/styles/theme.css' })
        if (url.pathname.startsWith('/dist/')) return route.fulfill({ path: app + url.pathname })
        if (url.searchParams.has('plans')) {
          return route.fulfill({
            json: {
              plans: [{ id: 'a', name: 'Family photos', source: '/home/user/photos' }],
              mediaConfigured: true,
            },
          })
        }
        if (url.pathname !== '/api/apps/backup/state') return route.abort()
        return route.fulfill({
          json: {
            name: 'Family photos',
            source: '/home/user/photos',
            sourceKind: 'directory',
            destination: 'media',
            mediaConfigured: true,
            jobs,
            ...(jobs.length > 0 && {
              latestOperation: { kind: 'backup', status: 'failed', startedAt: failedAttempt.time },
            }),
          },
        })
      })

      jobs = [failedAttempt, confirmed]
      await page.goto(fixture)

      // Confirmed backup with a newer failed attempt: the date and the attempt stay separate.
      await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible()
      await expect(page.getByText('Last confirmed backup')).toBeVisible()
      await expect(page.locator('time[datetime="2026-11-01T09:00:00.000Z"]')).toBeVisible()
      await expect(page.getByText('Last backup attempt')).toBeVisible()
      await expect(page.getByText('Failed', { exact: true })).toBeVisible()
      await expect(page.locator('time[datetime="2026-12-05T09:00:00.000Z"]')).toBeVisible()
      await expect(page.getByText('Backed up from')).toBeVisible()
      await expect(page.getByText('/home/user/photos')).toBeVisible()
      await expect(page.getByText('Backed up to')).toBeVisible()
      await expect(page.getByText('Configured backup drive')).toBeVisible()
      const backup = page.getByRole('button', { name: 'Back up now' })
      await expect(backup).toBeVisible()
      await expect(backup).toBeEnabled()
      await runAxe(page)
      const screenshots = process.env.USECLOUD_BACKUP_SCREENSHOTS
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/overview-confirmed-failed-${layout}-${theme}.png`,
          animations: 'disabled',
        })

      // First backup: an explicit unknown instead of an assumed success.
      jobs = []
      await page.reload()
      await expect(page.getByRole('heading', { name: 'Ready for the first backup' })).toBeVisible()
      await expect(page.getByText('No backup yet')).toBeVisible()
      await expect(page.getByText('No backup attempts yet')).toBeVisible()
      await expect(page.locator('time')).toHaveCount(0)
      await expect(backup).toBeVisible()
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/overview-first-backup-${layout}-${theme}.png`,
          animations: 'disabled',
        })

      console.log(layout, theme, 'PASS')
      await page.context().close()
    }
  }
} finally {
  await browser.close()
}
