import { readFile } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { parse } from 'yaml'

import { assertShellGeometry, preparePage } from './helpers'

test('functional Home attention uses confirmed space and admin-only app failures', async ({
  page,
}, info) => {
  test.skip(!['compact', 'desktop'].includes(info.project.name))
  test.setTimeout(60_000)
  const theme = info.project.name === 'compact' ? 'light' : 'dark'
  await preparePage(page, theme)
  await page.clock.install({ time: new Date('2026-10-14T20:43:00Z') })
  const manifest = parse(
    await readFile(
      new URL('../../../apps/containers/manifest/manifest.yaml', import.meta.url),
      'utf8',
    ),
  )
  let role = 'admin'
  let available = 1
  let failed = true
  let unknown = false
  let registryGate: Promise<void> | undefined
  let releaseRegistry: (() => void) | undefined
  await page.route('**/api/v1/session', (route) =>
    route.fulfill({ json: { id: 'synthetic-member', username: 'synthetic', role } }),
  )
  await page.route('**/api/v1/apps', async (route) => {
    await registryGate
    return route.fulfill({
      status: unknown ? 503 : 200,
      json: unknown
        ? { error: { message: 'Unavailable' } }
        : {
            systemApplications: [
              {
                id: 'home',
                name: 'Home',
                route: '/',
                icon: 'home',
                colorRole: 'primary',
                desktop: false,
                dock: true,
              },
              {
                id: 'settings',
                name: 'Settings',
                route: '/settings',
                icon: 'settings',
                colorRole: 'secondary',
                desktop: true,
                dock: true,
              },
            ],
            applications: [
              {
                manifest,
                status: failed ? 'failed' : 'stopped',
                trust: 'verified',
                grants: [],
                digest: 'synthetic',
                lastError: 'Private diagnostic sentinel',
              },
            ],
          },
    })
  })
  await page.route('**/api/v1/storage/filesystems', (route) =>
    route.fulfill({
      json: {
        filesystems: [
          {
            mount_point: '/data',
            filesystem: 'ext4',
            total_bytes: 100 * 1024 ** 3,
            available_bytes: available * 1024 ** 3,
            used_bytes: (100 - available) * 1024 ** 3,
            usage_percent: 100 - available,
          },
        ],
      },
    }),
  )
  await page.goto('/')
  const attention = page.getByRole('region', { name: 'What needs attention' })
  await expect(attention.getByText('Data storage is running low')).toBeVisible()
  await expect(attention.getByText('One app needs attention')).toBeVisible()
  await expect(page.getByText('Private diagnostic sentinel')).toHaveCount(0)
  await attention.scrollIntoViewIfNeeded()
  await assertShellGeometry(page)
  await page.evaluate(() => document.fonts.ready)
  expect(
    (await new AxeBuilder({ page }).analyze()).violations.filter((v) =>
      ['serious', 'critical'].includes(v.impact ?? ''),
    ),
  ).toEqual([])
  await page.screenshot({
    path: info.outputPath('home-attention-' + theme + '.png'),
    animations: 'disabled',
  })
  const reviewApps = attention.getByRole('link', { name: 'Review apps' })
  const outside = page.getByRole('button', { name: 'Open control center' })
  const heading = page.getByRole('heading', { name: 'Your cloud at home' })
  const holdRegistry = async () => {
    registryGate = new Promise<void>((resolve) => {
      releaseRegistry = resolve
    })
    const request = page.waitForRequest('**/api/v1/apps')
    await page.clock.runFor(31_000)
    await request
    await expect(reviewApps).toHaveCount(0)
    await expect(attention.getByRole('link', { name: 'Review storage' })).toBeVisible()
  }
  const recoverRegistry = async () => {
    releaseRegistry!()
    registryGate = undefined
    await expect(reviewApps).toBeVisible()
  }
  await outside.focus()
  await holdRegistry()
  await expect(outside).toBeFocused()
  await recoverRegistry()
  await expect(outside).toBeFocused()
  await reviewApps.focus()
  await reviewApps.blur()
  await expect(page.locator('body')).toBeFocused()
  await holdRegistry()
  await expect(page.locator('body')).toBeFocused()
  await recoverRegistry()
  await expect(page.locator('body')).toBeFocused()
  await reviewApps.focus()
  await holdRegistry()
  await expect(heading).toBeFocused()
  await recoverRegistry()
  await expect(heading).toBeFocused()
  const storage = attention.getByRole('link', { name: 'Review storage' })
  await storage.focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/settings\?section=storage$/)
  await expect(page.getByRole('tab', { name: 'Storage' })).toHaveAttribute('aria-selected', 'true')
  await page.goto('/')
  await attention.getByRole('link', { name: 'Review apps' }).click()
  await expect(page).toHaveURL(/\/settings\?section=apps$/)
  await expect(page.getByRole('tab', { name: 'Apps' })).toHaveAttribute('aria-selected', 'true')
  role = 'user'
  await page.goto('/')
  await expect(attention.getByText('Data storage is running low')).toBeVisible()
  await expect(attention.getByRole('link', { name: 'Review apps' })).toHaveCount(0)
  await expect(page.getByText('Private diagnostic sentinel')).toHaveCount(0)
  role = 'admin'
  failed = false
  available = 11
  await page.goto('/')
  await expect(page.getByText('11 GB available')).toBeVisible()
  await expect(attention).toHaveCount(0)
  unknown = true
  available = -1
  await page.goto('/')
  await expect(page.getByText('Data space unknown')).toBeVisible()
  await expect(page.getByText('Could not refresh your apps.')).toBeVisible()
  await expect(attention).toHaveCount(0)
})
