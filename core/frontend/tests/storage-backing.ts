import { expect, type Locator, type Page, test } from '@playwright/test'

import { preparePage } from './helpers'
import { zoom } from './storage-health'
import { serveStorageBuild } from './storage-production'

export const device = (name: string, kind = 'disk') => ({ name, kind, mount: 'not-observed' })
export const reading = {
  partial: false,
  truncated: false,
  root_mount_relation: 'different',
  devices: [
    device('sda'),
    device('sdb'),
    { ...device('sda1', 'partition'), parent: 'sda', mount: 'read-only', system_mount: true },
    { ...device('sda2', 'partition'), parent: 'sda' },
    device('md0', 'virtual'),
    { ...device('dm-0', 'virtual'), mount: 'read-write', data_mount: true },
  ],
  backing: { sda: [], sdb: [], md0: ['sdb', 'sda2'], 'dm-0': ['md0'] },
}
export async function open(page: Page, theme: 'light' | 'dark', initial: object = reading) {
  await preparePage(page, theme)
  await serveStorageBuild(page)
  const calls: string[] = []
  let next: object = initial
  let code = 200
  let release!: () => void
  const held = new Promise<void>((done) => {
    release = done
  })
  await page.route('**/api/v1/storage/devices**', async (route) => {
    const req = route.request()
    calls.push(req.method() + ' ' + new URL(req.url()).pathname)
    if (code === 0) await held
    return route.fulfill({ status: code || 503, json: next })
  })
  await page.goto('/')
  await page
    .getByRole('navigation', { name: 'Desktop applications' })
    .getByRole('link', { name: 'Settings' })
    .click()
  await page.getByRole('tab', { name: 'Storage', exact: true }).press('Enter')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await expect(button('View devices')).toBeVisible()
  expect(calls).toEqual([])
  await button('View devices').press('Enter')
  const panel = page.getByRole('region', { name: 'Storage placement' })
  await expect(panel).toContainText('Virtual mapping')
  return {
    panel,
    button,
    calls,
    release,
    respond: (data: object, status = 200) => {
      next = data
      code = status
    },
  }
}
export function registerBackingTest(
  theme: 'light' | 'dark',
  accessible: (page: Page) => Promise<void>,
  capture: (page: Page, state: string, project: string, theme: string) => Promise<void>,
) {
  test('Storage backing diamond ' + theme, async ({ page }, info) => {
    const { panel, calls } = await open(page, theme, {
      ...reading,
      devices: [...reading.devices, { ...device('sda3', 'partition'), parent: 'sda' }],
      backing: { ...reading.backing, md0: ['sda2', 'sda3'] },
    })
    const control = panel.locator('summary')
    await control.press('Enter')
    await expect(control).toBeFocused()
    await expect(panel.getByText('dm-0 → md0 → sda2 → sda', { exact: true })).toBeVisible()
    await expect(panel).toContainText('Shared disk · sda')
    await panel.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await capture(page, 'paths-diamond', info.project.name, theme)
    await expect(
      panel.getByRole('heading', { name: 'Data · Example path', exact: true }),
    ).toBeVisible()
    await expect(
      panel.getByRole('heading', { name: 'System · Example path', exact: true }),
    ).toBeVisible()
    await accessible(page)
    expect(calls).toEqual(['GET /api/v1/storage/devices'])
  })
  test('Storage backing paths ' + theme, async ({ page }, info) => {
    const { panel, button, respond, release, calls } = await open(page, theme)
    const control = panel.locator('summary')
    const shot = async (state: string) => {
      await panel.evaluate((e) => e.scrollIntoView({ block: 'center' }))
      expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
      await capture(page, 'paths-' + state, info.project.name, theme)
    }
    await expect(control).toContainText('Shared disk · sda')
    await shot('shared')
    await button('Refresh devices').focus()
    await page.keyboard.press('Tab')
    await expect(control).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(panel.getByText('dm-0 → md0 → sda2 → sda')).toBeVisible()
    await expect(panel).toContainText('Observed disks · sda, sdb')
    await expect(panel).toContainText('Separate hardware and backup protection are unconfirmed.')
    await shot('expanded')
    await accessible(page)
    expect(calls).toEqual(['GET /api/v1/storage/devices'])
    respond({ ...reading, backing: { ...reading.backing, md0: ['sdb'] } })
    await button('Refresh devices').press('Enter')
    await expect(control).toContainText('No common observed disks found')
    await shot('distinct')
    respond({ ...reading, backing: { ...reading.backing, md0: [] } })
    await button('Refresh devices').press('Enter')
    await expect(control).toContainText('Overlap unknown')
    await control.press('Space')
    await expect(panel.getByText('Unknown beyond md0')).toBeVisible()
    await shot('unknown')
    respond({
      ...reading,
      devices: [...reading.devices, device('loop0', 'virtual')],
      backing: { ...reading.backing, md0: ['loop0', 'sda2'], loop0: [] },
    })
    await button('Refresh devices').press('Enter')
    await expect(control).toContainText('Shared disk · sda · Incomplete paths')
    await control.press('Enter')
    await expect(panel.getByText('Unknown beyond loop0')).toBeVisible()
    await shot('mixed')
    respond({}, 0)
    await button('Refresh devices').press('Enter')
    await expect(panel).toContainText('Backing disks unknown')
    await expect(control).toHaveCount(0)
    await expect(panel).not.toContainText('md0')
    release()
    await expect(button('Retry devices')).toBeVisible()
    await expect(panel).not.toContainText('sda')
    respond({}, 403)
    await button('Retry devices').press('Enter')
    await expect(panel).toHaveCount(0)
    await expect(page.getByText('Device access denied.')).toBeVisible()
    respond({}, 503)
    await button('Retry devices').press('Enter')
    await expect(button('Retry devices')).not.toHaveAttribute('aria-disabled', 'true')
    await expect(panel).toHaveCount(0)
    expect(calls).toEqual(Array(7).fill('GET /api/v1/storage/devices'))
  })
  test('Storage backing follows replaced inventory ' + theme, async ({ page }) => {
    const { panel, calls } = await open(page, theme)
    const control = panel.locator('summary')
    await control.press('Enter')
    await expect(panel).toContainText('Shared disk · sda')
    const health = page.getByRole('region', { name: 'Drive health' })
    const response = {
      ...reading,
      backing: { ...reading.backing, md0: ['sdb'] },
      devices: reading.devices.map((d) =>
        d.name === 'sda' ? { ...d, health: { status: 'unknown' } } : d,
      ),
    }
    let checks = 0
    await page.route('**/api/v1/storage/devices/health?device=sda', (route) => {
      checks++
      return route.fulfill({ json: response })
    })
    await health.getByRole('combobox', { name: 'Disk' }).selectOption('sda')
    expect(checks).toBe(0)
    await health.getByRole('button', { name: 'Check health' }).press('Enter')
    await expect(control).toContainText('No common observed disks found')
    await expect(panel).not.toContainText('sda2')
    expect(checks).toBe(1)
    expect(calls).toHaveLength(1)
  })
  for (const [mode, runner] of [
    ['root', test],
    ['zoom', zoom],
  ] as const) {
    runner('Storage backing narrow ' + mode + ' ' + theme, async ({ page }, info) => {
      const width = info.project.name === 'compact' ? 320 : 390
      await page.setViewportSize({ width, height: 844 })
      const { panel, calls } = await open(page, theme)
      if (mode === 'root')
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '200%'
        })
      expect(await page.evaluate(() => innerWidth)).toBe(mode === 'root' ? width : width / 2)
      const control = panel.locator('summary')
      await control.press('Enter')
      await expect(control).toBeFocused()
      await expect(panel.getByText('dm-0 → md0 → sda2 → sda')).toBeVisible()
      await control.evaluate((e) => e.scrollIntoView({ block: 'start' }))
      expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
      await capture(page, 'paths-' + mode, info.project.name, theme)
      await unbroken(panel.locator('details'))
      expect(calls).toHaveLength(1)
    })

    runner('Storage backing incomplete ' + mode + ' ' + theme, async ({ page }, info) => {
      const width = info.project.name === 'compact' ? 320 : 390
      await page.setViewportSize({ width, height: 844 })
      const { panel, calls } = await open(page, theme, {
        ...reading,
        devices: [
          device('nvme0n1'),
          device('loop0', 'virtual'),
          {
            ...device('p1', 'partition'),
            parent: 'nvme0n1',
            system_mount: true,
            mount: 'read-only',
          },
          reading.devices[5],
        ],
        backing: { nvme0n1: [], loop0: [], 'dm-0': ['nvme0n1', 'loop0'] },
      })
      if (mode === 'root')
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '200%'
        })
      expect(await page.evaluate(() => innerWidth)).toBe(mode === 'root' ? width : width / 2)
      const control = panel.locator('summary')
      await control.press('Enter')
      await expect(control).toBeFocused()
      await expect(control).toContainText('Shared disk · nvme0n1 · Incomplete paths')
      await expect(panel).toContainText('Unknown beyond loop0')
      await control.evaluate((e) => e.scrollIntoView({ block: 'start' }))
      for (const forcedColors of ['none', 'active'] as const) {
        await page.emulateMedia({ forcedColors })
        if (forcedColors === 'none') await accessible(page)
        await capture(page, 'paths-' + mode + '-' + forcedColors, info.project.name, theme)
        expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
        await unbroken(panel.locator('details'))
      }
      expect(calls).toHaveLength(1)
    })
  }
}
export async function unbroken(target: Locator) {
  expect(
    await target.evaluate((node) => {
      const text = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
      const broken: string[] = []
      while (text.nextNode()) {
        const t = text.currentNode
        for (const match of t.textContent!.matchAll(/[A-Za-z0-9]+/g)) {
          const word = document.createRange()
          word.setStart(t, match.index)
          word.setEnd(t, match.index + match[0].length)
          if (word.getClientRects().length > 1) broken.push(match[0])
        }
      }
      return broken
    }),
  ).toEqual([])
}
