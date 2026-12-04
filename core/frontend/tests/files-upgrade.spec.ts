import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

const baseArtifact = process.env.USECLOUD_FILES_BASE_PACKAGE
test.use({
  trace: 'off',
  storageState: { cookies: [], origins: [] },
  launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM },
})

interface FilesApp {
  manifest: { metadata: { id: string; version: string } }
  status: string
  trust?: string
}

test('Store sideloads Files 0.3.0 then upgrades to 0.4.0 preserving data', async ({
  page,
  request,
  baseURL,
}, testInfo) => {
  const upgradeArtifact = process.env.USECLOUD_FILES_PACKAGE
  const publisherRecord = process.env.USECLOUD_FILES_PUBLISHER_RECORD
  const screenshots = process.env.USECLOUD_FILES_SCREENSHOT_DIR
  test.skip(
    process.env.USECLOUD_FILES_UPGRADE !== '1' ||
      !baseArtifact ||
      !upgradeArtifact ||
      testInfo.project.name !== 'desktop',
    'Requires a fresh, isolated disposable Debian/systemd Core and both Files packages',
  )
  test.setTimeout(240_000)
  const instance = process.env.USECLOUD_FILES_INSTANCE_ID
  const password = process.env.USECLOUD_FILES_PASSWORD
  const origin = new URL(baseURL ?? 'about:blank')
  expect(
    ['http:', 'https:'].includes(origin.protocol) &&
      ['127.0.0.1', '[::1]'].includes(origin.hostname) &&
      !origin.username &&
      !origin.password &&
      origin.pathname === '/' &&
      !origin.search &&
      !origin.hash,
    'Use an explicit loopback URL for the isolated Store proxy',
  ).toBe(true)
  expect(/^[0-9a-f]{64}$/.test(instance ?? ''), 'Set a fresh isolated instance ID').toBe(true)
  expect(Boolean(password), 'Set the disposable owner password').toBe(true)
  const marker = await request.get('/api/files-acceptance-instance', { maxRedirects: 0 })
  expect(marker.status(), 'The isolated Core proxy must serve the test instance marker').toBe(200)
  expect((await marker.text()) === instance, 'Test instance ID must match the isolated proxy').toBe(
    true,
  )

  async function registry(): Promise<FilesApp[]> {
    const response = await request.get('/api/v1/apps', { maxRedirects: 0 })
    expect(response.ok()).toBe(true)
    const { applications } = await response.json()
    return applications
  }

  async function sideload(artifact: string, action: string, version: string) {
    await page.goto('/store')
    await page.getByRole('button', { name: 'Store options' }).click()
    await page.getByRole('menuitem', { name: 'Install from .usecloud file' }).click()
    await page.getByLabel('Select application package').setInputFiles(artifact)
    const dialog = page.getByRole('dialog', { name: action + ' Files', exact: true })
    await dialog.getByRole('button', { name: 'Confirm and grant requested permissions' }).click()
    await expect(dialog).toBeHidden({ timeout: 45_000 })
    await expect
      .poll(
        async () => {
          const app = (await registry()).find(({ manifest }) => manifest.metadata.id === 'files')
          if (publisherRecord && app?.manifest.metadata.version === version) {
            expect(app.trust).toBe('verified')
          }
          return app && app.status === 'running' && app.manifest.metadata.version === version
        },
        { timeout: 45_000 },
      )
      .toBe(true)
  }

  const login = await request.post('/api/v1/login', {
    data: { username: 'owner', password },
    maxRedirects: 0,
  })
  expect(login.status()).toBe(200)
  const { cookies } = await request.storageState()
  expect(cookies.some(({ name }) => name === 'usecloud_session')).toBe(true)
  try {
    expect(
      (await registry()).length,
      'Run on a fresh isolated Core with an empty app registry',
    ).toBe(0)
    await page.context().addCookies(cookies)
    if (publisherRecord) {
      const trust = await request.post('/api/v1/publishers', {
        data: JSON.parse(await readFile(publisherRecord, 'utf8')),
        maxRedirects: 0,
      })
      expect(trust.status()).toBe(204)
    }
    await sideload(baseArtifact!, 'Install', '0.3.0')
    await page.goto('/apps/files')
    await expect(page.locator('usecloud-files-v0-3-0')).toBeVisible()

    const name = 'upgrade-proof-' + Date.now() + '.txt'
    const content = 'Files upgrade synthetic payload ' + Date.now()
    const upload = page.getByRole('button', { name: 'Upload files', exact: true })
    await expect(upload).toBeEnabled()
    const chooser = page.waitForEvent('filechooser')
    await upload.click()
    await (
      await chooser
    ).setFiles({
      name,
      mimeType: 'text/plain',
      buffer: Buffer.from(content),
    })
    const report = page.getByRole('dialog', { name: 'Upload files', exact: true })
    await expect(report.getByRole('status')).toHaveText('1 of 1 uploaded')
    await report.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible()

    if (screenshots) {
      await mkdir(screenshots, { recursive: true })
      await page.screenshot({ path: join(screenshots, 'files-0.3.0-before-upgrade.png') })
    }

    await sideload(upgradeArtifact!, 'Update', '0.4.0')
    await page.goto('/apps/files')
    await expect(page.locator('usecloud-files-v0-4-0')).toBeVisible()
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible()
    const download = await request.get('/api/apps/files/content?path=' + encodeURIComponent(name))
    expect(download.ok()).toBe(true)
    expect(await download.body()).toEqual(Buffer.from(content))

    const downloadEvent = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Actions for ' + name }).click()
    await page.getByRole('menuitem', { name: 'Download', exact: true }).click()
    const saved = await downloadEvent
    expect(saved.suggestedFilename()).toBe(name)
    expect(await readFile(await saved.path())).toEqual(Buffer.from(content))
    if (screenshots) {
      await page.screenshot({ path: join(screenshots, 'files-0.4.0-after-upgrade.png') })
    }
  } finally {
    await request.post('/api/v1/logout', { maxRedirects: 0 }).catch(() => {})
  }
})
