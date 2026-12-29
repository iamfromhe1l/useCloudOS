import { readFile } from 'node:fs/promises'

import { expect, type Page, type TestInfo } from '@playwright/test'
import { parse } from 'yaml'

import { preparePage } from './helpers'

export async function updateReflow(
  page: Page,
  info: TestInfo,
  theme: 'light' | 'dark',
  root: boolean,
) {
  await preparePage(page, theme)
  const manifest = parse(
    await readFile(
      new URL('../../../apps/containers/manifest/manifest.yaml', import.meta.url),
      'utf8',
    ),
  )
  manifest.metadata.version = '1.0.0'
  const previous = {
    manifest,
    updateSnapshot: 'reviewed',
    status: 'running',
    digest: 'installed',
    trust: 'verified',
    grants: manifest.permissions,
  }
  const candidate = {
    manifest: {
      ...manifest,
      metadata: { ...manifest.metadata, version: '2.0.0' },
      permissions: [...manifest.permissions, 'notifications.send'],
    },
    digest: 'candidate',
    trust: 'unsigned',
  }
  await page.route('**/api/v1/apps', (r) =>
    r.fulfill({ json: { systemApplications: [], applications: [previous] } }),
  )
  await page.route('**/api/v1/catalog', (r) =>
    r.fulfill({ json: { applications: [candidate], source: 'local' } }),
  )
  let release!: () => void
  const hold = new Promise<void>((resolve) => {
    release = resolve
  })
  let posts = 0
  await page.route('**/api/v1/catalog/containers/update?*', async (r) => {
    posts++
    await hold
    await r.fulfill({ status: 503, json: { error: { code: 'UNKNOWN' } } })
  })
  await page.goto('/store')
  if (root) {
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  }
  const trigger = page.getByRole('button', { name: 'Update', exact: true })
  await trigger.press('Enter')
  const dialog = page.getByRole('dialog')
  const scroll = dialog.getByRole('region', { name: 'Package review' })
  const button = (name: string) => dialog.getByRole('button', { name, exact: true })
  const confirm = button('Confirm and grant requested permissions')
  const check = button('Check update outcome')
  const shot = async (state: string) => {
    await expect(dialog).toBeInViewport({ ratio: 1 })
    await expect
      .poll(() => scroll.evaluate((e) => e.clientHeight > 0 && e.scrollWidth <= e.clientWidth + 1))
      .toBe(true)
    await expect(button(state === 'unknown' ? 'Close' : 'Cancel')).toBeInViewport({ ratio: 1 })
    if (state === 'pending' || state === 'unknown') await expect(check).toBeInViewport({ ratio: 1 })
    await page.screenshot({
      path: info.outputPath(theme + '-' + state + '.png'),
      animations: 'disabled',
    })
  }
  await expect(confirm).toBeEnabled()
  await shot('consent')
  await confirm.focus()
  await expect(confirm).toBeInViewport({ ratio: 1 })
  await shot('permissions')
  await confirm.press('Enter')
  await expect(dialog.getByText('Updating application…', { exact: true })).toBeInViewport()
  await shot('pending')
  release()
  await expect(dialog.getByText('Outcome unconfirmed', { exact: true })).toBeInViewport()
  await shot('unknown')
  await check.focus()
  await page.keyboard.press('Tab')
  await expect(button('Close')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(trigger).toBeFocused()
  expect(posts).toBe(1)
}
