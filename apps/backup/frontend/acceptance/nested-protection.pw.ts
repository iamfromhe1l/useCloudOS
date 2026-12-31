import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { prepareBackup } from './nested-fixture'
import { checkReadinessFocus } from './protection-focus'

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

for (const status of [401, 403]) {
  for (const opened of [false, true]) {
    test(`clears version and stops polling on ${status} (opened: ${opened})`, async ({ page }) => {
      await prepareBackup(page, status === 401 ? 'light' : 'dark')
      const snapshot = 'b'.repeat(64)
      const latestBackup = {
        kind: 'backup',
        status: 'succeeded',
        snapshot,
        time: '2026-10-12T06:00:00Z',
      }
      const plans = [
        { id: 'a', name: 'Private archive', source: 'private', latestBackup, protection: {} },
      ]
      let selected = false
      let denied = false
      let retry = false
      const later: string[] = []
      await page.clock.install()
      await page.route('**/api/apps/**', (r) => {
        const u = new URL(r.request().url())
        if (denied && !retry) later.push(u.search)
        if (r.request().method() !== 'GET' || u.pathname !== '/api/apps/backup/state')
          return r.abort()
        if (u.search === '?plans=1') return r.fulfill({ json: { plans, mediaConfigured: true } })
        if (selected && !retry) {
          denied = true
          return r.fulfill({ status, json: {} })
        }
        return r.fulfill({ json: { source: 'private', jobs: [latestBackup] } })
      })
      await page.goto('/apps/backup')
      const entry = page.getByRole('button', { name: 'Restore readiness' })
      await entry.press('Enter')
      await page.getByText('Version details').press('Enter')
      const date = page.getByLabel('Backup date')
      selected = !opened
      await page.getByRole('button', { name: 'Review version' }).press('Enter')
      if (opened) {
        await expect(date).toHaveValue(snapshot)
        selected = true
      }
      await expect(page.getByText('Access to Backup status was denied.')).toBeVisible()
      const button = page.getByRole('button', { name: 'Retry', exact: true })
      await expect(button).toBeFocused()
      await expect(page.getByText('Private archive', { exact: false })).toHaveCount(0)
      await expect(date).toHaveCount(0)
      await expect(entry).toHaveCount(0)
      await page.clock.fastForward(5000)
      expect(later).toEqual([])
      retry = true
      await button.press('Enter')
      await expect(entry).toBeVisible()
      await expect(date).toHaveCount(0)
    })
  }
}

for (const theme of ['light', 'dark'] as const)
  for (const narrow of [false, true])
    test(
      'readiness focus on transient errors ' + theme + ' narrow=' + narrow,
      async ({ baseURL }, info) => {
        await checkReadinessFocus(baseURL, info, theme, narrow)
      },
    )
