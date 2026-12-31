// Run from the repository root after building @usecloud/backup.
import AxeBuilder from '@axe-core/playwright'
import { chromium, expect } from '@playwright/test'

import { reviewPartial } from './partial-check.mjs'
import { reviewSources } from './plan-sources.mjs'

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
const runningCheck = {
  kind: 'check',
  status: 'running',
  time: '2026-12-08T09:00:00Z',
}
const passedCheck = {
  kind: 'check',
  status: 'succeeded',
  time: '2026-10-20T09:00:00Z',
}
// A trial restore that passed for the confirmed snapshot; trials[0] is the latest.
const passedTrial = {
  result: { folder: true, bytes: 3072, files: 1, directories: 2 },
  snapshot: 'snap-old',
  status: 'succeeded',
  time: '2026-11-02T09:00:00Z',
}

// The synthetic state served by the route handler; each scenario reassigns it.
let jobs = [failedAttempt, confirmed]
let latestOperation = { kind: 'backup', status: 'failed', startedAt: failedAttempt.time }
let trials
// When true the state endpoint answers 503, simulating an unavailable Backup.
let unavailable = false

async function expectStaleOverview(page, heading) {
  const overview = page.getByRole('region', { name: heading, exact: true })
  await expect(overview.getByText('Last known', { exact: true })).toBeVisible()
  await expect(
    overview.getByText(
      'Current availability is unconfirmed. This overview shows the last known state.',
      { exact: true },
    ),
  ).toBeVisible()
  const schedule = page
    .getByRole('region', { name: 'First protection steps', exact: true })
    .getByRole('listitem')
    .filter({ hasText: 'Regular backups (optional)' })
  await expect(schedule.getByText('Last known', { exact: true })).toBeVisible()
}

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
            <head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Backup</title><link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/tokens.css"></head>
            <body style="margin:0;height:100vh;background:var(--uc-surface);color:var(--uc-on-surface);font-family:system-ui">
            <usecloud-backup-v0-16-0></usecloud-backup-v0-16-0>
            <script type="module">
              import '/dist/index.js';
              document.querySelector('usecloud-backup-v0-16-0').host = {version:1,styles:['/dist/style.css'],permissions:[]};
            </script>`,
          })
        }
        if (url.pathname === '/theme.css')
          return route.fulfill({ path: 'packages/theme/styles/theme.css' })
        if (url.pathname === '/tokens.css')
          return route.fulfill({ path: 'packages/theme/styles/tokens.css' })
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
        if (unavailable) {
          return route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: JSON.stringify({ error: 'service unavailable' }),
          })
        }
        return route.fulfill({
          json: {
            name: 'Family photos',
            source,
            sourceKind: 'directory',
            destination: 'media',
            mediaConfigured: true,
            jobs,
            ...(jobs.length > 0 && latestOperation && { latestOperation }),
            ...(trials && { trials }),
          },
        })
      })

      const screenshots = process.env.USECLOUD_BACKUP_SCREENSHOTS
      const sections = page.getByRole('navigation', { name: 'Backup sections' })
      const backup = page.getByRole('button', { name: 'Back up now' })

      // Confirmed backup with a newer failed manual attempt: the date and the attempt stay separate.
      jobs = [failedAttempt, confirmed]
      latestOperation = { kind: 'backup', status: 'failed', startedAt: failedAttempt.time }
      trials = undefined
      await page.goto(fixture)
      await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible()
      await expect(page.getByText('Last confirmed backup')).toBeVisible()
      await expect(page.locator('time[datetime="2026-11-01T09:00:00.000Z"]')).toBeVisible()
      await expect(page.getByText('Last backup attempt')).toBeVisible()
      await expect(page.getByText('Failed', { exact: true })).toBeVisible()
      await expect(page.locator('time[datetime="2026-12-05T09:00:00.000Z"]')).toBeVisible()
      const planDetails = page
        .getByRole('region', { name: 'Backup content' })
        .locator('dl[aria-label="Plan details"]')
      await expect(planDetails.getByText('Backed up from')).toBeVisible()
      await expect(planDetails.getByText(source, { exact: true })).toBeVisible()
      await expect(planDetails.getByText('Backed up to')).toBeVisible()
      await expect(planDetails.getByText('Configured backup drive')).toBeVisible()
      // A confirmed copy is not a tested restore: without a passed trial the
      // overview keeps the restore readiness explicitly unverified.
      await expect(page.getByText('Tested restore', { exact: true })).toBeVisible()
      await expect(page.getByText('Not verified yet')).toBeVisible()
      await expect(page.getByText(/Run a trial restore in the Restore section/)).toBeVisible()
      await expect(page.getByText('check this stored version on this server')).toBeVisible()
      await expect(page.getByText('Trial passed', { exact: true })).toHaveCount(0)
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
      await expect(planDetails.getByText('Source', { exact: true })).toBeVisible()
      await expect(planDetails.getByText('Destination', { exact: true })).toBeVisible()
      await expect(backup).toBeVisible()
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/overview-first-backup-${layout}-${theme}.png`,
          animations: 'disabled',
        })

      // 503 after a cached empty history: the whole summary is marked last known
      // and the empty wording is qualified, then recovery restores it.
      jobs = []
      latestOperation = undefined
      unavailable = false
      await page.reload()
      await expect(page.getByRole('heading', { name: 'Ready for the first backup' })).toBeVisible()
      await expect(page.getByText('No backup yet', { exact: true })).toBeVisible()
      unavailable = true
      await expect(page.getByText('Backup is unavailable')).toBeVisible()
      await expectStaleOverview(page, 'First backup unconfirmed')
      await expect(page.getByText('No backup yet (last known)')).toBeVisible()
      await expect(page.getByText('No backup attempts yet (last known)')).toBeVisible()
      await expect(page.getByText('Never checked (last known)')).toBeVisible()
      await expect(page.getByRole('heading', { name: 'First backup unconfirmed' })).toBeVisible()
      await expect(page.getByRole('heading', { name: 'Ready for the first backup' })).toHaveCount(0)
      await expect(page.getByText('No restore point has been confirmed yet.')).toBeVisible()
      await expect(backup).toBeDisabled()
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/overview-unavailable-empty-${layout}-${theme}.png`,
          animations: 'disabled',
        })
      unavailable = false
      await expect(page.getByText('No backup yet', { exact: true })).toBeVisible()
      await expect(page.getByText('No backup attempts yet', { exact: true })).toBeVisible()
      await expect(page.getByText('Last known', { exact: true })).toHaveCount(0)
      await expect(page.getByText('Backup is unavailable')).toHaveCount(0)
      await expect(page.getByRole('heading', { name: 'Ready for the first backup' })).toBeVisible()
      await expect(backup).toBeEnabled()

      // 503 after cached running values: a saved running backup and check are
      // last-reported, never current, while the read fails; recovery restores.
      jobs = [runningAttempt, runningCheck, confirmed]
      latestOperation = { kind: 'backup', status: 'running', startedAt: runningAttempt.time }
      unavailable = false
      await page.reload()
      await expect(page.getByText('In progress')).toBeVisible()
      unavailable = true
      await expect(page.getByText('Last reported: running').first()).toBeVisible()
      await expect(page.getByText('In progress')).toHaveCount(0)
      await expect(page.getByText('Last known backup attempt')).toBeVisible()
      await expectStaleOverview(page, 'Restore point available')
      // The tested-restore hint waits for the connection instead of offering a
      // trial restore while the read fails.
      await expect(page.getByText('Wait for the connection to be restored')).toBeVisible()
      await expect(page.getByText(/Run a trial restore in the Restore section/)).toHaveCount(0)
      await expect(backup).toBeDisabled()
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/overview-unavailable-running-${layout}-${theme}.png`,
          animations: 'disabled',
        })
      unavailable = false
      await expect(page.getByText('In progress')).toBeVisible()
      await expect(page.getByText('Last known', { exact: true })).toHaveCount(0)
      // Recovery confirms the running operation, so the primary action stays blocked.
      await expect(backup).toBeDisabled()

      // 503 after cached terminal values: the confirmed date, failed attempt and
      // integrity outcome stay visible but are qualified as last known.
      jobs = [failedAttempt, confirmed, passedCheck]
      latestOperation = { kind: 'backup', status: 'failed', startedAt: failedAttempt.time }
      unavailable = false
      await page.reload()
      await expect(page.getByText('Passed')).toBeVisible()
      unavailable = true
      await expect(page.getByText('Passed (last known)')).toBeVisible()
      await expect(page.getByText('Last known backup attempt')).toBeVisible()
      await expect(page.getByText('Failed', { exact: true })).toBeVisible()
      await expectStaleOverview(page, 'Restore point available')
      await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible()
      // The tested-restore hint waits for the connection instead of offering a
      // trial restore while the read fails.
      await expect(page.getByText('Wait for the connection to be restored')).toBeVisible()
      await expect(page.getByText(/Run a trial restore in the Restore section/)).toHaveCount(0)
      await expect(backup).toBeDisabled()
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/overview-unavailable-terminal-${layout}-${theme}.png`,
          animations: 'disabled',
        })
      unavailable = false
      await expect(page.getByText('Passed')).toBeVisible()
      await expect(page.getByText('(last known)')).toHaveCount(0)
      await expect(page.getByText('Last backup attempt')).toBeVisible()
      await expect(backup).toBeEnabled()

      // A passed trial cached for the latest snapshot: under 503 it stays visible
      // but qualified as last known; recovery restores the current wording.
      jobs = [confirmed]
      latestOperation = { kind: 'backup', status: 'succeeded', startedAt: confirmed.time }
      trials = [passedTrial]
      unavailable = false
      await page.reload()
      await expect(page.getByText('Trial passed', { exact: true })).toBeVisible()
      await expect(page.getByText('Last known', { exact: true })).toHaveCount(0)
      unavailable = true
      await expect(page.getByText('Trial passed (last known)')).toBeVisible()
      await expectStaleOverview(page, 'Restore point available')
      await expect(backup).toBeDisabled()
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/overview-unavailable-verified-${layout}-${theme}.png`,
          animations: 'disabled',
        })
      unavailable = false
      await expect(page.getByText('Trial passed', { exact: true })).toBeVisible()
      await expect(page.getByText('(last known)')).toHaveCount(0)
      await expect(page.getByText('Last known', { exact: true })).toHaveCount(0)
      await expect(backup).toBeEnabled()

      // A trial restore still running for the latest snapshot is not a passed
      // restore; the overview keeps it explicitly unverified and asks the user to
      // wait for the running trial instead of offering a new trial restore.
      jobs = [confirmed]
      latestOperation = { kind: 'backup', status: 'succeeded', startedAt: confirmed.time }
      trials = [{ snapshot: 'snap-old', status: 'running', time: '2026-11-02T09:00:00Z' }]
      unavailable = false
      await page.reload()
      await expect(page.getByText('Tested restore', { exact: true })).toBeVisible()
      await expect(page.getByText('Not verified yet')).toBeVisible()
      await expect(page.getByText('Trial passed', { exact: true })).toHaveCount(0)
      await expect(page.getByText('A trial restore is in progress')).toBeVisible()
      await expect(page.getByText('Wait for it to finish')).toBeVisible()
      await expect(page.getByText(/Run a trial restore in the Restore section/)).toHaveCount(0)
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/overview-restore-running-${layout}-${theme}.png`,
          animations: 'disabled',
        })

      // A confirmed backup whose latest snapshot has a passed trial restore is
      // shown as a passed trial, visually distinct from the confirmed copy, with
      // the boundary that it is a read-check on this server, not a full restore.
      jobs = [confirmed]
      latestOperation = { kind: 'backup', status: 'succeeded', startedAt: confirmed.time }
      trials = [passedTrial]
      unavailable = false
      await page.reload()
      await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible()
      await expect(page.getByText('Tested restore', { exact: true })).toBeVisible()
      await expect(page.getByText('Trial passed', { exact: true })).toBeVisible()
      await expect(page.getByText(/^Started/)).toBeVisible()
      await expect(page.locator('time[datetime="2026-11-02T09:00:00.000Z"]')).toBeVisible()
      await expect(
        page.getByText('could be read on this server at the time of the test'),
      ).toBeVisible()
      await expect(page.getByText('not a guarantee of a full or future restore')).toBeVisible()
      await expect(page.getByText('Not verified yet')).toHaveCount(0)
      await expect(page.getByText(/Run a trial restore in the Restore section/)).toHaveCount(0)
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/overview-restore-verified-${layout}-${theme}.png`,
          animations: 'disabled',
        })

      jobs = [{ ...confirmed, kind: 'check-subset', part: 3 }, confirmed]
      latestOperation = undefined
      trials = undefined
      await reviewPartial(page, fixture, layout === 'compact' ? 404 : 409)
      await reviewSources(page, runAxe, screenshots, layout, theme)
      console.log(layout, theme, 'PASS')
      await page.context().close()
    }
  }
} finally {
  await browser.close()
}
