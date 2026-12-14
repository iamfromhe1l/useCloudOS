import { readFile } from 'node:fs/promises'

import { expect, test } from '@playwright/test'
import { parse } from 'yaml'

import { preparePage } from './helpers'

test('Home and Control Center distinguish fresh failures from unconfirmed refresh', async ({
  page,
  baseURL,
}, info) => {
  test.skip(!['compact', 'desktop'].includes(info.project.name))
  await preparePage(page, info.project.name === 'compact' ? 'light' : 'dark')
  await page.clock.install({ time: new Date('2026-10-14T20:43:00Z') })
  const manifest = parse(
    await readFile(
      new URL('../../../apps/containers/manifest/manifest.yaml', import.meta.url),
      'utf8',
    ),
  )
  let failed = true
  let unavailable = false
  let held: Promise<void> | undefined
  let release = () => {}
  let role = 'admin'
  const unexpected: string[] = []
  await page.route('**/api/v1/session', (route) =>
    route.fulfill({
      json: {
        id: role === 'admin' ? 'fixture-owner' : 'fixture-member',
        username: 'fixture',
        role,
      },
    }),
  )
  await page.route('**/api/v1/apps', async (route) => {
    await held
    if (unavailable)
      return route.fulfill({ status: 503, json: { error: { message: 'Unavailable' } } })
    return route.fulfill({
      json: {
        applications: [
          {
            manifest,
            status: failed ? 'failed' : 'running',
            trust: 'verified',
            digest: 'fixture',
            grants: [],
            lastError: 'Synthetic private diagnostic',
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
      },
    })
  })
  await page.route('**/*', (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin !== baseURL || req.method() !== 'GET') {
      unexpected.push(req.method() + ' ' + url.pathname)
      return route.abort()
    }
    return route.fallback()
  })
  await page.goto('/')
  const attention = page.getByRole('region', { name: 'What needs attention' })
  await expect(attention.getByText('One app needs attention')).toBeVisible()
  const trigger = page.getByRole('button', { name: 'Open control center' })
  await trigger.click()
  const center = page.getByRole('dialog', { name: 'Control Center' })
  await expect(center.getByText('1 installed', { exact: true })).toBeVisible()
  await center.getByText('Household command search', { exact: true }).click()
  await center.getByRole('button', { name: 'Что не работает?' }).click()
  await expect(center.getByText('1 installed app(s) reported failed.')).toBeVisible()
  await expect(center.getByText('Synthetic private diagnostic')).toHaveCount(0)
  held = new Promise<void>((resolve) => {
    release = resolve
  })
  const refresh = page.waitForRequest('**/api/v1/apps')
  await page.clock.runFor(31_000)
  await refresh
  try {
    await expect(
      center.getByText('Current application status could not be confirmed.'),
    ).toBeVisible()
    await expect(
      center.getByText('Checking applications… Last known: 1 installed', { exact: true }),
    ).toBeVisible()
    await expect(center.getByText('1 installed', { exact: true })).toHaveCount(0)
    await expect(page.locator('[aria-labelledby="home-attention"]')).toHaveCount(0)
    await page.screenshot({ path: info.outputPath('refresh-held.png'), animations: 'disabled' })
  } finally {
    unavailable = true
    held = undefined
    release()
  }
  await expect(center.getByText('Last known: 1 installed', { exact: true })).toBeVisible({
    timeout: 15000,
  })
  await expect(center.getByText('Current application status could not be confirmed.')).toBeVisible()
  await center
    .getByRole('button', { name: 'Retry applications', exact: true })
    .scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('unconfirmed.png'), animations: 'disabled' })
  failed = false
  unavailable = false
  await center.getByRole('button', { name: 'Retry applications', exact: true }).click()
  await expect(center.getByText('1 installed', { exact: true })).toBeVisible()
  await expect(center.getByText(/No failed apps reported by the registry/)).toBeVisible()
  await page.screenshot({ path: info.outputPath('recovered.png'), animations: 'disabled' })
  await page.keyboard.press('Escape')
  await expect(attention).toHaveCount(0)
  await expect(trigger).toBeFocused()
  role = 'user'
  failed = true
  await page.goto('/settings')
  const device = page.getByRole('tab', { name: 'Device info', exact: true })
  await device.click()
  const mode = page.getByRole('switch', { name: 'Developer mode' })
  await expect(mode).not.toBeChecked()
  await expect(page.getByText('Kernel', { exact: true })).toHaveCount(0)
  await mode.click()
  await expect(page.getByText('Kernel', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Open control center' }).click()
  await center.getByText('Household command search', { exact: true }).click()
  await center.getByRole('button', { name: 'Что не работает?' }).click()
  await expect(
    center.getByText('Ask the server owner to review application failures.'),
  ).toBeVisible()
  await expect(center.getByRole('link', { name: 'Review apps' })).toHaveCount(0)
  await expect(center.getByText('Synthetic private diagnostic')).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('member-developer.png'), animations: 'disabled' })
  expect(unexpected).toEqual([])
})
