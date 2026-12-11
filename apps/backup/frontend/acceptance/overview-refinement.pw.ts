import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { parse } from 'yaml'

import { preparePage } from '../../../../core/frontend/tests/helpers'

// Actual Backup entry rendered through Core, all data deliberately synthetic.
const manifest = parse(
  await readFile(new URL('../../manifest/manifest.yaml', import.meta.url), 'utf8'),
)
const plan = {
  id: 'family',
  name: 'Family documents',
  source: 'Documents/Family.pdf',
  sourceKind: 'file',
}
const snapshot = 'fixture-confirmed-copy'
const time = '2026-12-11T09:12:00Z'
const previous = '2026-12-10T09:12:00Z'
const scheduledFailure = 'Scheduled attempt fixture failed.'
const jobs = [
  { kind: 'backup', status: 'succeeded', snapshot, time },
  {
    kind: 'backup',
    status: 'failed',
    scheduled: true,
    time: '2026-12-10T15:00:00Z',
    error: scheduledFailure,
  },
  { kind: 'backup', status: 'succeeded', snapshot: 'fixture-older-copy', time: previous },
]
for (const theme of ['dark', 'light']) {
  test('refined overview and safe navigation in ' + theme, async ({ page }, info) => {
    await preparePage(page, theme)
    const unexpected: string[] = []
    let stale = false
    await page.route('**/api/v1/apps', (route) =>
      route.fulfill({
        json: {
          systemApplications: [],
          applications: [
            {
              manifest,
              status: 'running',
              trust: 'unsigned',
              grants: manifest.permissions,
              installedAt: time,
              updatedAt: time,
              digest: 'fixture',
            },
          ],
        },
      }),
    )
    await page.route('**/app-assets/backup/0.15.0/frontend/**', (route) => {
      const name = new URL(route.request().url()).pathname.split('/').pop()!
      return route.fulfill({ path: new URL('../dist/' + name, import.meta.url).pathname })
    })
    await page.route('**/api/apps/backup/**', (route) => {
      const url = new URL(route.request().url())
      if (route.request().method() !== 'GET' || !url.pathname.endsWith('/state')) {
        unexpected.push(route.request().method() + ' ' + url.pathname)
        return route.abort()
      }
      if (url.searchParams.has('plans'))
        return route.fulfill({ json: { plans: [plan], mediaConfigured: true } })
      if (stale) return route.fulfill({ status: 503, body: 'Unavailable' })
      return route.fulfill({
        json: {
          ...plan,
          destination: 'media',
          jobs,
          schedule: { cadence: 'weekly', next: time },
          latestOperation: { kind: 'backup', status: 'succeeded' },
          trials: [],
        },
      })
    })
    await page.goto('/apps/backup')
    await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible()
    await expect(page.getByLabel('Backup plan')).toHaveValue('family')
    const backup = page.getByRole('button', { name: 'Back up now', exact: true })
    await expect(backup).toBeEnabled()
    await expect(backup).toBeInViewport({ ratio: 1 })
    await expect(page.getByText('Last confirmed backup', { exact: true })).toBeVisible()
    await expect(page.getByText('Tested restore', { exact: true })).toBeVisible()
    await expect(page.getByText('Not verified yet', { exact: true })).toBeVisible()
    await expect(page.locator(`time[datetime="2026-12-11T09:12:00.000Z"]`)).toHaveCount(1)
    const recent = page.getByRole('region', { name: 'Recent activity' })
    await expect(recent.locator(`time[datetime="2026-12-10T09:12:00.000Z"]`)).toBeVisible()
    await expect(page.getByText(scheduledFailure)).toHaveCount(0)
    const violations = (
      await new AxeBuilder({ page })
        .include('usecloud-backup-v0-15-0')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
    ).violations
    expect(violations.filter((v) => ['critical', 'serious'].includes(v.impact ?? ''))).toEqual([])
    expect(
      await page.locator('usecloud-backup-v0-15-0').evaluate((host) => {
        const nav = host.shadowRoot!.querySelector('nav[aria-label="Backup sections"]')!
        return nav.scrollWidth <= nav.clientWidth + 1
      }),
    ).toBe(true)
    await page.evaluate(() => document.fonts.ready)
    const dir = process.env.BACKUP_BROWSER_EVIDENCE
    if (dir) await page.screenshot({ path: join(dir, `${info.project.name}-${theme}-refined.png`) })
    const nav = page.getByRole('navigation', { name: 'Backup sections' })
    await page.getByRole('button', { name: 'Review restore' }).click()
    await expect(nav.getByRole('button', { name: 'Restore', exact: true })).toBeFocused()
    await expect(page.getByRole('heading', { name: 'Restore points' })).toBeVisible()
    await expect(page.getByLabel('Backup date')).toHaveValue(snapshot)
    // Navigate to the existing safe trial control, never invoke recovery.
    await expect(page.getByRole('button', { name: 'Run trial restore' })).toBeVisible()
    await nav.getByRole('button', { name: 'Overview', exact: true }).click()
    await page.getByRole('button', { name: 'View activity' }).click()
    await expect(nav.getByRole('button', { name: 'Activity', exact: true })).toBeFocused()
    await expect(page.getByText(scheduledFailure)).toBeVisible()
    await nav.getByRole('button', { name: 'Overview', exact: true }).click()
    stale = true
    await expect(page.getByText('Last known', { exact: true })).toBeVisible()
    await expect(backup).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Review restore' })).toHaveCount(0)
    expect(unexpected).toEqual([])
  })
}
