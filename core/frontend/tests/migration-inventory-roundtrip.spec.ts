import { readFile } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { parse } from 'yaml'

import { openShellApplication } from './compact-shell-fixture'
import { assertShellGeometry, preparePage } from './helpers'

const systemApplications = [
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
  {
    id: 'store',
    name: 'Store',
    route: '/store',
    icon: 'apps',
    colorRole: 'tertiary',
    desktop: true,
    dock: true,
  },
]

async function manifest(path: string) {
  return parse(await readFile(new URL('../../../' + path, import.meta.url), 'utf8'))
}

function installed(appManifest: Awaited<ReturnType<typeof manifest>>) {
  return {
    manifest: appManifest,
    status: 'running',
    trust: 'verified',
    digest: 'synthetic-private-digest',
    grants: ['synthetic-private-grant'],
    lastError: 'synthetic-private-error',
  }
}

async function readOnlyFixture(page: Page, baseURL: string | undefined, theme: string) {
  const unexpected: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== baseURL || request.method() !== 'GET')
      unexpected.push(request.method() + ' ' + request.url())
  })
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (
      url.origin === baseURL &&
      !url.pathname.startsWith('/api/') &&
      route.request().method() === 'GET'
    )
      return route.continue()
    unexpected.push('unhandled ' + route.request().method() + ' ' + url.pathname)
    return route.abort()
  })
  await preparePage(page, theme)
  return unexpected
}

test('migration rehearsal transfers only the actual exported local inventory between independent browser contexts', async ({
  browser,
  baseURL,
}, info) => {
  test.skip(!['compact', 'desktop'].includes(info.project.name))
  test.setTimeout(60_000)
  const theme = info.project.name === 'compact' ? 'light' : 'dark'
  const viewport =
    info.project.name === 'compact' ? { width: 390, height: 844 } : { width: 1440, height: 900 }
  const [containers, files, backup, hello] = await Promise.all([
    manifest('apps/containers/manifest/manifest.yaml'),
    manifest('apps/files/manifest/manifest.yaml'),
    manifest('apps/backup/manifest/manifest.yaml'),
    manifest('examples/hello-app/manifest.yaml'),
  ])
  const oldFiles = { ...files, metadata: { ...files.metadata, version: '0.4.0' } }
  const source = await browser.newContext({ baseURL, viewport, acceptDownloads: true })
  const target = await browser.newContext({ baseURL, viewport, acceptDownloads: true })
  try {
    const old = await source.newPage()
    const next = await target.newPage()
    const [oldUnexpected, newUnexpected] = await Promise.all([
      readOnlyFixture(old, baseURL, theme),
      readOnlyFixture(next, baseURL, theme),
    ])
    await old.route('**/api/v1/apps', (route) =>
      route.fulfill({
        json: {
          applications: [containers, oldFiles, backup, hello].map(installed),
          systemApplications,
        },
      }),
    )
    await next.route('**/api/v1/apps', (route) =>
      route.fulfill({
        json: { applications: [containers, files].map(installed), systemApplications },
      }),
    )
    await next.route('**/api/v1/catalog', (route) =>
      route.fulfill({
        json: {
          applications: [containers, files, backup].map((manifest) => ({
            manifest,
            trust: 'unsigned',
            digest: 'fixture-' + manifest.metadata.id,
          })),
          source: 'local',
        },
      }),
    )
    await old.goto('/')
    await openShellApplication(old, 'Settings')
    await old.getByRole('tab', { name: 'Apps', exact: true }).click()
    await old.getByRole('link', { name: 'Prepare migration checklist' }).click()
    const download = old.getByRole('button', { name: 'Download application inventory' })
    await expect(download).toBeEnabled()
    await download.scrollIntoViewIfNeeded()
    await old.screenshot({ path: info.outputPath('source-inventory.png'), animations: 'disabled' })
    const pending = old.waitForEvent('download')
    await download.click()
    const exported = await pending
    expect(exported.suggestedFilename()).toBe('usecloudos-app-inventory.json')
    const file = info.outputPath(exported.suggestedFilename())
    await exported.saveAs(file)
    const bytes = await readFile(file)
    expect(JSON.parse(bytes.toString())).toEqual({
      applications: [containers, oldFiles, backup, hello].map(({ metadata }) => ({
        id: metadata.id,
        name: metadata.name,
        version: metadata.version,
      })),
    })
    expect(bytes.toString()).not.toContain('synthetic-private')
    await next.goto('/store')
    await next.getByRole('button', { name: 'Store options' }).click()
    await next.getByRole('menuitem', { name: 'Review application inventory' }).click()
    const review = next.getByRole('region', { name: 'Migration inventory review' })
    const choose = review.getByRole('button', { name: 'Choose inventory file' })
    const chooserPromise = next.waitForEvent('filechooser')
    await choose.click()
    await (await chooserPromise).setFiles(file)
    await expect(review.getByRole('status')).toContainText('2 installed · 2 not installed')
    await expect(
      review.getByRole('group', { name: 'Containers' }).getByText('Installed · same version'),
    ).toBeVisible()
    const changed = review.getByRole('group', { name: 'Files' })
    await expect(changed.getByText('Installed · different version')).toBeVisible()
    await expect(changed.getByText('Inventory version: 0.4.0')).toBeVisible()
    await expect(changed.getByText('Installed version: ' + files.metadata.version)).toBeVisible()
    const missing = review.getByRole('group', { name: 'Backup' })
    await expect(missing.getByText('Not installed')).toBeVisible()
    const absent = review.getByRole('group', { name: 'Hello' })
    await expect(absent.getByText('Not installed')).toBeVisible()
    await expect(absent.getByText('Not offered in the current catalog.')).toBeVisible()
    await expect(absent.getByRole('button')).toHaveCount(0)
    await expect(review.getByText(/does not confirm compatibility/)).toBeVisible()
    await assertShellGeometry(next)
    expect(
      (await new AxeBuilder({ page: next }).analyze()).violations.filter((v) =>
        ['critical', 'serious'].includes(v.impact ?? ''),
      ),
    ).toEqual([])
    await missing.scrollIntoViewIfNeeded()
    await next.screenshot({
      path: info.outputPath('target-comparison.png'),
      animations: 'disabled',
    })
    const reviewBackup = missing.getByRole('button', { name: 'Review Backup in Store' })
    await reviewBackup.focus()
    await next.keyboard.press('Enter')
    const back = next.getByRole('button', { name: 'Back to migration review' })
    await expect(back).toBeFocused()
    await expect(next.getByRole('heading', { name: 'Requested access', exact: true })).toBeVisible()
    await next.keyboard.press('Enter')
    await expect(reviewBackup).toBeFocused()
    await expect(review.getByRole('status')).toContainText('2 installed · 2 not installed')
    expect(oldUnexpected).toEqual([])
    expect(newUnexpected).toEqual([])
  } finally {
    await Promise.all([source.close(), target.close()])
  }
})
