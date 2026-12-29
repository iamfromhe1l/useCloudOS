import { expect, type Page, test } from '@playwright/test'

import { preparePage } from './helpers'

export const devices = [
  {
    name: 'sda',
    model: 'Home SSD',
    transport: 'USB',
    kind: 'disk',
    removable: true,
    mount: 'not-observed',
    size_bytes: 128 * 1024 ** 3,
  },
  {
    name: 'sda1',
    parent: 'sda',
    kind: 'partition',
    data_mount: true,
    mount: 'read-only',
    size_bytes: 64 * 1024 ** 3,
  },
  {
    name: 'nvme0n1',
    transport: 'NVMe',
    kind: 'disk',
    mount: 'read-write',
    system_mount: true,
    size_bytes: 512 * 1024 ** 3,
  },
  { name: 'loop0', kind: 'virtual', mount: 'unknown' },
  { name: 'md0', kind: 'virtual', mount: 'not-observed' },
  { name: 'dm-0', kind: 'virtual', mount: 'not-observed' },
]

export function registerInventoryTest(
  theme: 'light' | 'dark',
  accessible: (page: Page) => Promise<void>,
  capture: (page: Page, state: string, project: string, theme: string) => Promise<void>,
) {
  test('Device inventory in ' + theme, async ({ page }, info) => {
    test.skip(!['compact', 'desktop'].includes(info.project.name))
    test.setTimeout(90000)
    await preparePage(page, theme)
    let release!: () => void
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    const calls: string[] = []
    let state = 'ready'
    await page.route('**/api/v1/storage/devices', async (route) => {
      expect(route.request().method()).toBe('GET')
      calls.push(state)
      if (state === 'error' && calls.includes('denied')) await pending
      if (state === 'error') return route.fulfill({ status: 503, json: {} })
      if (state === 'denied')
        return route.fulfill({
          status: theme === 'light' ? 403 : 401,
          contentType: 'application/json',
          body: 'null',
        })
      return route.fulfill({
        json: {
          devices:
            state === 'empty'
              ? []
              : state === 'siblings'
                ? [
                    devices[0],
                    devices[1],
                    { ...devices[1], name: 'sda3', data_mount: false, system_mount: true },
                  ]
                : devices,
          backing:
            state === 'ready'
              ? { sda: [], nvme0n1: [], loop0: [], md0: ['sda1', 'nvme0n1'], 'dm-0': ['md0'] }
              : state === 'siblings'
                ? { sda: [] }
                : undefined,
          root_mount_relation: 'different',
          truncated: false,
          partial: state === 'partial',
        },
      })
    })
    await page.goto('/')
    await page
      .getByRole('navigation', { name: 'Desktop applications' })
      .getByRole('link', { name: 'Settings' })
      .click()
    await page.getByRole('tab', { name: 'Storage', exact: true }).press('Enter')
    const region = page.getByRole('region', { name: 'Storage devices' })
    const action = (name: string) => region.getByRole('button', { name })
    await expect(action('View devices')).toBeVisible()
    await expect(page.getByRole('group', { name: 'Data space (filesystem /data)' })).toBeVisible()
    await capture(page, 'inventory-entry', info.project.name, theme)
    expect(calls).toEqual([])
    await action('View devices').press('Enter')
    await expect(region.getByText('Home SSD')).toBeVisible()
    await expect(region.getByText('Partition of sda')).toBeVisible()
    await expect(region.getByText('Mounted read-only')).toBeVisible()
    await expect(
      region.getByRole('list', { name: 'Disks and partitions' }).getByText('Data /data'),
    ).toBeVisible()
    await expect(action('Hide devices')).toBeFocused()
    const shot = async (state: string) => {
      await region.evaluate((el) => el.scrollIntoView({ block: 'start' }))
      await accessible(page)
      await capture(page, 'inventory-' + state, info.project.name, theme)
    }
    const comparison = region.getByRole('region', { name: 'Storage placement' })
    await expect(comparison).toContainText('Different reported disks')
    await expect(comparison).toContainText('sda1 · on sda')
    await expect(comparison).toContainText('Not reported')
    await shot('devices')
    await region
      .getByText(/Direct mounts only/)
      .evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await capture(page, 'activity-entry', info.project.name, theme)
    await region
      .getByRole('list', { name: 'Disks and partitions' })
      .evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await capture(page, 'stack', info.project.name, theme)
    const layers = region.getByRole('region', { name: 'Device layers' })
    await expect(layers).toContainText('2 stacked')
    await expect(layers.getByRole('definition').first()).toContainText('sda1')
    await expect(layers.getByRole('definition').last()).toContainText('md0')
    await layers.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await capture(page, 'layers', info.project.name, theme)
    await comparison.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await capture(page, 'placement', info.project.name, theme)
    await page.keyboard.press('Tab')
    await expect(action('Refresh devices')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(comparison.locator('summary')).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(region.getByText('loop0')).toBeVisible()
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    await action('Refresh devices').focus()
    expect(await region.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await shot('zoom')
    await layers.evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await capture(page, 'layers200', info.project.name, theme)
    await comparison.evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await capture(page, 'placement-text200', info.project.name, theme)
    const first = region.getByText('Home SSD')
    await first.evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await capture(page, 'inventory-zoom-rows', info.project.name, theme)
    const initial = calls.length
    state = 'error'
    await page.evaluate(() => {
      document.documentElement.style.fontSize = ''
    })
    await action('Refresh devices').press('Enter')
    await expect(region.getByText('Last known')).toBeVisible()
    await expect(region.getByRole('alert')).toContainText('Refresh failed')
    await expect(comparison).toContainText('Placement unknown')
    await expect(comparison).not.toContainText('nvme0n1')
    await expect(layers).toContainText('Unknown')
    await expect(layers.getByRole('definition')).toHaveCount(0)
    await shot('stale')
    state = 'empty'
    await action('Retry devices').press('Enter')
    await expect(region.getByText('No block devices reported.')).toBeVisible()
    state = 'siblings'
    await action('Refresh devices').press('Enter')
    await expect(comparison).toContainText('Same parent disk')
    await expect(comparison).not.toContainText('nvme0n1')
    await expect(layers).toContainText('No stacks observed')
    await shot('siblings')
    state = 'partial'
    await action('Refresh devices').press('Enter')
    await expect(region.getByText('Partial reading')).toBeVisible()
    await expect(layers).toContainText('Unknown')
    await expect(comparison).toContainText('Placement unknown')
    state = 'denied'
    await action('Refresh devices').press('Enter')
    await expect(region.getByRole('alert')).toHaveText('Device access denied.')
    await expect(layers).toHaveCount(0)
    await expect(comparison).toHaveCount(0)
    await expect(region.getByText('Home SSD')).toHaveCount(0)
    state = 'error'
    await action('Retry devices').press('Enter')
    await expect(region.getByText('Reading devices…')).toBeVisible()
    await expect(comparison).toHaveCount(0)
    await expect(region.getByText('Home SSD')).toHaveCount(0)
    release()
    await expect(region.getByText('Reading devices…')).toHaveCount(0)
    await expect(region.getByRole('alert')).toHaveText('Device access denied.')
    await expect(layers).toHaveCount(0)
    await expect(comparison).toHaveCount(0)
    await expect(region.getByText('Home SSD')).toHaveCount(0)
    await expect(region.getByText('Last known')).toHaveCount(0)
    expect(calls.slice(initial)).toEqual([
      'error',
      'empty',
      'siblings',
      'partial',
      'denied',
      'error',
    ])
  })
}

test('Member sees capacity without requesting inventory', async ({ page }, info) => {
  test.skip(!['compact', 'desktop'].includes(info.project.name))
  await preparePage(page, 'dark')
  await page.route('**/api/v1/session', (route) =>
    route.fulfill({ json: { id: 'member', role: 'user', username: 'Test' } }),
  )
  let calls = 0
  await page.route('**/api/v1/storage/devices', (route) => {
    calls++
    return route.fulfill({ status: 403, json: {} })
  })
  await page.goto('/')
  await page
    .getByRole('navigation', { name: 'Desktop applications' })
    .getByRole('link', { name: 'Settings' })
    .click()
  await page.getByRole('tab', { name: 'Storage', exact: true }).press('Enter')
  await expect(page.getByRole('group', { name: 'Data space (filesystem /data)' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'View devices' })).toHaveCount(0)
  expect(calls).toBe(0)
})
