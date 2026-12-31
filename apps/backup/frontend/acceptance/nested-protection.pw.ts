import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { prepareBackup } from './nested-fixture'

for (const theme of ['light', 'dark'] as const) {
  test('reviews exact plan history without running a backup in ' + theme, async ({ page }) => {
    await prepareBackup(page, theme)
    const saved = {
      kind: 'backup',
      status: 'succeeded',
      snapshot: 'a'.repeat(64),
      time: '2026-10-12T06:00:00Z',
    }
    const trial = {
      snapshot: saved.snapshot,
      time: '2026-10-12T07:00:00Z',
      status: 'succeeded',
      result: { folder: false, bytes: 12, files: 0, directories: 0 },
    }
    const plans = [
      { id: 'a', name: 'Photos', source: 'photos', protection: {} },
      {
        id: 'b',
        name: 'Records',
        source: 'docs',
        latestBackup: saved,
        latestTrial: { ...trial, snapshot: 'old' },
        schedule: { cadence: 'daily', next: '2026-10-15T06:00:00Z' },
        protection: { skippedAt: '2026-10-14T06:00:00Z', driveFailureAt: '2026-10-13T06:00:00Z' },
      },
      {
        id: 'c',
        name: 'Music',
        source: 'music',
        latestBackup: saved,
        latestTrial: trial,
        protection: { snapshotTrial: trial },
      },
    ]
    let changed = false
    let deny = false
    const unexpected: string[] = []
    await page.route('**/api/apps/**', (r) => {
      const u = new URL(r.request().url())
      if (r.request().method() === 'GET' && u.pathname === '/api/apps/backup/state') {
        if (u.search === '?plans=1' && deny) return r.fulfill({ status: 403, json: {} })
        if (u.search === '?plans=1') return r.fulfill({ json: { plans, mediaConfigured: true } })
        const plan = plans.find((p) => p.id === u.searchParams.get('plan'))
        if (plan)
          return r.fulfill({
            json: {
              source: plan.source,
              jobs: plan.latestBackup
                ? [changed ? { ...saved, snapshot: 'replacement' } : saved]
                : [],
            },
          })
      }
      unexpected.push(r.request().method() + ' ' + u.pathname)
      return r.abort()
    })
    await page.goto('/apps/backup')
    const entry = page.getByRole('button', { name: 'Restore readiness' })
    const region = page.getByRole('region', { name: 'Restore readiness' })
    await entry.press('Enter')
    await expect(region.getByText('2 of 3 plans with a copy')).toBeVisible()
    await expect(region.getByText('Scheduled backup skipped')).toBeVisible()
    await expect(region.getByText('Latest copy not verified')).toBeVisible()
    await region.getByRole('button', { name: 'Needs review (2)' }).press('Enter')
    await expect(region.getByRole('region', { name: 'Music' })).toHaveCount(0)
    const details = region.getByText('Version details')
    await details.press('Enter')
    await expect(region.getByText(saved.snapshot)).toBeVisible()
    expect(
      (await new AxeBuilder({ page }).include('[data-app-window]').analyze()).violations,
    ).toEqual([])
    const review = region.getByRole('button', { name: 'Review version' })
    await review.press('Enter')
    await expect(page.getByLabel('Backup date')).toHaveValue(saved.snapshot)
    await expect(page.getByRole('button', { name: 'Restore', exact: true })).toBeFocused()
    await entry.press('Enter')
    changed = true
    const record = region.getByRole('region', { name: 'Records' })
    await record.getByText('Version details').press('Enter')
    await record.getByRole('button', { name: 'Review version' }).press('Enter')
    await expect(page.getByText(/Version unconfirmed/)).toBeVisible()
    await expect(page.getByLabel('Backup date')).toHaveCount(0)
    await entry.press('Enter')
    await expect(record).toBeVisible()
    deny = true
    await expect(page.getByText('Access to Backup status was denied.')).toBeVisible({
      timeout: 7000,
    })
    await expect(region).toHaveCount(0)
    await expect(page.getByRole('combobox', { name: 'Backup plan' })).toHaveCount(0)
    expect(unexpected).toEqual([])
  })
}
