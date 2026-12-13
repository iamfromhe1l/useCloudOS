import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

import { expect, test } from '@playwright/test'

import { closeOwnerSession, signInAtStore } from './ds3-owner'

const prefix = 'USECLOUD_DS3_CONTAINERS_'
const phase = process.env[prefix + 'PHASE']
test.use({
  baseURL: process.env[prefix + 'ORIGIN'],
  trace: 'off',
  screenshot: 'off',
  video: 'off',
  storageState: { cookies: [], origins: [] },
  launchOptions: { executablePath: process.env.USECLOUD_CHROMIUM },
})

const grants = ['background.run', 'docker.manage', 'docker.read']
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
function input(key: string) {
  const value = process.env[prefix + key]
  if (!value) throw new Error('Missing disposable fixture input: ' + key)
  return value
}
function hex(key: string) {
  const value = input(key)
  if (!/^[0-9a-f]{64}$/.test(value)) throw new Error('Expected 64 hex characters: ' + key)
  return value
}
interface Installed {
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
interface Container {
  id: string
  name: string
  state: string
}

test('DS3 signed Containers lifecycle on disposable Core', async ({ page }, info) => {
  const request = page.request
  test.skip(
    !phase || info.project.name !== 'desktop',
    'Explicit disposable Containers fixture only',
  )
  test.setTimeout(240_000)
  if (!['clean', 'update', 'verify-clean', 'verify-update'].includes(phase!))
    throw new Error('Unknown disposable Containers phase')
  const origin = new URL(input('ORIGIN'))
  if (
    !['http:', 'https:'].includes(origin.protocol) ||
    !['127.0.0.1', '[::1]'].includes(origin.hostname) ||
    origin.username ||
    origin.password ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash
  )
    throw new Error('Use the disposable loopback Core proxy only')
  const instance = hex('INSTANCE_ID')
  const marker = await request.get('/api/files-acceptance-instance', { maxRedirects: 0 })
  if (marker.status() !== 200 || (await marker.text()) !== instance)
    throw new Error('Disposable Core identity mismatch; no fixture operations performed')

  const update = phase!.endsWith('update')
  const verify = phase!.startsWith('verify-')
  const name = 'ds3-containers-' + (update ? 'update' : 'clean') + '-fixture'
  const id = hex('CONTAINER_ID')
  const nextDigest = hex('NEXT_SHA256')
  const publisher = hex('PUBLISHER_KEY')
  const endpoint = '/api/apps/containers/containers/' + id

  async function registry(): Promise<Installed[]> {
    const response = await request.get('/api/v1/apps', { maxRedirects: 0 })
    expect(response.status()).toBe(200)
    return (await response.json()).applications
  }
  async function installed(version: string, digest: string) {
    let app: Installed | undefined
    await expect
      .poll(
        async () => {
          app = (await registry()).find((entry) => entry.manifest.metadata.id === 'containers')
          return app?.status === 'running' && app.manifest.metadata.version === version
        },
        { timeout: 45_000 },
      )
      .toBe(true)
    expect(app!.trust).toBe('verified')
    expect(app!.publisherRevoked ?? false).toBe(false)
    expect(app!.publisherKey).toBe(publisher)
    expect(app!.digest).toBe(digest)
    expect(app!.manifest.frontend.element).toBe(
      'usecloud-containers-v' + version.replaceAll('.', '-'),
    )
    expect([...app!.manifest.permissions].sort()).toEqual(grants)
    expect([...app!.grants].sort()).toEqual(grants)
    expect([...app!.effectivePermissions].sort()).toEqual(grants)
  }

  async function sideload(
    path: string,
    digest: string,
    version: string,
    action: 'Install' | 'Update',
  ) {
    expect(sha(await readFile(path))).toBe(digest)
    await page.goto('/store')
    await page.getByRole('button', { name: 'Store options' }).click()
    await page.getByRole('menuitem', { name: 'Install from .usecloud file' }).click()
    await page.getByLabel('Select application package').setInputFiles(path)
    const dialog = page.getByRole('dialog', { name: action + ' Containers', exact: true })
    await expect(dialog.getByText(/Verified publisher/)).toBeVisible()
    await expect(
      dialog.getByText(
        action === 'Update'
          ? /Target version 0\.3\.0/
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
    await installed(version, digest)
  }
  async function get(path: string) {
    const response = await request.get(path, { maxRedirects: 0 })
    expect(response.status()).toBe(200)
    return response.json()
  }
  async function state(expected: string) {
    await expect
      .poll(
        async () => {
          const detail: Container = await get(endpoint)
          expect(detail.id).toBe(id)
          expect(detail.name).toBe(name)
          return detail.state
        },
        { timeout: 30_000 },
      )
      .toBe(expected)
  }
  async function open(version: string) {
    expect((await get('/api/apps/containers/docker/info')).available).toBe(true)
    const list: Container[] = (await get('/api/apps/containers/containers')).containers
    expect(list.filter((item) => item.id === id && item.name === name)).toHaveLength(1)
    await state('running')
    const stats = await get(endpoint + '/stats')
    expect(stats.cpu_percent).toBeGreaterThanOrEqual(0)
    expect(stats.memory.used_bytes).toBeGreaterThanOrEqual(0)
    await expect
      .poll(async () => (await get(endpoint + '/logs?tail=20')).logs)
      .toContain('ds3-containers-volume-proof')
    await page.goto('/apps/containers')
    await expect(page.locator('usecloud-containers-v' + version.replaceAll('.', '-'))).toBeVisible()
    await page.getByRole('link', { name: 'View details for ' + name, exact: true }).click()
    await page.getByRole('tab', { name: 'Logs', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Container logs' })).toContainText(
      'ds3-containers-volume-proof',
    )
  }
  async function lifecycle() {
    // The identity check restricts these ordinary Core actions to the seeded
    // fixture. No host socket, arbitrary container or production data is used.
    await state('running')
    for (const [action, expected] of [
      ['stop', 'exited'],
      ['start', 'running'],
    ] as const) {
      const response = await request.post(endpoint + '/' + action, { maxRedirects: 0 })
      expect(response.status()).toBe(204)
      await state(expected)
    }
    const before = await get(endpoint)
    expect(before.id).toBe(id)
    expect(before.name).toBe(name)
    expect(before.state).toBe('running')
    const started = Date.parse(before.started_at)
    expect(started).toBeGreaterThan(0)
    const restart = await request.post(endpoint + '/restart', { maxRedirects: 0 })
    expect(restart.status()).toBe(204)
    await expect
      .poll(
        async () => {
          const after = await get(endpoint)
          expect(after.id).toBe(id)
          expect(after.name).toBe(name)
          return after.state === 'running' && Date.parse(after.started_at) > started
        },
        { timeout: 30_000 },
      )
      .toBe(true)
  }

  let failed = false
  try {
    await signInAtStore(page, origin, input('PASSWORD'))
    if (!verify) {
      const initial = await registry()
      expect(
        Array.isArray(initial) && initial.length === 0,
        'Expected an empty installed app registry',
      ).toBe(true)
      const next = input('NEXT_PACKAGE')
      expect(sha(await readFile(next))).toBe(nextDigest)
      if (update) {
        const oldDigest = hex('BASE_SHA256')
        expect(oldDigest).not.toBe(nextDigest)
        await sideload(input('BASE_PACKAGE'), oldDigest, '0.2.0', 'Install')
        await open('0.2.0')
      }
      await sideload(next, nextDigest, '0.3.0', update ? 'Update' : 'Install')
      await open('0.3.0')
      await lifecycle()
    }
    await installed('0.3.0', nextDigest)
    await open('0.3.0')
  } catch (error) {
    failed = true
    throw error
  } finally {
    await closeOwnerSession(page, failed)
  }
})
