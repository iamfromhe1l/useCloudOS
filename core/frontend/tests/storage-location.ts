import { expect, type Locator, type Page, test } from '@playwright/test'

import { device, open, reading, unbroken } from './storage-backing'
import { zoom } from './storage-health'

export function registerLocationTest(
  theme: 'light' | 'dark',
  accessible: (page: Page) => Promise<void>,
  capture: (page: Page, state: string, project: string, theme: string) => Promise<void>,
) {
  test(
    'Storage location selects one disk and uses the returned paths ' + theme,
    async ({ page }, info) => {
      const { panel, button, calls, respond } = await open(page, theme)
      const drive = page.getByRole('region', { name: 'Drive health' })
      const select = drive.getByRole('combobox', { name: 'Disk', exact: true })
      const requests: string[] = []
      page.on('request', (r) => {
        const url = new URL(r.url())
        if (url.pathname.startsWith('/api/v1/storage/devices')) {
          requests.push(r.method() + ' ' + url.pathname + url.search)
          expect(r.postData()).toBeNull()
        }
      })
      const shot = async (target: Locator, state: string) => {
        await target.evaluate((e) => e.scrollIntoView({ block: 'center' }))
        await capture(page, 'location-' + state, info.project.name, theme)
      }
      await panel.locator('summary').press('Enter')
      const group = panel.getByRole('group', { name: 'Select for drive health' })
      await expect(group.getByRole('button')).toHaveCount(2)
      await page.keyboard.press('Tab')
      await expect(button('System and Data · sda')).toBeFocused()
      await shot(panel, 'choices')
      await page.keyboard.press('Enter')
      await expect(select).toBeFocused()
      await expect(select).toBeInViewport()
      await expect(select).toHaveValue('sda')
      await expect(drive.getByText('Selected · System and Data')).toBeVisible()
      await select.press('Tab')
      await expect(button('Check health')).toBeFocused()
      expect(calls).toEqual(['GET /api/v1/storage/devices'])
      expect(requests).toEqual([])
      const observed_at = '2026-12-29T09:30:00Z'
      const changed = {
        ...reading,
        backing: { ...reading.backing, md0: ['sdb'] },
        devices: reading.devices.map((d) =>
          d.name === 'sda'
            ? {
                ...d,
                model: 'New SSD',
                health: {
                  status: 'passed',
                  current_verdict: 'passed',
                  history_warning: true,
                  observed_at,
                },
              }
            : d,
        ),
      }
      respond(changed)
      await page.keyboard.press('Enter')
      await expect(drive.getByText('Previous warning')).toBeVisible()
      await expect(drive.getByText('New SSD · sda')).toBeVisible()
      await expect(drive.getByText('In this reading · System', { exact: true })).toBeVisible()
      await expect(group.getByText('System and Data · sda')).toHaveCount(0)
      await expect(button('Check again')).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(drive.locator('summary')).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(drive.getByText('sda1 → sda')).toBeVisible()
      await expect(drive).not.toContainText('dm-0')
      await shot(drive, 'replaced')
      await accessible(page)
      expect(requests).toEqual(['GET /api/v1/storage/devices/health?device=sda'])
      await button('Data · sdb').press('Enter')
      await expect(drive).not.toContainText('Previous warning')
      await expect(select).toHaveValue('sdb')
      respond({
        ...changed,
        devices: reading.devices.map((d) =>
          d.name === 'sdb' ? { ...d, health: { status: 'standby', observed_at } } : d,
        ),
      })
      await button('Check health').press('Enter')
      await expect(drive.getByText(/Standby/)).toBeVisible()
      await drive.locator('summary').press('Enter')
      await expect(drive.getByText('dm-0 → md0 → sdb')).toBeVisible()
      await shot(drive, 'standby')
      expect(requests).toEqual([
        'GET /api/v1/storage/devices/health?device=sda',
        'GET /api/v1/storage/devices/health?device=sdb',
      ])
      respond({}, 403)
      await button('Check again').press('Enter')
      await expect(button('Retry devices')).toBeFocused()
      await expect(drive).toHaveCount(0)
      await expect(panel).toHaveCount(0)
      expect(calls).toHaveLength(4)
    },
  )
  test('Storage location change cancels the old check ' + theme, async ({ page }) => {
    const { panel, button, respond, calls, release } = await open(page, theme)
    const drive = page.getByRole('region', { name: 'Drive health' })
    await panel.locator('summary').press('Enter')
    await button('System and Data · sda').press('Enter')
    respond({}, 0)
    const cancelled = page.waitForEvent('requestfailed', (r) =>
      r.url().endsWith('/health?device=sda'),
    )
    await button('Check health').press('Enter')
    await expect.poll(() => calls.length).toBe(2)
    await button('Data · sdb').press('Enter')
    await cancelled
    respond({
      ...reading,
      devices: reading.devices.map((d) =>
        d.name === 'sda' ? { ...d, model: 'Late disk', health: { status: 'unknown' } } : d,
      ),
    })
    release()
    await expect(drive.getByText('Selected · Data')).toBeVisible()
    await expect(drive.getByRole('combobox')).toHaveValue('sdb')
    expect(calls).toHaveLength(2)
    respond({
      ...reading,
      backing: undefined,
      devices: reading.devices.map((d) =>
        d.name === 'sdb' ? { ...d, health: { status: 'unknown' } } : d,
      ),
    })
    await button('Check health').press('Enter')
    await expect(drive.getByText('Location unknown')).toBeVisible()
    await expect(drive.locator('details')).toHaveCount(0)
    await expect(panel.getByText('Backing disks unknown')).toBeVisible()
    await expect(page.getByText(/Late disk/)).toHaveCount(0)
    expect(calls).toHaveLength(3)
  })
  for (const [mode, runner] of [
    ['root', test],
    ['zoom', zoom],
  ] as const) {
    runner('Storage location narrow ' + mode + ' ' + theme, async ({ page }, info) => {
      const width = info.project.name === 'compact' ? 320 : 390
      await page.setViewportSize({ width, height: 844 })
      const incomplete = {
        ...reading,
        devices: [...reading.devices, device('loop0', 'virtual')],
        backing: { ...reading.backing, md0: ['sda2', 'loop0', 'sdb'], loop0: [] },
      }
      const { panel, button, respond, calls } = await open(page, theme, incomplete)
      if (mode === 'root')
        await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
      expect(await page.evaluate(() => innerWidth)).toBe(mode === 'root' ? width : width / 2)
      await panel.locator('summary').press('Enter')
      await expect(panel.getByText('Unknown beyond loop0')).toBeVisible()
      await expect(panel.getByRole('button')).toHaveCount(2)
      const choice = button('Data · sdb')
      await panel.locator('summary').press('Tab')
      await expect(button('System and Data · sda')).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(choice).toBeFocused()
      await choice.evaluate((e) => e.scrollIntoView({ block: 'center' }))
      await unbroken(panel.locator('fieldset'))
      expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
      await capture(page, 'location-' + mode + '-picker', info.project.name, theme)
      await page.keyboard.press('Enter')
      const drive = page.getByRole('region', { name: 'Drive health' })
      const select = drive.getByRole('combobox', { name: 'Disk' })
      await expect(select).toBeFocused()
      await expect(select).toBeInViewport()
      await expect(select).toHaveValue('sdb')
      await expect(drive.getByText('Selected · Data · Incomplete paths')).toBeVisible()
      await page.keyboard.press('Tab')
      await expect(button('Check health')).toBeFocused()
      expect(calls).toEqual(['GET /api/v1/storage/devices'])
      respond({
        ...incomplete,
        devices: incomplete.devices.map((d) =>
          d.name === 'sdb'
            ? {
                ...d,
                health: {
                  status: 'failed',
                  current_verdict: 'failed',
                  observed_at: '2026-12-29T09:30:00Z',
                },
              }
            : d,
        ),
      })
      await page.keyboard.press('Enter')
      await expect(drive.getByText('Current check failed')).toBeVisible()
      await expect(drive.getByText('In this reading · Data · Incomplete paths')).toBeVisible()
      await drive.locator('summary').press('Enter')
      await expect(drive.getByText('dm-0 → md0 → sdb')).toBeVisible()
      await expect(drive.locator('summary')).toBeFocused()
      await drive.locator('summary').evaluate((e) => e.scrollIntoView({ block: 'center' }))
      await accessible(page)
      for (const forcedColors of ['none', 'active'] as const) {
        await page.emulateMedia({ forcedColors })
        expect(await drive.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
        await unbroken(drive.locator('details'))
        await unbroken(drive.getByText('In this reading · Data · Incomplete paths'))
        await capture(page, 'location-' + mode + '-' + forcedColors, info.project.name, theme)
      }
      expect(calls).toEqual(['GET /api/v1/storage/devices', 'GET /api/v1/storage/devices/health'])
    })
  }
}
