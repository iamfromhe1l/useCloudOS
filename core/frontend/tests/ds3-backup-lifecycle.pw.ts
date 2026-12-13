// Adapted from exact candidate core/frontend/tests/backup-store-upgrade.spec.ts.
// Run only on an explicitly authorized, disposable guest with a fresh registry,
// synthetic owner, and a separately provisioned instance marker.
// The existing archive-only workflow MUST NOT invoke this spec.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { open, readFile, realpath, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

import { expect, test } from '@playwright/test'

import { closeOwnerSession, signInAtStore } from './ds3-owner'

const phase = process.env.USECLOUD_DS3_BACKUP_PHASE ?? ''
const localMarker = '/run/usecloud-ds3-acceptance-instance'
const update = phase.endsWith('update')
const verify = phase.startsWith('verify-')
const original = Buffer.from('Upgrade file fixture')
const changed = Buffer.from('Changed file fixture')
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

async function trusted(path: string) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const st = await file.stat()
    if (!st.isFile() || st.uid !== 0 || st.mode & 0o022 || st.size > 1024)
      throw new Error('Untrusted fixture record')
    return (await file.readFile('utf8')).trim()
  } finally {
    await file.close()
  }
}

function property(unit: string, name: string) {
  return execFileSync('/usr/bin/systemctl', ['show', unit, '--value', '-p', name], {
    encoding: 'utf8',
    timeout: 3000,
  }).trim()
}

async function confirmRoot(instance: string, shared: string) {
  const app = 'usecloud-app-backup.service'
  const core = 'cloud-core.service'
  const id = property(core, 'InvocationID')
  if (
    !/^[a-f0-9]{32}$/.test(id) ||
    property(core, 'ActiveState') !== 'active' ||
    property(app, 'ActiveState') !== 'active' ||
    property(app, 'ReadOnlyPaths') !== shared ||
    (await trusted(localMarker)) !== instance ||
    (await trusted('/run/ds3-backup-binding')) !== [instance, id, shared].join(' ')
  )
    throw new Error('Unconfirmed active Backup root')
}

async function sourceFile(path: string, mutate: boolean, instance: string) {
  if ((await realpath(path)) !== path) throw new Error('Unexpected fixture path')
  await confirmRoot(instance, dirname(path))
  const mode = mutate ? constants.O_RDWR : constants.O_RDONLY
  const file = await open(path, constants.O_NOFOLLOW | mode)
  try {
    const stat = await file.stat()
    if (!stat.isFile() || stat.nlink !== 1 || stat.size !== original.length)
      throw new Error('Invalid fixture')
    if (mutate) {
      expect((await file.readFile()).equals(original)).toBe(true)
      await confirmRoot(instance, dirname(path))
      expect((await file.write(changed, 0, changed.length, 0)).bytesWritten).toBe(changed.length)
      await file.sync()
    }
    expect((await readFile(path)).equals(changed)).toBe(true)
  } finally {
    await file.close()
  }
}

test(
  phase + ' signed Backup preserves plan, history, snapshot identity and original restored bytes',
  async ({ page, baseURL }) => {
    test.setTimeout(240_000)
    if (!baseURL || !/^https?:\/\/127\.0\.0\.1(:[0-9]+)?\/?$/.test(baseURL))
      throw new Error('Expected guest loopback')
    const origin = new URL(baseURL)
    const instance = process.env.USECLOUD_DS3_BACKUP_INSTANCE_ID ?? ''
    if (!/^[0-9a-f]{64}$/.test(instance)) throw new Error('Invalid instance identity')
    const marker = await page.request.get('/api/files-acceptance-instance', { maxRedirects: 0 })
    expect(marker.status()).toBe(200)
    if ((await marker.text()) !== instance || (await trusted(localMarker)) !== instance)
      throw new Error('Disposable instance mismatch')
    const payload = process.env.USECLOUD_DS3_PAYLOAD
    if (!payload) throw new Error('Provide the exact artifact payload')
    const evidence = join(payload, 'evidence')
    const publicRecord = JSON.parse(await readFile(join(evidence, 'test-public.json'), 'utf8'))
    const digests = await readFile(join(evidence, 'signed.sha256'), 'utf8')
    const artifact = (version: string) =>
      join(payload, 'packages', 'backup-' + version + '.usecloud')
    const key = process.env.USECLOUD_DS3_BACKUP_PUBLISHER_KEY ?? ''
    expect(key).toMatch(/^[0-9a-f]{64}$/)
    expect(publicRecord.keyId).toBe(key)
    const hashes = new Map<string, string>()
    for (const version of update ? ['0.15.0', '0.16.0'] : ['0.16.0']) {
      const file = artifact(version)
      const bytes = await readFile(file)
      const actual = createHash('sha256').update(bytes).digest('hex')
      const lane = version === '0.16.0' ? 'NEXT' : 'BASE'
      expect(actual).toBe(process.env['USECLOUD_DS3_BACKUP_' + lane + '_SHA256'])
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
    const checkInstalled = async (version: string) => {
      const expected = { status: 'running', trust: 'verified', manifest: { metadata: { version } } }
      await expect.poll(installed, { timeout: 45000 }).toMatchObject(expected)
      const app = await installed()
      expect(app?.publisherKey).toBe(key)
      expect(app?.publisherRevoked ?? false).toBe(false)
      expect(app?.digest).toBe(hashes.get(version))
      const lists = [app?.manifest.permissions, app?.grants, app?.effectivePermissions]
      for (const list of lists)
        expect(list?.slice().sort()).toEqual(['background.run', 'storage.shared.read'])
    }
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
      await checkInstalled(version)
      if (action === 'Update') {
        await expect(dialog.getByText('Update complete. Installed version 0.16.0.')).toBeVisible()
        await dialog.getByRole('button', { name: 'Close', exact: true }).click()
      }
      await expect(dialog).toBeHidden()
      await page.goto('/apps/backup')
      await expect(page.locator('usecloud-backup-v' + version.replaceAll('.', '-'))).toBeVisible()
    }
    const tab = (name: string) => page.getByRole('button', { name, exact: true }).click()
    const readState = async (query: string) => {
      const response = await page.request.get('/api/apps/backup/state?' + query)
      expect(response.ok()).toBe(true)
      return response.json()
    }
    const plans = async () =>
      (await readState('plans=1')).plans as { id: string; name: string; source: string }[]
    const history = async (id: string) => {
      const { source, sourceKind, destination, jobs, trials, schedule } = await readState(
        'plan=' + encodeURIComponent(id),
      )
      return { source, sourceKind, destination, jobs, trials, schedule }
    }
    const restored = async (snapshot: string) => {
      await tab('Restore')
      await page.getByLabel('Backup date').selectOption(snapshot)
      const pending = page.waitForEvent('download', { timeout: 30_000 })
      await page.getByRole('link', { name: 'Download restored file', exact: true }).click()
      return readFile(await (await pending).path())
    }

    const root = join('/var/lib/ds3-backup-fixture', instance)
    const source = join(root, 'shared', 'upgrade-file.txt')
    const proof = join(root, 'proof', 'snapshot.json')
    const boot = (await readFile('/proc/sys/kernel/random/boot_id', 'utf8')).trim()
    const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
    if (!uuid.test(boot)) throw new Error('Missing boot identity')
    const prior = verify ? JSON.parse(await readFile(proof, 'utf8')) : undefined
    const previous = prior?.boot
    const rebooted = typeof previous === 'string' && uuid.test(previous) && previous !== boot
    if (verify && !rebooted) throw new Error('Guest reboot not proven')
    let failed = false
    let completed: string
    try {
      await signInAtStore(page, origin, password).catch(() => {
        throw new Error('Disposable Store sign-in failed')
      })
      const initial = await registry()
      if (verify) {
        expect(initial).toHaveLength(1)
        await checkInstalled('0.16.0')
        await page.goto('/apps/backup')
        await expect(page.locator('usecloud-backup-v0-16-0')).toBeVisible()
      } else {
        const empty = Array.isArray(initial) && initial.length === 0
        expect(empty, 'Expected an empty installed app registry').toBe(true)
        await install('Install', update ? '0.15.0' : '0.16.0')
        expect(await plans()).toEqual([])
        await page.getByLabel('Plan name (optional)').fill('DS3 synthetic file plan')
        await page.getByLabel('File path within shared storage').fill('upgrade-file.txt')
        await tab('Save backup plan')
        await tab('Back up now')
        await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible({
          timeout: 45_000,
        })
      }
      const before = await plans()
      expect(before).toHaveLength(1)
      const plan = { name: 'DS3 synthetic file plan', source: 'upgrade-file.txt' }
      expect(before[0]).toMatchObject(plan)
      const state = await history(before[0]!.id)
      const successful = state.jobs.filter(
        (job: { kind: string; status: string; snapshot?: string }) =>
          job.kind === 'backup' && job.status === 'succeeded' && job.snapshot,
      )
      expect(successful).toHaveLength(1)
      const snapshot = successful[0].snapshot as string
      const fingerprint = digest([instance, update, key, ...hashes, before, state, snapshot])
      if (verify) expect(prior.fingerprint).toBe(fingerprint)
      await sourceFile(source, !verify, instance)
      const oldBytes = await restored(snapshot)
      expect(oldBytes).toEqual(original)
      if (verify) return
      if (update) {
        const old = await installed()
        expect(old).toBeDefined()
        await install('Update', '0.16.0')
        expect(await plans()).toEqual(before)
        expect(await history(before[0]!.id)).toEqual(state)
        expect((await installed())?.grants.slice().sort()).toEqual(old!.grants.slice().sort())
        await sourceFile(source, false, instance)
        expect(await restored(snapshot)).toEqual(oldBytes)
      }
      await sourceFile(source, false, instance)
      completed = JSON.stringify({ boot, fingerprint })
    } catch (error) {
      failed = true
      throw error
    } finally {
      await closeOwnerSession(page, failed)
    }
    await writeFile(proof, completed, { flag: 'wx', mode: 0o600 })
  },
)
