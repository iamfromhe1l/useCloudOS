// Adapted from exact candidate core/frontend/tests/backup-store-upgrade.spec.ts.
// Run only on an explicitly authorized, disposable guest with a fresh registry,
// synthetic owner, and a separately provisioned instance marker.
// The existing archive-only workflow MUST NOT invoke this spec.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'

import { expect, test } from '@playwright/test'

import { closeOwnerSession, signInAtStore } from './ds3-owner'

const update = process.env.USECLOUD_DS3_BACKUP_PHASE === 'update'
test.use({
  baseURL: process.env.USECLOUD_DS3_BACKUP_ORIGIN,
  trace: 'off',
  video: 'off',
  screenshot: 'off',
  acceptDownloads: true,
})
test(
  update
    ? 'signed Backup update preserves plan, grants and restored bytes'
    : 'clean signed Backup installs and restores synthetic bytes',
  async ({ page, baseURL }) => {
    test.setTimeout(240_000)
    const origin = new URL(baseURL ?? 'about:blank')
    expect(
      origin.origin === baseURL?.replace(/\/$/, '') &&
        ['http:', 'https:'].includes(origin.protocol) &&
        origin.hostname === '127.0.0.1' &&
        !origin.username &&
        !origin.password,
    ).toBe(true)
    const instance = process.env.USECLOUD_DS3_BACKUP_INSTANCE_ID ?? ''
    if (!/^[0-9a-f]{64}$/.test(instance)) throw new Error('Invalid instance identity')
    const marker = await page.request.get('/api/files-acceptance-instance', { maxRedirects: 0 })
    expect(marker.status()).toBe(200)
    if ((await marker.text()) !== instance) throw new Error('Disposable instance mismatch')
    const payload = process.env.USECLOUD_DS3_PAYLOAD
    expect(Boolean(payload)).toBe(true)
    if (!payload) throw new Error('Provide the exact artifact payload')
    const publicRecord = JSON.parse(
      await readFile(join(payload, 'evidence/test-public.json'), 'utf8'),
    )
    const digests = await readFile(join(payload, 'evidence/signed.sha256'), 'utf8')
    const artifact = (version: string) =>
      join(payload, 'packages', 'backup-' + version + '.usecloud')
    const key = process.env.USECLOUD_DS3_BACKUP_PUBLISHER_KEY ?? ''
    expect(key).toMatch(/^[0-9a-f]{64}$/)
    expect(publicRecord.keyId).toBe(key)
    const hashes = new Map<string, string>()
    for (const version of update ? ['0.15.0', '0.16.0'] : ['0.16.0']) {
      const file = artifact(version)
      const actual = createHash('sha256')
        .update(await readFile(file))
        .digest('hex')
      const expected =
        version === '0.16.0'
          ? process.env.USECLOUD_DS3_BACKUP_NEXT_SHA256
          : process.env.USECLOUD_DS3_BACKUP_BASE_SHA256
      expect(actual).toBe(expected)
      hashes.set(version, actual)
      expect(digests.split('\n')).toContain(actual + '  ' + basename(file))
    }
    // Do not insert cookies, auto-enroll a publisher, or switch development trust.
    // Normal authenticated guest setup must already have enrolled the local test key.
    const password = process.env.USECLOUD_DS3_BACKUP_PASSWORD
    if (!password) throw new Error('Missing disposable owner password')
    const registry = async () => {
      const response = await page.request.get('/api/v1/apps', { maxRedirects: 0 })
      expect(response.ok()).toBe(true)
      return (await response.json()).applications as {
        manifest: { metadata: { id: string; version: string }; permissions: string[] }
        status: string
        trust: string
        grants: string[]
        effectivePermissions: string[]
        publisherKey: string
        publisherRevoked?: boolean
        digest: string
      }[]
    }
    const installed = async () =>
      (await registry()).find((app) => app.manifest.metadata.id === 'backup')
    const install = async (action: 'Install' | 'Update', version: string) => {
      await page.goto('/store')
      await page.getByRole('button', { name: 'Store options' }).click()
      await page.getByRole('menuitem', { name: 'Install from .usecloud file' }).click()
      await page.getByLabel('Select application package').setInputFiles(artifact(version))
      const dialog = page.getByRole('dialog', { name: action + ' Backup', exact: true })
      await expect(
        dialog.getByText('Verified publisher · DS3 qualification test only', { exact: true }),
      ).toBeVisible()
      await dialog.getByText('Publisher and integrity details', { exact: true }).click()
      await expect(dialog.getByText(publicRecord.keyId, { exact: true })).toBeVisible()
      if (action === 'Update') {
        await expect(
          dialog.getByText(/Installed version 0\.15\.0 · Target version 0\.16\.0/),
        ).toBeVisible()
        await expect(dialog.getByText(/NEW access/)).toHaveCount(0)
      }
      if (action === 'Install')
        await expect(dialog.getByText('Version ' + version + ' ·')).toBeVisible()
      await dialog.getByRole('button', { name: 'Confirm and grant requested permissions' }).click()
      await expect
        .poll(
          async () => {
            const app = await installed()
            return (
              app && {
                version: app.manifest.metadata.version,
                status: app.status,
                trust: app.trust,
              }
            )
          },
          { timeout: 45_000 },
        )
        .toEqual({ version, status: 'running', trust: 'verified' })
      const record = await installed()
      expect(record?.publisherKey).toBe(key)
      expect(record?.publisherRevoked ?? false).toBe(false)
      expect(record?.digest).toBe(hashes.get(version))
      for (const list of [
        record?.manifest.permissions,
        record?.grants,
        record?.effectivePermissions,
      ]) {
        expect(list?.slice().sort()).toEqual(['background.run', 'storage.shared.read'])
      }
      if (action === 'Update') {
        await expect(dialog.getByText('Update complete. Installed version 0.16.0.')).toBeVisible()
        await dialog.getByRole('button', { name: 'Close', exact: true }).click()
      }
      await expect(dialog).toBeHidden()
      await page.goto('/apps/backup')
      await expect(page.locator('usecloud-backup-v' + version.replaceAll('.', '-'))).toBeVisible()
    }
    const tab = (name: string) => page.getByRole('button', { name, exact: true }).click()
    const plans = async () => {
      const response = await page.request.get('/api/apps/backup/state?plans=1')
      expect(response.ok()).toBe(true)
      return (await response.json()).plans as { id: string; name: string; source: string }[]
    }
    const history = async (id: string) => {
      const response = await page.request.get(
        '/api/apps/backup/state?plan=' + encodeURIComponent(id),
      )
      expect(response.ok()).toBe(true)
      const { source, sourceKind, destination, jobs, trials, schedule } = await response.json()
      return { source, sourceKind, destination, jobs, trials, schedule }
    }
    const restored = async (snapshot: string) => {
      await tab('Restore')
      await page.getByLabel('Backup date').selectOption(snapshot)
      const pending = page.waitForEvent('download', { timeout: 30_000 })
      await page.getByRole('link', { name: 'Download restored file', exact: true }).click()
      return readFile(await (await pending).path())
    }

    let failed = false
    try {
      await signInAtStore(page, origin, password).catch(() => {
        throw new Error('Disposable Store sign-in failed')
      })
      const initial = await registry()
      expect(
        Array.isArray(initial) && initial.length === 0,
        'Expected an empty installed app registry',
      ).toBe(true)
      await install('Install', update ? '0.15.0' : '0.16.0')
      expect(await plans()).toEqual([])
      await page.getByLabel('Plan name (optional)').fill('DS3 synthetic file plan')
      await page.getByLabel('File path within shared storage').fill('upgrade-file.txt')
      await tab('Save backup plan')
      await tab('Back up now')
      await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible({
        timeout: 45_000,
      })
      const before = await plans()
      expect(before).toHaveLength(1)
      expect(before[0]).toMatchObject({
        name: 'DS3 synthetic file plan',
        source: 'upgrade-file.txt',
      })
      const state = await history(before[0]!.id)
      const successful = state.jobs.filter(
        (job: { kind: string; status: string; snapshot?: string }) =>
          job.kind === 'backup' && job.status === 'succeeded' && job.snapshot,
      )
      expect(successful).toHaveLength(1)
      const snapshot = successful[0].snapshot as string
      const oldBytes = await restored(snapshot)
      expect(oldBytes).toEqual(Buffer.from('Upgrade file fixture'))
      if (!update) return
      const old = await installed()
      expect(old).toBeDefined()
      await install('Update', '0.16.0')
      expect(await plans()).toEqual(before)
      expect(await history(before[0]!.id)).toEqual(state)
      expect((await installed())?.grants.slice().sort()).toEqual(old!.grants.slice().sort())
      expect(await restored(snapshot)).toEqual(oldBytes)
    } catch (error) {
      failed = true
      throw error
    } finally {
      await closeOwnerSession(page, failed)
    }
  },
)
