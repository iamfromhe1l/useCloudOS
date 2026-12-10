// Run from the repository root after building @usecloud/backup.
import AxeBuilder from '@axe-core/playwright'
import { chromium, expect } from '@playwright/test'

const app = 'apps/backup/frontend'
const fixture = 'http://backup.test'
const browser = await chromium.launch({
  executablePath: process.env.USECLOUD_CHROMIUM,
})

// Sources are paths relative to shared storage, matching the Backup plan contract.
const source = 'photos'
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
const scheduledFailure = {
  kind: 'backup',
  status: 'failed',
  scheduled: true,
  time: '2026-12-06T09:00:00Z',
  error: 'Scheduled backup failed. Check the source and destination, then retry manually.',
}
const runningAttempt = {
  kind: 'backup',
  status: 'running',
  time: '2026-12-07T09:00:00Z',
}

// The synthetic state served by the route handler; each scenario reassigns it.
let jobs = [failedAttempt, confirmed]
let latestOperation = { kind: 'backup', status: 'failed', startedAt: failedAttempt.time }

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
              plans: [{ id: 'a', name: 'Family photos', source }],
              mediaConfigured: true,
            },
          })
        }
        if (url.pathname !== '/api/apps/backup/state') return route.abort()
        return route.fulfill({
          json: {
            name: 'Family photos',
            source,
            sourceKind: 'directory',
            destination: 'media',
            mediaConfigured: true,
            jobs,
            ...(jobs.length > 0 && latestOperation && { latestOperation }),
          },
        })
      })

      const screenshots = process.env.USECLOUD_BACKUP_SCREENSHOTS
      const sections = page.getByRole('navigation', { name: 'Backup sections' })
      const backup = page.getByRole('button', { name: 'Back up now' })

      // Confirmed backup with a newer failed manual attempt: the date and the attempt stay separate.
      jobs = [failedAttempt, confirmed]
      latestOperation = { kind: 'backup', status: 'failed', startedAt: failedAttempt.time }
      await page.goto(fixture)
      await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible()
      await expect(page.getByText('Last confirmed backup')).toBeVisible()
      await expect(page.locator('time[datetime="2026-11-01T09:00:00.000Z"]')).toBeVisible()
      await expect(page.getByText('Last backup attempt')).toBeVisible()
      await expect(page.getByText('Failed', { exact: true })).toBeVisible()
      await expect(page.locator('time[datetime="2026-12-05T09:00:00.000Z"]')).toBeVisible()
      await expect(page.getByText('Backed up from')).toBeVisible()
      await expect(page.getByText(source, { exact: true })).toBeVisible()
      await expect(page.getByText('Backed up to')).toBeVisible()
      await expect(page.getByText('Configured backup drive')).toBeVisible()
      await expect(backup).toBeVisible()
      await expect(backup).toBeEnabled()
      // Keyboard reachability of the primary action.
      await backup.focus()
      await expect(backup).toBeFocused()
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/overview-confirmed-failed-${layout}-${theme}.png`,
          animations: 'disabled',
        })

      // A saved running job whose execution is no longer active is last-reported, not in progress.
      jobs = [runningAttempt, confirmed]
      latestOperation = { kind: 'backup', status: 'unknown', startedAt: runningAttempt.time }
      await page.reload()
      await expect(page.getByText('Last reported: running')).toBeVisible()
      await expect(page.getByText('In progress')).toHaveCount(0)
      await expect(backup).toBeDisabled()
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/overview-unconfirmed-running-${layout}-${theme}.png`,
          animations: 'disabled',
        })

      // A scheduled failure is delivered only in Activity, including after reopening.
      jobs = [scheduledFailure, confirmed]
      latestOperation = { kind: 'backup', status: 'failed', startedAt: scheduledFailure.time }
      await page.reload()
      await expect(page.getByText('Last backup attempt')).toBeVisible()
      await expect(page.getByText('Failed', { exact: true })).toHaveCount(0)
      await expect(page.getByText(scheduledFailure.error)).toHaveCount(0)
      await expect(page.locator('time[datetime="2026-12-06T09:00:00.000Z"]')).toBeVisible()
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/overview-scheduled-failed-${layout}-${theme}.png`,
          animations: 'disabled',
        })
      await sections.getByRole('button', { name: 'Activity', exact: true }).click()
      await expect(page.getByText(scheduledFailure.error, { exact: true })).toBeVisible()

      // First backup: an explicit unknown instead of an assumed success.
      jobs = []
      latestOperation = undefined
      await page.reload()
      await expect(page.getByRole('heading', { name: 'Ready for the first backup' })).toBeVisible()
      await expect(page.getByText('No backup yet')).toBeVisible()
      await expect(page.getByText('No backup attempts yet')).toBeVisible()
      await expect(page.locator('time')).toHaveCount(0)
      await expect(page.getByText('Source')).toBeVisible()
      await expect(page.getByText('Destination')).toBeVisible()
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
