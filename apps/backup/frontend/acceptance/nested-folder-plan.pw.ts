import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { openSnapshot } from './nested-fixture'

for (const theme of ['light', 'dark'] as const)
  test('explicit folder preview ' + theme, async ({ page }, info) => {
    const { point, calls } = await openSnapshot(page, theme, true, false, 'Receipt.pdf', 'default')
    const press = (label: string) =>
      page.getByRole('button', { name: label, exact: true }).press('Enter')
    const report = {
      plan: 'default',
      source: 'Documents',
      ...point,
      folder: 'Scans',
      target: 'Recovered/Копия',
      complete: true,
      files: 2,
      directories: 1,
      bytes: 300,
    }
    let checks = 0
    let release!: () => void
    const pending = new Promise<void>((done) => {
      release = done
    })
    await page.route('**/api/apps/files/entries?*', (route) => {
      const req = route.request()
      expect(req.method()).toBe('GET')
      const path = new URL(req.url()).searchParams.get('path')
      const entries = path ? [] : [{ name: 'Recovered', path: 'Recovered', kind: 'directory' }]
      return route.fulfill({ json: { entries, limit: 100, total: entries.length, offset: 0 } })
    })
    await page.route('**/api/apps/backup/restore?*folderPlan=*', async (route) => {
      const req = route.request()
      expect(req.method()).toBe('GET')
      const params = new URL(req.url()).searchParams
      expect(params.size).toBe(9)
      expect(Object.fromEntries(params)).toEqual({
        plan: 'default',
        source: 'Documents',
        ...point,
        folder: 'Scans',
        target: report.target,
        folderPlan: '1',
        file: '.',
        pick: '.',
      })
      if (++checks === 3) await pending
      return checks === 2
        ? route.fulfill({ status: 409 })
        : route.fulfill({ json: report, headers: { 'Cache-Control': 'no-store' } })
    })
    const trigger = page.getByRole('button', { name: 'Preview restore' })
    await trigger.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await page.screenshot({ path: info.outputPath('entry.png') })
    await press('Preview restore')
    await press('Browse Shared')
    await press('Recovered')
    await press('Use this folder')
    const field = page.getByLabel('New folder name')
    await field.fill('Копия')
    expect(checks).toBe(0)
    await press('Check folder')
    const success = page.getByText('Name was free at check time')
    await expect(success).toBeVisible()
    await success.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await page.screenshot({ path: info.outputPath('checked.png') })
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
      ).violations,
    ).toEqual([])
    await press('Check folder')
    await expect(page.getByText(/Check blocked/)).toBeVisible()
    await expect(success).toHaveCount(0)
    expect(checks).toBe(2)
    await press('Check folder')
    await expect.poll(() => checks).toBe(3)
    await press('Cancel check')
    release()
    await expect(page.getByText('Check cancelled.')).toBeVisible()
    await expect(success).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Check folder' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Preview restore' })).toBeFocused()
    expect(calls).toEqual([])
  })
