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
      await page.route(fixture + '/**', async (route) => {
        const url = new URL(route.request().url())
        if (url.pathname === '/') {
          return route.fulfill({
            contentType: 'text/html',
            body: `<!doctype html>
            <html lang="en" data-theme="${theme}"><meta name="viewport" content="width=device-width, initial-scale=1">
            <link rel="stylesheet" href="/theme.css">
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
            json: { plans: [{ id: 'a', name: 'Fixture', source: 'folder' }] },
          })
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
            jobs: status === 'running' ? [live, snapshot] : [snapshot],
            ...(status === 'running' && {
              copyProgress: { phase: 'sending', bytes: 50, total: 100 },
            }),
            ...(!legacy && { latestOperation: { kind: 'backup', status } }),
          },
        })
      })
      const cancel = page.getByRole('button', { name: 'Cancel', exact: true })
      const progress = page.getByRole('progressbar')
      const actions = [
        page.getByRole('region', { name: 'Snapshot contents' }),
        page.getByRole('link', { name: 'Download example.txt' }),
        page.getByRole('button', { name: 'Run trial restore' }),
        page.getByRole('link', { name: 'Download folder archive' }),
      ]
      const expectClosed = async () => {
        for (const action of actions) await expect(action).toHaveCount(0)
      }
      const expectOpen = async () => {
        for (const action of actions) await expect(action).toBeVisible()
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
      console.log(layout, theme, 'PASS')
      await page.context().close()
    }
  }
} finally {
  await browser.close()
}
