import { readFile } from 'node:fs/promises'

import { expect, test } from '@playwright/test'
import { parse } from 'yaml'

import { captureRecovery } from './app-host-recovery-evidence'
import { preparePage } from './helpers'

const asset = '**/app-assets/containers/*/frontend/index.js*'
const script = (name = 'usecloud-containers-v0-3-0') => ({
  contentType: 'text/javascript',
  body: `customElements.define('${name}',class extends HTMLElement{
 connectedCallback(){this.style.overflowWrap='anywhere';this.textContent='Opened '+this.host.route+' '+this.host.permissions.join(',')}
 disconnectedCallback(){document.body.dataset.detached='yes'}
 })`,
})
test.beforeEach(async ({ page }, info) => {
  await preparePage(page, info.title)
})
for (const mode of ['dark', 'light', 'dark 200% text', 'light 200% text']) {
  test('Retry failed asset and isolate a failed component in ' + mode, async ({ page }, info) => {
    const requests: string[] = []
    page.on('request', (r) => {
      if (r.method() !== 'GET') requests.push(r.method())
    })
    let loads = 0
    let deny = false
    let release!: () => void
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    let reads = 0
    await page.route('**/api/v1/apps', async (route) => {
      reads++
      if (deny) await held
      return deny ? route.fulfill({ status: 403, json: {} }) : route.fallback()
    })
    await page.route(asset, (route) => {
      loads++
      return route.fulfill(loads === 1 ? { status: 503, body: 'unavailable' } : script())
    })
    await page.goto('/apps/containers/entry?tab=one')
    if (mode.endsWith('200% text')) {
      await page.addStyleTag({ content: 'html {font-size:200%}' })
    }
    const retry = page.getByRole('button', { name: 'Retry', exact: true })
    await expect(page.getByRole('alert')).toContainText('Application failed to load')
    await retry.focus()
    await captureRecovery(page, info, 'failed')
    const before = reads
    deny = true
    await page.keyboard.press('Enter')
    await expect(page.getByText('Checking access and installation…')).toBeVisible()
    await expect(retry).toBeDisabled()
    await expect(retry).toBeFocused()
    expect(loads).toBe(1)
    await captureRecovery(page, info, 'checking')
    release()
    await expect(page.getByText(/Could not confirm access/)).toBeVisible({ timeout: 15000 })
    await expect(retry).toBeFocused()
    expect(loads).toBe(1)
    expect(reads).toBeGreaterThan(before)
    await captureRecovery(page, info, 'denied')
    deny = false
    await retry.press('Space')
    const opened = page.getByText('Opened /entry?tab=one docker.read,docker.manage')
    await expect(opened).toBeVisible()
    await expect(page.getByRole('main')).toBeFocused()
    await captureRecovery(page, info, 'recovered')
    await opened.dispatchEvent('usecloud:app-error')
    await expect(page.getByRole('alert')).toContainText('failed to render')
    await expect(page.locator('body')).toHaveAttribute('data-detached', 'yes')
    await expect(opened).toHaveCount(0)
    await retry.press('Enter')
    await expect(opened).toBeVisible()
    expect(loads).toBe(2)
    expect(requests).toEqual([])
  })
}

test('A missing app can be checked again without claiming a registry failure means absence', async ({
  page,
}) => {
  let mode = 'unknown'
  await page.route('**/api/v1/apps', (route) =>
    mode === 'unknown'
      ? route.fulfill({ status: 503, json: {} })
      : mode === 'absent'
        ? route.fulfill({ json: { applications: [], systemApplications: [] } })
        : route.fallback(),
  )
  await page.route(asset, (route) => route.fulfill(script()))
  await page.goto('/apps/containers')
  await expect(page.getByText(/Installed apps could not be confirmed/)).toBeVisible({
    timeout: 15000,
  })
  mode = 'absent'
  const retry = page.getByRole('button', { name: 'Retry', exact: true })
  await retry.press('Enter')
  await expect(page.getByText(/No installed interface was found/)).toBeVisible()
  mode = 'restored'
  await retry.press('Enter')
  await expect(page.getByText(/Opened/)).toBeVisible()
})

test('Retry follows the confirmed version and refuses a conflicting element registration', async ({
  page,
}) => {
  const manifest = parse(
    await readFile(
      new URL('../../../apps/containers/manifest/manifest.yaml', import.meta.url),
      'utf8',
    ),
  )
  let digest = 'old'
  let loads = 0
  await page.route('**/api/v1/apps', (route) =>
    route.fulfill({
      json: {
        applications: [
          {
            manifest,
            digest,
            status: 'running',
            grants: [],
            effectivePermissions: ['docker.read'],
          },
        ],
        systemApplications: [],
      },
    }),
  )
  await page.route(asset, (route) => {
    loads++
    return route.fulfill(digest === 'old' ? { status: 404 } : script('fixture-next'))
  })
  await page.goto('/apps/containers')
  const retry = page.getByRole('button', { name: 'Retry', exact: true })
  await expect(retry).toBeVisible()
  manifest.metadata.version = '0.4.0'
  manifest.frontend.element = 'fixture-next'
  digest = 'next'
  await retry.press('Enter')
  const app = page.getByText('Opened / docker.read')
  await expect(app).toBeVisible()
  await app.dispatchEvent('usecloud:app-error')
  await expect(retry).toBeVisible()
  digest = 'conflicting'
  await retry.press('Enter')
  await expect(page.getByText(/conflicts with a previously loaded version/)).toBeVisible()
  await expect(retry).toHaveCount(0)
  expect(loads).toBe(2)
  await page.getByRole('button', { name: 'Return Home' }).press('Enter')
  await expect(page).toHaveURL(/\/$/)
})

test('A changed role discards the old route before retrying the asset', async ({ page }) => {
  let role = 'admin'
  let loads = 0
  await page.route('**/api/v1/session', (route) =>
    route.fulfill({ json: { id: 'development', role } }),
  )
  await page.route(asset, (route) => {
    loads++
    return route.fulfill({ status: 503 })
  })
  await page.goto('/apps/containers')
  const retry = page.getByRole('button', { name: 'Retry', exact: true })
  await expect(retry).toBeVisible()
  role = 'user'
  await retry.press('Enter')
  await expect(page).toHaveURL(/\/$/)
  expect(loads).toBe(1)
})

test('Removal during a pending retry never reopens the old module or steals focus', async ({
  page,
}) => {
  let missing = false
  let unblock!: () => void
  const gate = new Promise<void>((resolve) => {
    unblock = resolve
  })
  let loads = 0
  let reads = 0
  await page.route(asset, (route) => {
    loads++
    return route.fulfill({ status: 404 })
  })
  await page.route('**/api/v1/apps', async (route) => {
    if (!missing) return route.fallback()
    reads++
    await gate
    return route.fulfill({ json: { systemApplications: [], applications: [] } })
  })
  await page.goto('/apps/containers')
  const retry = page.getByRole('button', { name: 'Retry', exact: true })
  await expect(retry).toBeVisible()
  missing = true
  await retry.press('Enter')
  await expect(retry).toHaveAttribute('aria-disabled', 'true')
  await page.keyboard.press('Space')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Return Home' })).toBeFocused()
  unblock()
  await expect(page.getByText(/No installed interface was found/)).toBeVisible()
  expect(loads).toBe(1)
  expect(reads).toBe(1)
})

test('Ambiguous retry cannot execute either module and a unique read recovers', async ({
  page,
}) => {
  const manifest = parse(
    await readFile(
      new URL('../../../apps/containers/manifest/manifest.yaml', import.meta.url),
      'utf8',
    ),
  )
  const first = { manifest, digest: 'a', status: 'running', grants: [] }
  const second = {
    ...first,
    digest: 'b',
    manifest: {
      ...manifest,
      metadata: { ...manifest.metadata, version: '0.4.0' },
      frontend: { ...manifest.frontend, element: 'fixture-second' },
    },
  }
  let mode = 'absent'
  const requests: string[] = []
  await page.route('**/api/v1/apps', (route) =>
    route.fulfill({
      json: {
        applications: mode === 'absent' ? [] : mode === 'duplicates' ? [first, second] : [second],
        systemApplications: [],
      },
    }),
  )
  await page.route(asset, (route) => {
    requests.push(new URL(route.request().url()).pathname)
    return route.fulfill(script('fixture-second'))
  })
  await page.goto('/apps/containers')
  const retry = page.getByRole('button', { name: 'Retry', exact: true })
  await expect(page.getByText(/No installed interface was found/)).toBeVisible()
  mode = 'duplicates'
  await retry.press('Enter')
  await expect(page.getByText(/Multiple entries match/)).toBeVisible()
  await expect(retry).toBeFocused()
  await expect(page.locator('[data-app-host]')).toHaveCount(0)
  expect(requests).toEqual([])
  mode = 'unique'
  await retry.press('Enter')
  await expect(page.getByText('Opened /', { exact: true })).toBeVisible()
  expect(requests).toEqual(['/app-assets/containers/0.4.0/frontend/index.js'])
})
