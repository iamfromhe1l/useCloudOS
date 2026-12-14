import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

import {
  assertCoreBuild,
  assertFamilyConsent,
  assertRetainedPermissions,
  assertSharedPermissions,
  pairedRegistryEntry,
  readFilesRegistry,
} from './files-upgrade-assertions'
import {
  pairedCoreBuild,
  pairedFilesArtifacts,
  selectFilesUpgradePair,
  selectsExplicitPair,
  sha256,
} from './files-upgrade-inputs'

const baseArtifact = process.env.USECLOUD_FILES_BASE_PACKAGE
const explicitPair = selectsExplicitPair(process.env)
test.use({
  trace: 'off',
  storageState: { cookies: [], origins: [] },
  launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM },
})

const scenario = explicitPair
  ? 'Store paired QA upgrades Files 0.6.0 to 0.7.0 with explicit consent'
  : 'Store sideloads Files 0.3.0 then upgrades to 0.4.0 preserving data'

test(scenario, async ({ page, request, baseURL }, testInfo) => {
  const upgradeArtifact = process.env.USECLOUD_FILES_PACKAGE
  const publisherRecord = process.env.USECLOUD_FILES_PUBLISHER_RECORD
  const screenshots = process.env.USECLOUD_FILES_SCREENSHOT_DIR
  test.skip(
    process.env.USECLOUD_FILES_UPGRADE !== '1' ||
      (!explicitPair && (!baseArtifact || !upgradeArtifact)) ||
      testInfo.project.name !== 'desktop',
    'Requires a fresh, isolated disposable Debian/systemd Core and both Files packages',
  )
  test.setTimeout(240_000)
  const pair = selectFilesUpgradePair(process.env)
  const pinned = pair.paired ? await pairedFilesArtifacts(process.env) : undefined
  const expectedCore = pinned ? pairedCoreBuild(process.env) : undefined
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

  if (expectedCore) await assertCoreBuild(request, expectedCore)

  const registry = () => readFilesRegistry(request)
  const installed = async () =>
    (await registry()).find(({ manifest }) => manifest.metadata.id === 'files')
  async function review(
    artifact: string | { name: string; mimeType: string; buffer: Buffer },
    action: string,
    version: string,
  ) {
    await page.goto('/store')
    await page.getByRole('button', { name: 'Store options' }).click()
    await page.getByRole('menuitem', { name: 'Install from .usecloud file' }).click()
    await page.getByLabel('Select application package').setInputFiles(artifact)
    const dialog = page.getByRole('dialog', { name: action + ' Files', exact: true })
    const confirm = dialog.getByRole('button', {
      name: 'Confirm and grant requested permissions',
    })
    await expect(confirm).toBeEnabled()
    if (pinned) {
      const versionText =
        action === 'Update'
          ? 'Installed version ' + pair.base + ' · Target version ' + version + '.'
          : 'Version ' + version + ' · native.'
      await expect(dialog.getByText(versionText, { exact: false })).toBeVisible()
      await expect(dialog.getByText(/Verified publisher/)).toBeVisible()
      await dialog.getByText('Publisher and integrity details', { exact: true }).click()
      await expect(dialog.getByText(pinned.publisherKey, { exact: true })).toBeVisible()
      await assertFamilyConsent(dialog, action === 'Update')
      if (action === 'Update')
        pairedRegistryEntry(await installed(), pair.base, pinned.base.digest, pinned.publisherKey)
    }
    return { dialog, confirm }
  }
  async function sideload(
    artifact: string | { name: string; mimeType: string; buffer: Buffer },
    action: string,
    version: string,
  ) {
    const { dialog, confirm } = await review(artifact, action, version)
    await confirm.click()
    if (pair.paired && action === 'Update') {
      await expect(
        dialog
          .getByRole('status')
          .filter({ hasText: 'Update complete. Installed version ' + version + '.' }),
      ).toBeVisible({ timeout: 45_000 })
      await dialog.getByRole('button', { name: 'Close', exact: true }).click()
    }
    await expect(dialog).toBeHidden({ timeout: 45_000 })
    await expect
      .poll(
        async () => {
          const app = await installed()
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
        data: pinned?.publisherRecord ?? JSON.parse(await readFile(publisherRecord, 'utf8')),
        maxRedirects: 0,
      })
      expect(trust.status()).toBe(204)
    }
    await sideload(pinned?.base.file ?? baseArtifact!, 'Install', pair.base)
    const before = pinned
      ? pairedRegistryEntry(await installed(), pair.base, pinned.base.digest, pinned.publisherKey)
      : undefined
    if (before) assertSharedPermissions(before)
    await page.goto('/apps/files')
    await expect(page.locator('usecloud-files-v' + pair.base.replaceAll('.', '-'))).toBeVisible()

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

    const contentURL = '/api/apps/files/content?path=' + encodeURIComponent(name)
    async function verifyContent() {
      const download = await request.get(contentURL, { maxRedirects: 0 })
      expect(download.ok()).toBe(true)
      const bytes = await download.body()
      expect(bytes).toEqual(Buffer.from(content))
      return sha256(bytes)
    }
    const beforeHash = pinned ? await verifyContent() : undefined
    if (screenshots) {
      await mkdir(screenshots, { recursive: true })
      await page.screenshot({
        path: join(screenshots, 'files-' + pair.base + '-before-upgrade.png'),
      })
    }

    let submissions = 0
    if (pinned && before) {
      page.on('request', (req) => {
        if (req.method() === 'POST' && new URL(req.url()).pathname === '/api/v1/apps/update')
          submissions++
      })
      const { dialog } = await review(pinned.target.file, 'Update', pair.target)
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
      await expect(dialog).toBeHidden()
      const cancelled = pairedRegistryEntry(
        await installed(),
        pair.base,
        pinned.base.digest,
        pinned.publisherKey,
      )
      expect(cancelled.grants).toEqual(before.grants)
      expect(cancelled.effectivePermissions).toEqual(before.effectivePermissions)
      expect(cancelled.updateSnapshot).toBe(before.updateSnapshot)
      expect(await verifyContent()).toBe(beforeHash)
      expect(submissions).toBe(0)
      await page.goto('/apps/files')
      await expect(page.locator('usecloud-files-v' + pair.base.replaceAll('.', '-'))).toBeVisible()
      await expect(page.getByRole('button', { name, exact: true })).toBeVisible()
    }
    await sideload(pinned?.target.file ?? upgradeArtifact!, 'Update', pair.target)
    if (pinned && before) {
      const after = pairedRegistryEntry(
        await installed(),
        pair.target,
        pinned.target.digest,
        pinned.publisherKey,
      )
      assertRetainedPermissions(before, after)
      expect(await verifyContent()).toBe(beforeHash)
      expect(submissions).toBe(1)
    }
    await page.goto('/apps/files')
    await expect(page.locator('usecloud-files-v' + pair.target.replaceAll('.', '-'))).toBeVisible()
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible()
    await verifyContent()

    const downloadEvent = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Actions for ' + name }).click()
    await page.getByRole('menuitem', { name: 'Download', exact: true }).click()
    const saved = await downloadEvent
    expect(saved.suggestedFilename()).toBe(name)
    expect(await readFile(await saved.path())).toEqual(Buffer.from(content))
    if (screenshots) {
      await page.screenshot({
        path: join(screenshots, 'files-' + pair.target + '-after-upgrade.png'),
      })
    }
  } finally {
    await request.post('/api/v1/logout', { maxRedirects: 0 }).catch(() => {})
  }
})
