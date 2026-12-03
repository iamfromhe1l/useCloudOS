import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

const baseArtifact = process.env.USECLOUD_FILES_BASE_PACKAGE
test.use({
  trace: 'off',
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
  const password = process.env.USECLOUD_FILES_PASSWORD
  if (password) {
    const login = await request.post('/api/v1/login', {
      data: { username: 'owner', password },
    })
    expect(login.status()).toBe(200)
    await page.context().addCookies((await request.storageState()).cookies)
  }

  async function filesApp(): Promise<FilesApp | undefined> {
    const response = await request.get('/api/v1/apps')
    expect(response.ok()).toBe(true)
    const { applications } = await response.json()
    return applications.find((app: FilesApp) => app.manifest.metadata.id === 'files') as
      FilesApp | undefined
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
      .poll(async () => {
        const app = await filesApp()
        if (publisherRecord && app?.manifest.metadata.version === version) {
          expect(app.trust).toBe('verified')
        }
        return app && app.status === 'running' && app.manifest.metadata.version === version
      })
      .toBe(true)
  }

  try {
    if (publisherRecord) {
      const trust = await request.post('/api/v1/publishers', {
        data: JSON.parse(await readFile(publisherRecord, 'utf8')),
      })
      expect(trust.status()).toBe(204)
    }
    expect(
      await filesApp(),
      'Run on a fresh isolated Core with no existing Files installation',
    ).toBeUndefined()

    await sideload(baseArtifact!, 'Install', '0.3.0')
    await page.goto('/apps/files')
    await expect(page.locator('usecloud-files-v0-3-0')).toBeVisible()

    const name = 'upgrade-proof-' + Date.now() + '.txt'
    const content = 'Files upgrade synthetic payload ' + Date.now()
    await page.getByLabel('Choose files to upload').setInputFiles({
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
    await request.post('/api/v1/logout').catch(() => {})
  }
})
