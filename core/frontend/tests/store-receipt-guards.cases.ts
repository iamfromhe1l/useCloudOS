import { expect, test } from '@playwright/test'

import { preparePage } from './helpers'
import { candidate, manifest } from './store-oci-install.fixture'

const pkg = { ...candidate, digest: 'd'.repeat(64) }
const app = { ...pkg, status: 'running', grants: manifest.permissions }

test('denied session storage blocks installation and update checks without crashing the catalog', async ({
  page,
}) => {
  await preparePage(page, 'dark')
  await page.addInitScript(() =>
    Object.defineProperty(window, 'sessionStorage', {
      get() {
        throw new DOMException('Storage blocked', 'SecurityError')
      },
    }),
  )
  const errors: string[] = []
  const writes: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (r.method() !== 'GET') writes.push(r.method())
  })
  await page.route('**/api/v1/catalog', (r) =>
    r.fulfill({ json: { applications: [pkg], source: 'local' } }),
  )
  let listed = false
  await page.route('**/api/v1/apps', (r) =>
    r.fulfill({ json: { systemApplications: [], applications: listed ? [app] : [] } }),
  )
  for (const installed of [false, true]) {
    listed = installed
    await page.goto('/store')
    const card = page.locator('[data-catalog-app="oci-fixture"]')
    await card.getByRole('button', { name: 'Check installation' }).press('Enter')
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText(/Installation reference unavailable/)).toBeVisible()
    await expect(dialog.getByRole('button')).toHaveCount(1)
    await dialog.getByRole('button', { name: 'Close' }).press('Enter')
    await expect(dialog).toBeHidden()
  }
  expect(writes).toEqual([])
  expect(errors).toEqual([])
})

test('a held registry expires, ignores a late answer and allows only an explicit read', async ({
  page,
}, info) => {
  await preparePage(page, 'dark')
  let posted = 0,
    proofs = 0,
    held = false
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let delivered!: () => void
  const done = new Promise<void>((resolve) => {
    delivered = resolve
  })
  await page.route('**/api/v1/catalog', (r) =>
    r.fulfill({ json: { applications: [pkg], source: 'local' } }),
  )
  await page.route('**/api/v1/catalog/oci-fixture/install?*', (route) => {
    expect(route.request().method()).toBe('POST')
    posted++
    return route.abort('connectionreset')
  })
  await page.route('**/api/v1/apps/oci-fixture/install-attempt/**', (r) => {
    expect(r.request().method()).toBe('GET')
    proofs++
    return r.fulfill({ json: { result: 'registered' } })
  })
  await page.route('**/api/v1/apps', async (r) => {
    expect(r.request().method()).toBe('GET')
    const late = proofs === 1 && !held
    if (late) {
      held = true
      await gate
    }
    try {
      await r.fulfill({
        json: {
          systemApplications: [],
          applications: late ? [app] : proofs > 1 ? [{ ...app, status: 'failed' }] : [],
        },
      })
    } finally {
      if (late) delivered()
    }
  })
  await page.goto('/store')
  const card = page.locator('[data-catalog-app="oci-fixture"]')
  await card.getByRole('button', { name: 'Install', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: /Confirm and grant/ }).press('Enter')
  const check = dialog.getByRole('button', { name: 'Check installation' })
  await expect(check).toBeFocused()
  const stored = () =>
    page.evaluate(() =>
      Object.keys(sessionStorage)
        .filter((k) => k.startsWith('usecloud:install:'))
        .map((k) => sessionStorage.getItem(k)),
    )
  const before = await stored()
  expect(before).toHaveLength(1)
  await page.clock.install()
  await check.press('Enter')
  await expect.poll(() => held).toBe(true)
  await page.clock.fastForward(15001)
  const timeout = dialog.getByText(/Installation check timed out/)
  await expect(timeout).toBeVisible()
  await expect(check).toBeEnabled()
  if (process.env.USECLOUD_RECEIPT_EVIDENCE && info.project.name === 'desktop')
    await page.screenshot({
      path: process.env.USECLOUD_RECEIPT_EVIDENCE + '/deadline-desktop-dark.png',
      animations: 'disabled',
    })
  release()
  await done
  await expect(timeout).toBeVisible()
  expect(await stored()).toEqual(before)
  expect(proofs).toBe(1)
  await check.press('Enter')
  await expect(dialog.getByText(/Startup or trust checks failed/)).toBeVisible()
  expect(await stored()).toEqual([])
  expect(proofs).toBe(2)
  expect(posted).toBe(1)
})
