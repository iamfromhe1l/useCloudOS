import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { assertShellGeometry, preparePage } from './helpers'
import { registerActivityTest } from './storage-activity'
import { registerBackingTest } from './storage-backing'
import { registerCapacityTest } from './storage-capacity'
import { registerComparison } from './storage-comparison'
import { registerHealthTest } from './storage-health'
import { registerProtectedHealth } from './storage-health-contract'
import { registerInventoryTest } from './storage-inventory'
import { registerLocationTest } from './storage-location'
import { registerMountTest } from './storage-mounts'
import { registerPausedStorageTest } from './storage-paused'

const GB = 1024 ** 3
const root = {
  mount_point: '/',
  filesystem: 'ext4',
  total_bytes: 64 * GB,
  used_bytes: 18 * GB,
  available_bytes: 42 * GB,
  usage_percent: 28.1,
}
const data = {
  mount_point: '/data',
  filesystem: 'ext4',
  total_bytes: 128 * GB,
  used_bytes: 96 * GB,
  available_bytes: 30 * GB,
  usage_percent: 75,
}

function gate() {
  let release!: () => void
  const promise = new Promise<void>((done) => {
    release = done
  })
  return { promise, release }
}

async function accessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .include('[data-app-window]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual(
    [],
  )
  await assertShellGeometry(page)
}

async function capture(page: Page, state: string, project: string, theme: string) {
  if (!process.env.USECLOUD_STORAGE_EVIDENCE) return
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({
    path: resolve(
      process.env.USECLOUD_STORAGE_EVIDENCE,
      state + '-' + project + '-' + theme + '.png',
    ),
    animations: 'disabled',
  })
}

for (const theme of ['light', 'dark'] as const) {
  test('Storage readings, refresh and empty in ' + theme, async ({ page }, info) => {
    test.skip(!['compact', 'desktop'].includes(info.project.name))
    test.setTimeout(90_000)
    await preparePage(page, theme)
    let hold = gate()
    let waiting = true
    let fail = false
    let readings = [root, data]
    await page.route('**/api/v1/storage/filesystems', async (route) => {
      expect(route.request().method()).toBe('GET')
      if (waiting) await hold.promise
      if (fail)
        return route.fulfill({ status: 503, json: { error: { message: 'Synthetic unavailable' } } })
      return route.fulfill({ json: { filesystems: readings } })
    })
    await page.goto('/')
    await page
      .getByRole('navigation', { name: 'Desktop applications' })
      .getByRole('link', { name: 'Settings' })
      .click()
    const tab = page.getByRole('tab', { name: 'Storage', exact: true })
    await tab.click()
    await expect(page.getByText('Reading storage…')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Reading…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    await accessible(page)
    await capture(page, 'loading', info.project.name, theme)
    waiting = false
    hold.release()
    const system = page.getByRole('group', { name: 'System space (filesystem /)', exact: true })
    const disk = page.getByRole('group', { name: 'Data space (filesystem /data)' })
    await expect(system.getByText('42 GB')).toBeVisible()
    await expect(disk.getByText('30 GB')).toBeVisible()
    await expect(system.getByText('Path / · ext4')).toBeVisible()
    await expect(disk.getByText('Path /data · ext4')).toBeVisible()
    await expect(page.getByText('Data space not reported')).toHaveCount(0)
    await expect(system.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '28.1')
    await expect(disk.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '75')
    await expect(page.getByText('192 GB', { exact: true })).toHaveCount(0)
    await accessible(page)
    await capture(page, 'ready', info.project.name, theme)

    hold = gate()
    waiting = true
    const refresh = page.getByRole('button', { name: 'Refresh', exact: true })
    await refresh.focus()
    await refresh.press('Enter')
    await expect(page.getByRole('button', { name: 'Reading…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    await expect(system.getByText('42 GB')).toBeVisible()
    await expect(page.getByText('Refreshing readings…')).toBeVisible()
    await accessible(page)
    await capture(page, 'refreshing', info.project.name, theme)
    fail = true
    waiting = false
    hold.release()
    await expect(page.getByRole('alert')).toContainText('Showing last known readings')
    await expect(system.getByText('42 GB')).toBeVisible()
    await expect(disk.getByText('30 GB')).toBeVisible()
    await expect(system.getByText('Path / · ext4')).toBeVisible()
    await expect(disk.getByText('Path /data · ext4')).toBeVisible()
    await expect(page.getByText('Data space not reported')).toHaveCount(0)
    await accessible(page)
    await capture(page, 'stale', info.project.name, theme)

    fail = false
    readings = [
      { ...root, used_bytes: 20 * GB, available_bytes: 40 * GB, usage_percent: 31.3 },
      data,
    ]
    const retry = page.getByRole('button', { name: 'Retry', exact: true })
    await retry.focus()
    await retry.press('Enter')
    await expect(system.getByText('40 GB')).toBeVisible()
    await expect(system.getByText('42 GB')).toHaveCount(0)
    await expect(page.getByRole('alert')).toHaveCount(0)
    await accessible(page)
    await capture(page, 'recovered', info.project.name, theme)

    readings = [root]
    await refresh.click()
    await expect(page.getByText('Data space not reported')).toBeVisible()
    await expect(disk).toHaveCount(0)
    await expect(system.getByText('42 GB')).toBeVisible()
    await accessible(page)
    await capture(page, 'data-not-reported', info.project.name, theme)

    hold = gate()
    waiting = true
    await refresh.click()
    await expect(page.getByText('Refreshing readings…')).toBeVisible()
    await expect(page.getByText('Data space not reported')).toHaveCount(0)
    const otherPath = '/other/' + 'fictional-location-'.repeat(8)
    readings = [root, { ...data, mount_point: otherPath }]
    waiting = false
    hold.release()
    const other = page.getByRole('group', { name: 'Other space (filesystem ' + otherPath + ')' })
    await expect(other.getByText('Path ' + otherPath + ' · ext4')).toBeVisible()
    await accessible(page)
    await other.scrollIntoViewIfNeeded()
    await capture(page, 'long-location', info.project.name, theme)
    await refresh.scrollIntoViewIfNeeded()

    readings = [root, data]
    await refresh.click()
    await expect(disk.getByText('30 GB')).toBeVisible()
    await expect(other).toHaveCount(0)
    await expect(page.getByText('Data space not reported')).toHaveCount(0)
    readings = []
    await refresh.click()
    await expect(page.getByRole('heading', { name: 'No filesystems reported' })).toBeVisible()
    await expect(page.getByText('Data space not reported')).toHaveCount(0)
    await expect(page.getByRole('progressbar')).toHaveCount(0)
    await accessible(page)
    await capture(page, 'empty', info.project.name, theme)
  })

  registerBackingTest(theme, accessible, capture)
  registerLocationTest(theme, accessible, capture)
  registerInventoryTest(theme, accessible, capture)
  registerActivityTest(theme, accessible, capture)
  registerHealthTest(theme, accessible, capture)
  registerProtectedHealth(theme, capture)
  registerPausedStorageTest(theme, root, data, accessible, capture)
  registerComparison(theme, accessible, capture)
  registerCapacityTest(theme, root, data, accessible, capture)
  registerMountTest(theme, root, data, accessible, capture)

  test('Storage unavailable before first reading in ' + theme, async ({ page }, info) => {
    test.skip(!['compact', 'desktop'].includes(info.project.name))
    await preparePage(page, theme)
    let fail = true
    await page.route('**/api/v1/storage/filesystems', (route) => {
      expect(route.request().method()).toBe('GET')
      return fail
        ? route.fulfill({ status: 503, json: { error: { message: 'Synthetic unavailable' } } })
        : route.fulfill({ json: { filesystems: [root] } })
    })
    await page.goto('/settings')
    await page.getByRole('tab', { name: 'Storage', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('Storage unavailable')
    await expect(page.getByText('No filesystems reported')).toHaveCount(0)
    await expect(page.getByRole('progressbar')).toHaveCount(0)
    await expect(page.getByText('Data space not reported')).toHaveCount(0)
    await accessible(page)
    await capture(page, 'unavailable', info.project.name, theme)
    fail = false
    await page.getByRole('button', { name: 'Retry', exact: true }).click()
    await expect(
      page
        .getByRole('group', { name: 'System space (filesystem /)', exact: true })
        .getByText('42 GB'),
    ).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
  })
}
