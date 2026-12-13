import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

import { expect, test } from '@playwright/test'

import { closeOwnerSession, signInAtStore } from './ds3-owner'

const phase = process.env.USECLOUD_DS3_FILES_PHASE
const origin = process.env.USECLOUD_DS3_FILES_ORIGIN

test.use({
  baseURL: origin,
  trace: 'off',
  screenshot: 'off',
  video: 'off',
  storageState: { cookies: [], origins: [] },
  launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM },
})

const permissions = [
  'background.run',
  'notifications.send',
  'storage.shared.read',
  'storage.shared.write',
]
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
const payloads = [
  { name: 'retained.txt', bytes: Buffer.from('DS3 synthetic Files retained payload\n') },
  { name: 'candidate.txt', bytes: Buffer.from('DS3 synthetic Files candidate write payload\n') },
]

interface FilesApplication {
  manifest: {
    metadata: { id: string; version: string }
    frontend: { element: string }
    permissions: string[]
  }
  status: string
  trust: string
  digest: string
  publisherKey: string
  publisherRevoked?: boolean
  grants: string[]
  effectivePermissions: string[]
}

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error('Missing disposable fixture input: ' + name)
  return value
}

function expectedDigest(name: string) {
  const value = required(name)
  if (!/^[0-9a-f]{64}$/.test(value)) throw new Error('Expected lowercase SHA256: ' + name)
  return value
}

test('DS3 signed Files lifecycle on disposable Core', async ({ page }, info) => {
  const request = page.request
  test.skip(!phase || info.project.name !== 'desktop', 'Explicit disposable Files lifecycle phase')
  test.setTimeout(240_000)
  if (!['clean', 'update', 'verify-clean', 'verify-update'].includes(phase!))
    throw new Error('Unknown disposable Files lifecycle phase')
  const url = new URL(required('USECLOUD_DS3_FILES_ORIGIN'))
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !['127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new Error('Use the disposable loopback Core proxy only')
  const instance = required('USECLOUD_DS3_FILES_INSTANCE_ID')
  if (!/^[0-9a-f]{64}$/.test(instance)) throw new Error('Invalid disposable instance identity')
  const marker = await request.get('/api/files-acceptance-instance', { maxRedirects: 0 })
  if (marker.status() !== 200 || (await marker.text()) !== instance)
    throw new Error('Disposable Core identity mismatch; no fixture operations performed')

  const nextDigest = expectedDigest('USECLOUD_DS3_FILES_NEXT_SHA256')
  const publisherKey = expectedDigest('USECLOUD_DS3_FILES_PUBLISHER_KEY')
  const update = phase!.endsWith('update')
  const verify = phase!.startsWith('verify-')
  const folder = 'DS3 Files ' + (update ? 'update' : 'clean') + ' fixture'

  async function registry(): Promise<FilesApplication[]> {
    const response = await request.get('/api/v1/apps', { maxRedirects: 0 })
    expect(response.status()).toBe(200)
    return (await response.json()).applications
  }

  async function expectInstalled(version: string, digest: string) {
    let installed: FilesApplication | undefined
    await expect
      .poll(
        async () => {
          installed = (await registry()).find((app) => app.manifest.metadata.id === 'files')
          return installed?.status === 'running' && installed.manifest.metadata.version === version
        },
        { timeout: 45_000 },
      )
      .toBe(true)
    expect(installed!.trust).toBe('verified')
    expect(installed!.publisherRevoked ?? false).toBe(false)
    expect(installed!.publisherKey).toBe(publisherKey)
    expect(installed!.digest).toBe(digest)
    expect(installed!.manifest.frontend.element).toBe(
      'usecloud-files-v' + version.replaceAll('.', '-'),
    )
    expect([...installed!.manifest.permissions].sort()).toEqual(permissions)
    expect([...installed!.grants].sort()).toEqual(permissions)
    expect([...installed!.effectivePermissions].sort()).toEqual(permissions)
  }

  async function sideload(
    artifact: string,
    digest: string,
    action: 'Install' | 'Update',
    version: string,
  ) {
    expect(sha256(await readFile(artifact))).toBe(digest)
    await page.goto('/store')
    await page.getByRole('button', { name: 'Store options' }).click()
    await page.getByRole('menuitem', { name: 'Install from .usecloud file' }).click()
    await page.getByLabel('Select application package').setInputFiles(artifact)
    const dialog = page.getByRole('dialog', { name: action + ' Files', exact: true })
    await expect(dialog.getByText(/Verified publisher/)).toBeVisible()
    await expect(
      dialog.getByText(
        action === 'Update'
          ? /Target version 0\.6\.0/
          : new RegExp('Version ' + version.replaceAll('.', '\\.')),
      ),
    ).toBeVisible()
    await dialog.getByRole('button', { name: 'Confirm and grant requested permissions' }).click()
    if (action === 'Update') {
      await expect(
        dialog.getByText('Update complete. Installed version ' + version + '.', { exact: true }),
      ).toBeVisible({ timeout: 45_000 })
      await dialog.getByRole('button', { name: 'Close', exact: true }).click()
    }
    await expect(dialog).toBeHidden({ timeout: 45_000 })
    await expectInstalled(version, digest)
  }

  async function openFiles(version: string) {
    await page.goto('/apps/files')
    await expect(page.locator('usecloud-files-v' + version.replaceAll('.', '-'))).toBeVisible()
  }

  async function openFolder() {
    await page.getByRole('button', { name: folder, exact: true }).click()
    await expect(page.getByRole('button', { name: 'Upload files', exact: true })).toBeEnabled()
  }

  async function upload(payload: (typeof payloads)[number]) {
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Upload files', exact: true }).click()
    await (
      await chooser
    ).setFiles({ name: payload.name, mimeType: 'text/plain', buffer: payload.bytes })
    const dialog = page.getByRole('dialog', { name: 'Upload files', exact: true })
    await expect(dialog.getByRole('status')).toHaveText('1 of 1 uploaded')
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(page.getByRole('button', { name: payload.name, exact: true })).toBeVisible()
  }

  async function checkPayload(payload: (typeof payloads)[number]) {
    await expect(page.getByRole('button', { name: payload.name, exact: true })).toBeVisible()
    const response = await request.get(
      '/api/apps/files/content?' +
        new URLSearchParams({
          path: folder + '/' + payload.name,
        }),
      { maxRedirects: 0 },
    )
    expect(response.status()).toBe(200)
    expect(sha256(await response.body())).toBe(sha256(payload.bytes))
    const event = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Actions for ' + payload.name }).click()
    await page.getByRole('menuitem', { name: 'Download', exact: true }).click()
    const download = await event
    expect(download.suggestedFilename()).toBe(payload.name)
    expect(sha256(await readFile(await download.path()))).toBe(sha256(payload.bytes))
  }

  async function candidateView() {
    await openFiles('0.6.0')
    await openFolder()
    const view = page.getByRole('button', { name: 'View', exact: true })
    await view.click()
    await page.getByRole('menuitemradio', { name: 'Grid', exact: true }).click()
    for (const payload of payloads)
      await expect(page.getByRole('button', { name: payload.name, exact: true })).toBeVisible()
    await view.click()
    await page.getByRole('menuitemradio', { name: 'List', exact: true }).click()
    for (const payload of payloads) await checkPayload(payload)
    await expectInstalled('0.6.0', nextDigest)
  }

  let failed = false
  try {
    await signInAtStore(page, url, required('USECLOUD_DS3_FILES_PASSWORD'))
    if (verify) {
      // Orchestrator restarts the disposable service before this separate invocation.
      await candidateView()
      return
    }
    const initial = await registry()
    expect(
      Array.isArray(initial) && initial.length === 0,
      'Expected an empty installed app registry',
    ).toBe(true)
    const next = required('USECLOUD_DS3_FILES_NEXT_PACKAGE')
    // Validate the candidate before any old version is installed.
    expect(sha256(await readFile(next))).toBe(nextDigest)
    if (update) {
      const old = required('USECLOUD_DS3_FILES_BASE_PACKAGE')
      const oldDigest = expectedDigest('USECLOUD_DS3_FILES_BASE_SHA256')
      expect(oldDigest).not.toBe(nextDigest)
      await sideload(old, oldDigest, 'Install', '0.4.0')
      await openFiles('0.4.0')
    } else {
      await sideload(next, nextDigest, 'Install', '0.6.0')
      await openFiles('0.6.0')
    }
    // Never overwrite a preexisting file or folder, even inside a fixture.
    await expect(page.getByRole('button', { name: folder, exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: 'New folder', exact: true }).click()
    await page.getByLabel('Folder name').fill(folder)
    await page.getByRole('button', { name: 'Create', exact: true }).click()
    await openFolder()
    await upload(payloads[0]!)
    await checkPayload(payloads[0]!)
    if (update) {
      await sideload(next, nextDigest, 'Update', '0.6.0')
      await openFiles('0.6.0')
      await openFolder()
      await checkPayload(payloads[0]!)
    }
    await upload(payloads[1]!)
    await candidateView()
  } catch (error) {
    failed = true
    throw error
  } finally {
    await closeOwnerSession(page, failed)
  }
})
