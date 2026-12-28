// Run from the repository root after building @usecloud/backup.
import { chromium, expect } from '@playwright/test'

const app = 'apps/backup/frontend'
const fixture = 'http://backup.test'
const browser = await chromium.launch({
  executablePath: process.env.USECLOUD_CHROMIUM,
})
const snapshot = {
  kind: 'backup',
  status: 'succeeded',
  time: '2026-01-01T12:00:00Z',
  snapshot: 'fixture',
}
const live = {
  kind: 'backup',
  status: 'running',
  time: '2026-01-02T12:00:00Z',
}

try {
  for (const [layout, width, height] of [
    ['desktop', 1440, 900],
    ['compact', 390, 844],
  ]) {
    for (const theme of ['light', 'dark']) {
      const page = await browser.newPage({
        viewport: { width, height },
        colorScheme: theme,
      })
      let status = 'running'
      let legacy = false
      let trialBytes = 4
      let failure = null
      const trialStarted = Promise.withResolvers()
      const releaseTrial = Promise.withResolvers()
      const isTrial = (request) =>
        request.method() === 'POST' && new URL(request.url()).searchParams.has('trial')
      await page.route(fixture + '/**', async (route) => {
        const url = new URL(route.request().url())
        if (url.pathname === '/') {
          return route.fulfill({
            contentType: 'text/html',
            body: `<!doctype html>
            <html lang="en" data-theme="${theme}"><meta name="viewport" content="width=device-width, initial-scale=1">
            <link rel="stylesheet" href="/theme.css">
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
        if (url.pathname.startsWith('/dist/')) return route.fulfill({ path: app + url.pathname })
        if (url.searchParams.has('plans')) {
          return route.fulfill({
            json: { plans: [{ id: 'a', name: 'Fixture', source: 'folder' }] },
          })
        }
        if (isTrial(route.request())) {
          trialStarted.resolve()
          await releaseTrial.promise
          trialBytes = 8
          return route.fulfill({ status: 204 })
        }
        if (url.pathname.endsWith('/restore') && url.searchParams.has('browse')) {
          return route.fulfill({
            json: {
              entries: [{ name: 'example.txt', directory: false, size: 4 }],
            },
          })
        }
        if (url.pathname !== '/api/apps/backup/state') return route.abort()
        if (status === 'unavailable') return route.fulfill({ status: 503, json: {} })
        return route.fulfill({
          json: {
            source: 'folder',
            sourceKind: 'directory',
            jobs: failure
              ? [failure, snapshot]
              : status === 'running'
                ? [live, snapshot]
                : [snapshot],
            trials: [
              {
                snapshot: snapshot.snapshot,
                status: 'succeeded',
                time: live.time,
                result: { bytes: trialBytes, folder: true, files: 1, directories: 0 },
              },
            ],
            ...(status === 'running' && {
              copyProgress: { phase: 'sending', bytes: 50, total: 100 },
            }),
            ...(!legacy && { latestOperation: { kind: 'backup', status } }),
          },
        })
      })
      const cancel = page.getByRole('button', { name: 'Cancel', exact: true })
      const progress = page.getByRole('progressbar')
      const trial = page.getByRole('button', { name: 'Run trial restore' })
      const actions = [
        page.getByRole('region', { name: 'Snapshot contents' }),
        page.getByRole('link', { name: 'Download example.txt' }),
        page.getByRole('link', { name: 'Download folder archive' }),
      ]
      const expectClosed = async () => {
        for (const action of actions) await expect(action).toHaveCount(0)
        await expect(trial).toBeDisabled()
      }
      const expectOpen = async () => {
        for (const action of actions) await expect(action).toBeVisible()
        await expect(trial).toBeEnabled()
      }
      await page.goto(fixture)
      await page.getByRole('button', { name: 'Restore', exact: true }).click()
      const select = page.getByLabel('Backup date')
      await select.selectOption('fixture')
      await expect(cancel).toBeVisible()
      await expect(progress).toBeVisible()
      await expectClosed()
      status = 'unavailable'
      await expect(
        page.getByText('Wait for Backup to confirm the repository is available.'),
      ).toBeVisible()
      await expect(cancel).toHaveCount(0)
      await expect(progress).toHaveCount(0)
      await expect(select).toHaveValue('fixture')
      await expectClosed()
      const screenshots = process.env.USECLOUD_BACKUP_SCREENSHOTS
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/restore-503-${layout}-${theme}.png`,
        })
      status = 'running'
      await expect(cancel).toBeVisible()
      await expect(progress).toBeVisible()
      await expectClosed()
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/restore-running-${layout}-${theme}.png`,
        })
      status = 'succeeded'
      await expectOpen()
      legacy = true
      status = 'running'
      await expect(cancel).toBeVisible()
      await expectClosed()
      status = 'succeeded'
      await expectOpen()
      const pendingTrial = page.getByText('Checking the stored folder archive…')
      const unavailable = page.getByText('Wait for Backup to confirm the repository is available.')
      const trialFinished = page.waitForEvent('requestfinished', { predicate: isTrial })
      await expect(page.getByText(/^Trial restore passed. Read 4 bytes/)).toBeVisible()
      await trial.click()
      await trialStarted.promise
      await expect(pendingTrial).toBeVisible()
      status = 'unavailable'
      await expect(unavailable).toBeVisible()
      await expectClosed()
      await expect(pendingTrial).toBeVisible()
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/restore-trial-503-${layout}-${theme}.png`,
        })
      releaseTrial.resolve()
      const finished = await trialFinished
      expect((await finished.response())?.status()).toBe(204)
      await expect(pendingTrial).toHaveCount(0)
      await expect(unavailable).toBeVisible()
      // A 204 has no result. During the outage only the previous dated trial is known.
      await expect(page.getByText(/Current trial status is unknown/)).toContainText(
        'Last known trial for this version: Passed',
      )
      await expect(page.getByText(/This trial result could not be confirmed/)).toBeVisible()
      await expect(page.getByText(/^Trial restore passed/)).toHaveCount(0)
      await expect(
        page.getByRole('button', { name: 'Go to recovery kit for this snapshot' }),
      ).toHaveCount(0)
      await expectClosed()
      status = 'succeeded'
      await expectOpen()
      await expect(page.getByText(/Saved trial for this version: Passed/)).toBeVisible()
      await expect(page.getByText(/^Trial restore passed/)).toHaveCount(0)
      // A fresh visit reads the persisted result independently of the empty response.
      await page.reload()
      await page.getByRole('button', { name: 'Restore', exact: true }).click()
      await select.selectOption('fixture')
      await expectOpen()
      await expect(page.getByText(/^Trial restore passed. Read 8 bytes/)).toBeVisible()

      // The persisted fixture is still present after reopening the app.
      status = 'failed'
      legacy = false
      failure = { ...live, status, scheduled: true, error: 'scheduled failure fixture' }
      await page.reload()
      const sections = page.getByRole('navigation', { name: 'Backup sections' })
      for (const section of ['Overview', 'Restore', 'Settings']) {
        await sections.getByRole('button', { name: section, exact: true }).click()
        await expect(page.getByText(failure.error, { exact: true })).toHaveCount(0)
      }
      await sections.getByRole('button', { name: 'Activity', exact: true }).click()
      const scheduledDetail = page.getByText(failure.error, { exact: true })
      await expect(scheduledDetail).toBeVisible()
      if (screenshots) {
        await page.screenshot({
          path: `${screenshots}/activity-scheduled-failed-${layout}-${theme}.png`,
        })
      }

      // Preserve the existing banner for a manual failure.
      failure = { ...live, status, scheduled: false, error: 'manual failure fixture' }
      await sections.getByRole('button', { name: 'Overview', exact: true }).click()
      await expect(page.getByRole('alert').filter({ hasText: failure.error })).toBeVisible()
      console.log(layout, theme, 'PASS')
      await page.context().close()
    }
  }
} finally {
  await browser.close()
}
