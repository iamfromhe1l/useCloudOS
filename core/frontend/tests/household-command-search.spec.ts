import { readFile } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { parse } from 'yaml'

import { assertShellGeometry, preparePage } from './helpers'

test('optional household commands use current role and safe destinations', async ({
  page,
}, info) => {
  test.skip(!['compact', 'desktop'].includes(info.project.name))
  test.setTimeout(60_000)
  const theme = info.project.name === 'desktop' ? 'dark' : 'light'
  await preparePage(page, theme)
  await page.clock.install({ time: new Date('2026-10-14T20:43:00Z') })
  const manifest = parse(
    await readFile(new URL('../../../apps/backup/manifest/manifest.yaml', import.meta.url), 'utf8'),
  )
  let role = 'admin'
  let participant = 'synthetic-admin'
  let sessionGate: Promise<void> | undefined
  let releaseSession: (() => void) | undefined
  let allowed = true
  let registryAvailable = true
  let storageAvailable = true
  let unexpected = 0
  await page.route('**/api/apps/backup/**', (route) => {
    unexpected++
    return route.abort()
  })
  await page.route('**/api/v1/session', async (route) => {
    await sessionGate
    return route.fulfill({ json: { id: participant, username: participant, role } })
  })
  await page.route('**/api/v1/apps', (route) =>
    route.fulfill({
      status: registryAvailable ? 200 : 503,
      json: registryAvailable
        ? {
            applications: [
              {
                manifest,
                status: 'running',
                trust: 'verified',
                grants: ['storage.shared.read'],
                effectivePermissions: allowed ? ['storage.shared.read'] : [],
                digest: 'synthetic',
              },
              {
                manifest: {
                  ...manifest,
                  metadata: { ...manifest.metadata, id: 'fictional', name: 'Fictional' },
                },
                status: 'failed',
                trust: 'verified',
                grants: [],
                effectivePermissions: [],
                lastError: 'Private diagnostic sentinel',
              },
            ],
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
          }
        : { error: { message: 'Unavailable' } },
    }),
  )
  await page.route('**/api/v1/storage/filesystems', (route) =>
    storageAvailable
      ? route.fallback()
      : route.fulfill({ status: 503, json: { error: { message: 'Unavailable' } } }),
  )
  const open = async (capture = false) => {
    await page.goto('/')
    return expandSearch(capture)
  }
  const expandSearch = async (capture = false) => {
    await page.getByRole('button', { name: 'Open control center' }).click()
    const center = page.getByRole('dialog', { name: 'Control Center' })
    const summary = center.getByText('Household command search', { exact: true })
    await expect(summary).toBeVisible()
    if (capture) {
      await expect(center.getByText('Checking applications…')).toHaveCount(0)
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({
        path: info.outputPath('control-center-default-' + theme + '.png'),
        animations: 'disabled',
      })
    }
    await summary.focus()
    await page.keyboard.press('Enter')
    await expect(center.getByRole('textbox', { name: 'Search household commands' })).toBeVisible()
    return center
  }
  let center = await open(true)
  const input = center.getByRole('textbox', { name: 'Search household commands' })
  await input.fill('Сколько места? Что не работает? Когда последний бэкап?')
  await input.press('Enter')
  await expect(center.getByText('3 matching topic(s)')).toBeVisible()
  await expect(center.getByText('30 GB available on the data filesystem.')).toBeVisible()
  await expect(center.getByText('1 installed app(s) reported failed.')).toBeVisible()
  await expect(center.getByRole('link', { name: 'Open Backup' })).toHaveCount(0)
  await expect(
    center.getByText(/authorized Backup destination could not be confirmed/),
  ).toBeVisible()
  await expect(center.getByText('Private diagnostic sentinel')).toHaveCount(0)
  await center.getByRole('group', { name: 'Data space' }).scrollIntoViewIfNeeded()
  expect(await center.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  const panel = await center.boundingBox()
  expect(panel).not.toBeNull()
  expect(panel!.x).toBeGreaterThanOrEqual(0)
  expect(panel!.x + panel!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1)
  expect(
    (await new AxeBuilder({ page }).analyze()).violations.filter((v) =>
      ['serious', 'critical'].includes(v.impact ?? ''),
    ),
  ).toEqual([])
  await page.screenshot({
    path: info.outputPath('household-commands-' + theme + '.png'),
    animations: 'disabled',
  })
  const reviewApps = center.getByRole('link', { name: 'Review apps' })
  const clear = center.getByRole('button', { name: 'Clear', exact: true })
  await clear.focus()
  sessionGate = new Promise<void>((resolve) => {
    releaseSession = resolve
  })
  const firstRefresh = page.waitForRequest('**/api/v1/session')
  await page.clock.runFor(61_000)
  await firstRefresh
  await expect(reviewApps).toHaveCount(0)
  await expect(clear).toBeFocused()
  releaseSession!()
  sessionGate = undefined
  await expect(reviewApps).toBeVisible()
  await expect(clear).toBeFocused()
  await reviewApps.focus()
  sessionGate = new Promise<void>((resolve) => {
    releaseSession = resolve
  })
  const sessionRequest = page.waitForRequest('**/api/v1/session')
  await page.clock.runFor(61_000)
  await sessionRequest
  await expect(reviewApps).toHaveCount(0)
  await expect(input).toBeFocused()
  // A new principal gets a new document. The previous query must not
  // survive, even when the registry still reports affirmative grants.
  const freshHome = page.waitForEvent('domcontentloaded')
  participant = 'synthetic-member'
  role = 'user'
  releaseSession!()
  sessionGate = undefined
  await freshHome
  await expect(center).toHaveCount(0)
  center = await expandSearch()
  await expect(input).toHaveValue('')
  await input.fill('app status, backup')
  await input.press('Enter')
  await expect(reviewApps).toHaveCount(0)
  await expect(
    center.getByText('Ask the server owner to review application failures.'),
  ).toBeVisible()
  await expect(center.getByRole('link', { name: 'Open Backup' })).toHaveCount(0)
  await expect(input).toBeFocused()
  await input.fill('unrelated request')
  await expect(center.getByRole('group', { name: 'Data space' })).toHaveCount(0)
  await input.press('Enter')
  await expect(center.getByText(/No matching topic/)).toBeVisible()
  await center.getByRole('button', { name: 'Сколько места?' }).click()
  await center.getByRole('link', { name: 'Review storage' }).click()
  await expect(page).toHaveURL(/\/settings\?section=storage$/)
  await expect(center).toHaveCount(0)
  await assertShellGeometry(page)
  role = 'user'
  allowed = false
  center = await open()
  await center.getByRole('button', { name: 'Что не работает?' }).click()
  await expect(
    center.getByText('Ask the server owner to review application failures.'),
  ).toBeVisible()
  await expect(center.getByRole('link', { name: 'Review apps' })).toHaveCount(0)
  await center.getByRole('button', { name: 'Когда последний бэкап?' }).click()
  await expect(center.getByRole('link', { name: 'Open Backup' })).toHaveCount(0)
  await expect(
    center.getByText(/authorized Backup destination could not be confirmed/),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(center).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Open control center' })).toBeFocused()
  role = 'admin'
  participant = 'synthetic-admin'
  registryAvailable = false
  storageAvailable = false
  center = await open()
  await center
    .getByRole('textbox', { name: 'Search household commands' })
    .fill('free space, app status, backup')
  await center.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(
    center.getByText('Current available data space could not be confirmed.'),
  ).toBeVisible()
  await expect(center.getByText('Current application status could not be confirmed.')).toBeVisible()
  await expect(center.getByRole('link', { name: 'Open Backup' })).toHaveCount(0)
  expect(unexpected).toBe(0)
})
